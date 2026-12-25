import csv
import io
import json
import os
import subprocess
import sys
import zipfile
from collections.abc import Iterator
from datetime import date, datetime
from pathlib import Path
from typing import Any

import openpyxl
import pytest
from openpyxl.worksheet.formula import ArrayFormula
from sqlalchemy import Connection, create_engine, select

from rafterleaf_api import rules
from rafterleaf_api.config import DATA_DIR, Settings
from rafterleaf_api.file_store import FileStore
from rafterleaf_api.importing import (
    DELIVERY_COLUMNS,
    ORDER_COLUMNS,
    import_deliveries,
    import_document,
    import_orders,
)
from rafterleaf_api.models import DeliveryRow, OrderRow
from rafterleaf_api.reading import MAX_ROWS, Rejected, read_clauses, read_sheet

SEED: dict[str, Any] = json.loads((DATA_DIR / "seed.json").read_text("utf-8"))


@pytest.fixture
def records(settings: Settings) -> Iterator[Connection]:
    """Everything a test imports is rolled back."""
    engine = create_engine(settings.database)
    with engine.connect() as db:
        yield db
        db.rollback()
    engine.dispose()


def table(kind: str) -> list[list[Any]]:
    columns = ORDER_COLUMNS if kind == "orders" else DELIVERY_COLUMNS
    return [list(columns), *([r[c] for c in columns] for r in SEED[kind])]


def as_csv(rows: list[list[Any]]) -> bytes:
    out = io.StringIO()
    csv.writer(out).writerows(rows)
    return out.getvalue().encode()


def as_xlsx(rows: list[list[Any]], sheets: int = 1) -> bytes:
    book = openpyxl.Workbook()
    for _ in range(sheets - 1):
        book.create_sheet()
    assert book.worksheets
    for row in rows:
        book.worksheets[0].append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def as_pdf(*pages: list[str]) -> bytes:
    """A small text PDF, written by hand so the tests need no PDF writer."""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    kids = []
    for lines in pages:
        shown = b" ".join(b"(" + line.encode("latin-1") + b") Tj T*" for line in lines)
        content = b"BT /F1 12 Tf 14 TL 72 720 Td " + shown + b" ET" if lines else b""
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content))
        objects.append(
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents %d 0 R"
            b" /Resources << /Font << /F1 3 0 R >> >> >>" % len(objects)
        )
        kids.append(b"%d 0 R" % len(objects))
    objects[1] = b"<< /Type /Pages /Kids [%s] /Count %d >>" % (b" ".join(kids), len(kids))
    out, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    return out + b"trailer << /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(objects) + 1, start)


def problems(error: pytest.ExceptionInfo[Rejected]) -> list[tuple[int | None, str | None]]:
    return [(p.row, p.column) for p in error.value.problems]


def test_the_shared_records_come_back_unchanged(records: Connection) -> None:
    for name, write in (("a.csv", as_csv), ("a.xlsx", as_xlsx)):
        assert import_deliveries(records, "CY", name, write(table("deliveries"))) == 0
        assert import_orders(records, "CY", name, write(table("orders"))) == 0


def test_changed_and_new_rows_are_saved(records: Connection) -> None:
    deliveries = table("deliveries")
    deliveries[8][4] = datetime(2027, 5, 28)
    deliveries.append(["PO-320", "Gauge", "gauge", date(2027, 5, 20), None, None])
    assert import_deliveries(records, "CY", "d.xlsx", as_xlsx(deliveries)) == 2
    found = records.execute(
        select(DeliveryRow.expected, DeliveryRow.sheet_row).where(
            DeliveryRow.po_number.in_(["PO-319", "PO-320"])
        )
    )
    assert sorted(found.all(), key=lambda r: r[1]) == [(date(2027, 5, 28), 9), (None, 10)]


