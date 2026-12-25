"""Import orders, deliveries or a procedure from a local file. There is no upload route.

python -m rafterleaf_api.importing orders orders.csv
python -m rafterleaf_api.importing deliveries deliveries.xlsx
python -m rafterleaf_api.importing document rc-07.pdf --id RC-07 --title "Receiving procedure" \
    --revision 4 --approval draft

A sheet is always the whole sheet, because a record's row is part of its source key.
Either every row is saved or none is.
"""

import argparse
import os
import sys
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Any

from sqlalchemy import Connection, create_engine, select

from .config import database_url
from .file_store import FileStore
from .models import AssetRow, ClauseRow, DeliveryRow, OrderRow, RevisionRow
from .reading import MAX_PDF_BYTES, Problem, Rejected, Sheet, read_clauses, read_sheet, whole_file
from .seed import upsert

ORDER_COLUMNS = ("id", "title", "zone", "status", "poNumber", "equipmentTag", "documentId", "planned")
DELIVERY_COLUMNS = ("poNumber", "item", "shortName", "required", "expected", "received")
STATUSES = ("waiting_materials", "scheduled", "in_progress", "needs_review", "complete")


class Row:
    """Collects the problems of one row, so a person can fix them all at once."""

    def __init__(self, number: int, values: dict[str, str | None], problems: list[Problem]) -> None:
        self.number = number
        self.values = values
        self.problems = problems

    def problem(self, column: str, message: str) -> None:
        self.problems.append(Problem(self.number, column, message))

    def needed(self, column: str) -> str:
        value = self.values[column]
        if value is None:
            self.problem(column, "This cell cannot be empty.")
        return value or ""

    def day(self, column: str, *, needed: bool = False) -> date | None:
        value = self.needed(column) if needed else self.values[column]
        if not value:
            return None
        try:
            if len(value) != 10:
                raise ValueError
            return date.fromisoformat(value)
        except ValueError:
            self.problem(column, "Use a date such as 2027-05-21.")
            return None


def _finish(sheet: Sheet, column: str, known: set[str]) -> None:
    seen: dict[str, int] = {}
    for number, values in sheet.rows:
        key = values[column]
        if key in seen:
            sheet.problems.append(Problem(number, column, f"{key} is already in row {seen[key]}."))
        elif key:
            seen[key] = number
    if not sheet.problems and (gone := sorted(known - seen.keys())):
        message = f"The sheet must keep every existing record. Missing: {', '.join(gone[:10])}."
        sheet.problems.append(Problem(None, column, message))
    if sheet.problems:
        raise Rejected(*sorted(sheet.problems, key=lambda p: p.row or 0))


def import_deliveries(db: Connection, project_id: str, name: str, data: bytes) -> int:
    sheet = read_sheet(name, data, DELIVERY_COLUMNS)
    rows: list[dict[str, Any]] = []
    for number, values in sheet.rows:
        row = Row(number, values, sheet.problems)
        rows.append(
            {
                "project_id": project_id,
                "po_number": row.needed("poNumber"),
                "sheet_row": number,
                "item": row.needed("item"),
                "short_name": row.needed("shortName"),
                "required": row.day("required", needed=True),
                "expected": row.day("expected"),
                "received": row.day("received"),
            }
        )
    known = db.scalars(select(DeliveryRow.po_number).where(DeliveryRow.project_id == project_id))
    _finish(sheet, "poNumber", set(known))
    return upsert(db, DeliveryRow, rows)


