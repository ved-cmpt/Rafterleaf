"""Load the shared fictional records. Safe to run again: unchanged rows are not touched.

python -m rafterleaf_api.seed
python -m rafterleaf_api.seed --include-test-data   (tests only)
"""

import argparse
import json
import os
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import Connection, create_engine, literal, or_
from sqlalchemy.dialects.postgresql import insert

from .config import DATA_DIR, database_url
from .models import (
    AssetRow,
    Base,
    ClauseRow,
    DeliveryRow,
    Membership,
    NoteRow,
    OrderRow,
    PersonRow,
    Project,
    RevisionRow,
)

FIRST_ROW = 2  # Row 1 of every sheet is the header.


def upsert(db: Connection, model: type[Base], rows: list[dict[str, Any]]) -> int:
    """Insert or correct rows. Returns how many rows really changed."""
    if not rows:
        return 0
    table = Base.metadata.tables[model.__tablename__]
    keys = [c.name for c in table.primary_key]
    statement = insert(table).values(rows)
    changing = [name for name in rows[0] if name not in keys]
    statement = statement.on_conflict_do_update(
        index_elements=keys,
        set_={name: statement.excluded[name] for name in changing},
        where=or_(*(table.c[name].is_distinct_from(statement.excluded[name]) for name in changing)),
    )
    return len(db.execute(statement.returning(literal(1))).all())


def load(db: Connection, data: dict[str, Any], *, main: dict[str, Any], note_offset: int = 0) -> int:
    """Load one file. `main` supplies the shared clock, which only the main file defines."""
    project = data["project"]["id"]
    changed = upsert(
        db,
        Project,
        [
            {
                "id": project,
                "name": data["project"]["name"],
                "time_zone": main["timeZone"],
                "clock_start": datetime.fromisoformat(main["clockStart"]),
                "today": main["today"],
            }
        ],
    )
    people = data["people"]
    changed += upsert(
        db, PersonRow, [{"id": p["id"], "name": p["name"], "demo_persona": data is main} for p in people]
    )
    changed += upsert(
        db,
        Membership,
        [{"person_id": p["id"], "project_id": p.get("project", project), "role": p["role"]} for p in people],
    )
    changed += upsert(
        db,
        DeliveryRow,
        [
            {
                "project_id": project,
                "po_number": d["poNumber"],
                "sheet_row": row,
                "item": d["item"],
                "short_name": d["shortName"],
                "required": d["required"],
                "expected": d["expected"],
                "received": d["received"],
            }
            for row, d in enumerate(data["deliveries"], FIRST_ROW)
        ],
    )
    changed += upsert(
        db,
        AssetRow,
        [
            {
                "project_id": project,
                "tag": a["tag"],
                "sheet_row": row,
                "zone": a["zone"],
                "description": a["description"],
            }
            for row, a in enumerate(data["assets"], FIRST_ROW)
        ],
    )
    changed += upsert(
        db,
        OrderRow,
        [
            {
                "project_id": project,
                "id": o["id"],
                "sheet_row": row,
                "title": o["title"],
                "zone": o["zone"],
                "status": o["status"],
                "po_number": o["poNumber"],
                "equipment_tag": o["equipmentTag"],
                "document_id": o["documentId"],
                "planned": o["planned"],
            }
            for row, o in enumerate(data["orders"], FIRST_ROW)
        ],
    )
    changed += upsert(
        db,
        NoteRow,
        [
            {
                "project_id": n.get("project", project),
                "id": n["id"],
                "position": position,
                "order_id": n["orderId"],
                "date": n["date"],
                "text": n["text"],
            }
            for position, n in enumerate(data["notes"], note_offset + 1)
        ],
    )
    changed += upsert(
        db,
        RevisionRow,
        [
            {
                "project_id": project,
                "document_id": d["documentId"],
                "revision": d["revision"],
                "title": d["title"],
                "approval": d["approval"],
                "effective": d["effective"],
                "pages": d["pages"],
            }
            for d in data["documents"]
        ],
    )
    changed += upsert(
        db,
        ClauseRow,
        [
            {
                "project_id": project,
                "document_id": d["documentId"],
                "revision": d["revision"],
                "page": c["page"],
                "number": c["number"],
                "text": c["text"],
            }
            for d in data["documents"]
            for c in d["clauses"]
        ],
    )
    return changed


def seed(db: Connection, *, include_test_data: bool = False, folder: Path = DATA_DIR) -> int:
    main = json.loads((folder / "seed.json").read_text("utf-8"))
    changed = load(db, main, main=main)
    if include_test_data:
        extra = json.loads((folder / "test_only.json").read_text("utf-8"))
        changed += load(db, extra, main=main, note_offset=len(main["notes"]))
    return changed


def main() -> None:
    parser = argparse.ArgumentParser(description="Load the fictional sample records.")
    parser.add_argument("--include-test-data", action="store_true", help="also load data/test_only.json")
    options = parser.parse_args()
    if options.include_test_data and os.environ.get("RENDER"):
        parser.error("test data must never be loaded on the hosted service")
    engine = create_engine(database_url(), connect_args={"connect_timeout": 10, "prepare_threshold": None})
    with engine.begin() as db:
        changed = seed(db, include_test_data=options.include_test_data)
    print(f"Sample records ready. Rows changed: {changed}")


if __name__ == "__main__":
    main()