def test_every_bad_cell_is_listed_and_nothing_is_saved(records: Connection) -> None:
    orders = table("orders")
    orders[1][1] = "Changed title"
    orders[2][7] = "17/05/2027"
    orders[3][3] = "paused"
    orders[4][5] = "C-110"  # an asset from another zone
    orders[5][4] = "PO-999"
    orders[6][0] = "WO-1039"
    orders[7][1] = None
    with pytest.raises(Rejected) as error:
        import_orders(records, "CY", "o.csv", as_csv(orders))
    assert problems(error) == [
        (3, "planned"),
        (4, "status"),
        (5, "equipmentTag"),
        (6, "poNumber"),
        (7, "id"),
        (8, "title"),
    ]
    title = records.scalar(select(OrderRow.title).where(OrderRow.id == "WO-1039"))
    assert title == "Replace conveyor guard rail"


def test_a_sheet_cannot_drop_records(records: Connection) -> None:
    with pytest.raises(Rejected, match="WO-1048"):
        import_orders(records, "CY", "o.csv", as_csv(table("orders")[:-1]))


@pytest.mark.parametrize(
    "cell", ["=1+1", '=HYPERLINK("http://x.example")', "+1", "-1", "@SUM(A1)", "  =1", "\t=1"]
)
@pytest.mark.parametrize("kind", ["csv", "xlsx"])
def test_formulas_are_refused_and_never_calculated(cell: str, kind: str) -> None:
    rows = table("deliveries")
    rows[1][1] = cell
    data = as_csv(rows) if kind == "csv" else as_xlsx(rows)
    sheet = read_sheet(f"d.{kind}", data, DELIVERY_COLUMNS)
    assert [(p.row, p.column) for p in sheet.problems] == [(2, "item")]


def test_array_formulas_are_refused_too() -> None:
    rows = table("deliveries")
    rows[1][1] = ArrayFormula("B2:B2", "=SUM(1,2)")
    sheet = read_sheet("d.xlsx", as_xlsx(rows), DELIVERY_COLUMNS)
    assert [(p.row, p.column) for p in sheet.problems] == [(2, "item")]


def crowded_workbook() -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/worksheets/sheet1.xml", b"0" * (21 * 1024 * 1024))
    return out.getvalue()


def macro_workbook() -> bytes:
    out = io.BytesIO(as_xlsx(table("deliveries")))
    with zipfile.ZipFile(out, "a") as archive:
        archive.writestr("xl/vbaProject.bin", b"x")
    return out.getvalue()


@pytest.mark.parametrize(
    ("name", "data", "message"),
    [
        ("d.txt", b"x", "Use a .csv or .xlsx"),
        ("d.csv", b"", "empty"),
        ("d.csv", b"a,b\n1,2\n", "exactly these columns"),
        ("d.csv", b"\xff\xfe\x00", "readable UTF-8"),
        ("d.csv", b"x" * (1024 * 1024 + 1), "larger than 1 MB"),
        ("d.csv", as_csv([table("deliveries")[0], *[["x"] * 6] * (MAX_ROWS + 1)]), "more than 2000 rows"),
        ("d.xlsx", as_xlsx([table("deliveries")[0], *[["x"] * 6] * (MAX_ROWS + 1)]), "more than 2000 rows"),
        ("d.xlsx", b"not a workbook", "readable .xlsx"),
        ("d.xlsx", crowded_workbook(), "too large when unpacked"),
        ("d.xlsx", macro_workbook(), "macros"),
        ("d.xlsx", as_xlsx(table("deliveries"), sheets=2), "exactly one sheet"),
        ("d.xlsx", as_xlsx([[*r, "extra"] for r in table("deliveries")]), "exactly these columns"),
    ],
    ids=lambda v: v if isinstance(v, str) else "",
)
def test_unsuitable_sheets_are_refused(name: str, data: bytes, message: str) -> None:
    with pytest.raises(Rejected, match=message):
        read_sheet(name, data, DELIVERY_COLUMNS)


def test_a_row_with_the_wrong_number_of_cells_is_listed() -> None:
    sheet = read_sheet("d.csv", as_csv(table("deliveries")) + b"PO-1,x\n", DELIVERY_COLUMNS)
    assert [(p.row, p.column) for p in sheet.problems] == [(10, None)]