def import_orders(db: Connection, project_id: str, name: str, data: bytes) -> int:
    sheet = read_sheet(name, data, ORDER_COLUMNS)
    purchase_orders = set(
        db.scalars(select(DeliveryRow.po_number).where(DeliveryRow.project_id == project_id))
    )
    assets = select(AssetRow.tag, AssetRow.zone).where(AssetRow.project_id == project_id)
    zones = {asset.tag: asset.zone for asset in db.execute(assets)}
    documents = set(db.scalars(select(RevisionRow.document_id).where(RevisionRow.project_id == project_id)))
    rows: list[dict[str, Any]] = []
    for number, values in sheet.rows:
        row = Row(number, values, sheet.problems)
        zone, status = row.needed("zone"), row.needed("status")
        po, tag, document = values["poNumber"], values["equipmentTag"], values["documentId"]
        if status and status not in STATUSES:
            row.problem("status", f"Use one of: {', '.join(STATUSES)}.")
        if po and po not in purchase_orders:
            row.problem("poNumber", f"{po} has no delivery record. Import deliveries first.")
        if tag and zones.get(tag) != zone:
            row.problem("equipmentTag", f"{tag} is not an asset in zone {zone}.")
        if document and document not in documents:
            row.problem("documentId", f"{document} is not on file.")
        rows.append(
            {
                "project_id": project_id,
                "id": row.needed("id"),
                "sheet_row": number,
                "title": row.needed("title"),
                "zone": zone,
                "status": status,
                "po_number": po,
                "equipment_tag": tag,
                "document_id": document,
                "planned": row.day("planned", needed=True),
            }
        )
    _finish(sheet, "id", set(db.scalars(select(OrderRow.id).where(OrderRow.project_id == project_id))))
    return upsert(db, OrderRow, rows)


def import_document(
    db: Connection,
    project_id: str,
    data: bytes,
    *,
    document_id: str,
    title: str,
    revision: int,
    approval: str,
    effective: date | None,
) -> int:
    """Adds one new revision. An existing revision is never rewritten."""
    if approval == "approved" and effective is None:
        raise whole_file("An approved revision needs an effective date.")
    if db.scalar(
        select(RevisionRow.revision).where(
            RevisionRow.project_id == project_id,
            RevisionRow.document_id == document_id,
            RevisionRow.revision == revision,
        )
    ):
        raise whole_file(f"{document_id} revision {revision} is already on file. Use a new revision number.")
    pages, clauses = read_clauses(data)
    key = {"project_id": project_id, "document_id": document_id, "revision": revision}
    changed = upsert(
        db,
        RevisionRow,
        [{**key, "title": title, "approval": approval, "effective": effective, "pages": pages}],
    )
    return changed + upsert(
        db, ClauseRow, [{**key, "page": c.page, "number": c.number, "text": c.text} for c in clauses]
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a local file into the sample records.")
    parser.add_argument("kind", choices=["orders", "deliveries", "document"])
    parser.add_argument("file", type=Path)
    parser.add_argument("--project", default="CY")
    parser.add_argument("--id", help="document ID, such as RC-07")
    parser.add_argument("--title")
    parser.add_argument("--revision", type=int)
    parser.add_argument("--approval", choices=["approved", "draft", "withdrawn"], default="draft")
    parser.add_argument("--effective", type=date.fromisoformat)
    options = parser.parse_args()
    if os.environ.get("RENDER"):
        parser.error("files are not imported on the hosted service")
    if options.kind == "document" and not (options.id and options.title and options.revision):
        parser.error("a document needs --id, --title and --revision")
    if options.file.stat().st_size > MAX_PDF_BYTES:
        parser.error("the file is too large")
    data = options.file.read_bytes()

    def document(db: Connection, project: str, name: str, content: bytes) -> int:
        return import_document(
            db,
            project,
            content,
            document_id=options.id,
            title=options.title,
            revision=options.revision,
            approval=options.approval,
            effective=options.effective,
        )

    kinds: dict[str, Callable[[Connection, str, str, bytes], int]] = {
        "orders": import_orders,
        "deliveries": import_deliveries,
        "document": document,
    }
    engine = create_engine(database_url(), connect_args={"connect_timeout": 10})
    try:
        with engine.begin() as db:
            changed = kinds[options.kind](db, options.project, options.file.name, data)
            # Stored before the commit, so accepted records always have their original.
            store = FileStore.from_env()
            stored = store.save(options.project, data) if store else None
    except Rejected as error:
        for p in error.problems:
            place = f"Row {p.row}, {p.column}: " if p.row and p.column else f"Row {p.row}: " if p.row else ""
            print(place + p.message, file=sys.stderr)
        sys.exit("Nothing was imported.")
    print(f"Imported. Rows changed: {changed}." + (f" Original kept as {stored}." if stored else ""))


if __name__ == "__main__":
    main()