def test_clauses_are_read_from_a_pdf_with_their_pages(records: Connection) -> None:
    data = as_pdf(
        ["Receiving procedure", "3. Receiving records the date", "each delivery arrives."],
        ["4. A delivery follow-up must include the purchase order number."],
    )
    details: dict[str, Any] = {"document_id": "RC-07", "title": "Receiving procedure", "approval": "approved"}
    pages, clauses = read_clauses(data)
    assert pages == 2
    assert clauses[0] == rules.Clause(3, 1, "Receiving records the date each delivery arrives.")
    assert (clauses[1].number, clauses[1].page) == (4, 2)
    assert import_document(records, "CY", data, revision=4, effective=date(2027, 5, 10), **details) == 3
    with pytest.raises(Rejected, match="already on file"):
        import_document(records, "CY", data, revision=3, effective=date(2027, 5, 10), **details)
    with pytest.raises(Rejected, match="effective date"):
        import_document(records, "CY", data, revision=5, effective=None, **details)


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"hello", "not a PDF"),
        (b"%PDF-1.4 broken", "not a readable PDF"),
        (b"%PDF-" + b"x" * (2 * 1024 * 1024), "larger than 2 MB"),
        (as_pdf(["Just a title"]), "No numbered clauses"),
        (as_pdf(["1. Fine."], []), "Page 2 has no text"),
        (as_pdf(["1. One.", "1. Again."]), "Clause 1 appears more than once"),
        (as_pdf(*[["1. x"]] * 51), "more than 50 pages"),
    ],
    ids=["text", "broken", "large", "no clauses", "scanned", "repeated", "long"],
)
def test_unsuitable_pdfs_are_refused(data: bytes, message: str) -> None:
    with pytest.raises(Rejected, match=message):
        read_clauses(data)


def test_there_is_no_upload_route() -> None:
    api = json.loads((Path(__file__).parents[1] / "openapi.json").read_text("utf-8"))
    kinds = {
        kind
        for path in api["paths"].values()
        for route in path.values()
        for kind in route.get("requestBody", {}).get("content", {})
    }
    assert kinds == {"application/json"}


def test_the_command_reports_rows_and_is_off_when_hosted(settings: Settings, tmp_path: Path) -> None:
    rows = table("deliveries")
    rows[1][3] = "soon"
    file = tmp_path / "d.csv"
    file.write_bytes(as_csv(rows))
    env = {**os.environ, "PGDATABASE": str(settings.database.database)}
    env.pop("RAFTERLEAF_BLOB_URL", None)

    def run(**more: str) -> subprocess.CompletedProcess[str]:
        command = [sys.executable, "-m", "rafterleaf_api.importing", "deliveries", str(file)]
        return subprocess.run(command, env={**env, **more}, capture_output=True, text=True, timeout=60)  # noqa: S603

    refused = run()
    assert refused.returncode == 1
    assert "Row 2, required: Use a date such as 2027-05-21." in refused.stderr
    assert "not imported on the hosted service" in run(RENDER="true").stderr
    file.write_bytes(as_csv(table("deliveries")))
    assert run().stdout.strip() == "Imported. Rows changed: 0."


@pytest.mark.skipif("RAFTERLEAF_BLOB_URL" not in os.environ, reason="the storage emulator is not running")
def test_originals_are_kept_in_blob_storage() -> None:
    """Uses the Azure SDK against the Azurite emulator, not Azure itself."""
    store = FileStore.from_env()
    assert store
    data = as_csv(table("orders")) + os.urandom(8).hex().encode()
    name = store.save("CY", data)
    assert store.save("CY", data) == name
    assert store.read(name) == data
    blob = store.container.get_blob_client(name)
    assert blob.get_blob_properties().content_settings.content_type == "application/octet-stream"
    blob.upload_blob(b"tampered", overwrite=True)
    with pytest.raises(ValueError, match="does not match"):
        store.read(name)
    assert FileStore.from_env({}) is None
