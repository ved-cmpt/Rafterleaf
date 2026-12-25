"""Read CSV, XLSX and PDF files without trusting them. Nothing in a file is ever run."""

import csv
import io
import re
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

import openpyxl
import pypdf
from pypdf.errors import PyPdfError

from .rules import Clause

MAX_SHEET_BYTES = 1024 * 1024
MAX_UNPACKED_BYTES = 20 * 1024 * 1024
MAX_PDF_BYTES = 2 * 1024 * 1024
MAX_ROWS = 2000
MAX_CELL = 200
MAX_PAGES = 50
MAX_CLAUSE = 2000
FORMULA_STARTS = ("=", "+", "-", "@")
CLAUSE_START = re.compile(r"^(\d{1,3})\.\s+(\S.*)$")


@dataclass(frozen=True)
class Problem:
    """`row` is the row in the sheet, where row 1 is the header. None means the whole file."""

    row: int | None
    column: str | None
    message: str


class Rejected(Exception):
    def __init__(self, *problems: Problem) -> None:
        super().__init__("; ".join(p.message for p in problems))
        self.problems = list(problems)


def whole_file(message: str) -> Rejected:
    return Rejected(Problem(None, None, message))


@dataclass
class Sheet:
    rows: list[tuple[int, dict[str, str | None]]]
    problems: list[Problem] = field(default_factory=list)


def read_sheet(name: str, data: bytes, columns: tuple[str, ...]) -> Sheet:
    """Rows as text. Bad cells are listed as problems instead of being repaired."""
    if len(data) > MAX_SHEET_BYTES:
        raise whole_file("The file is larger than 1 MB.")
    if name.lower().endswith(".csv"):
        table = _csv_rows(data, len(columns))
    elif name.lower().endswith(".xlsx"):
        table = _xlsx_rows(data, len(columns))
    else:
        raise whole_file("Use a .csv or .xlsx file.")
    if not table:
        raise whole_file("The file is empty.")
    header = [str(c or "").strip() for c in table[0]]
    if sorted(header) != sorted(columns):
        raise whole_file(f"The first row must have exactly these columns: {', '.join(columns)}.")
    if len(table) - 1 > MAX_ROWS:
        raise whole_file(f"The file has more than {MAX_ROWS} rows.")

    sheet = Sheet([])
    for number, cells in enumerate(table[1:], 2):
        if len(cells) != len(header):
            sheet.problems.append(Problem(number, None, f"This row does not have {len(header)} cells."))
            continue
        values = {}
        for column, cell in zip(header, cells, strict=True):
            try:
                values[column] = _text(cell)
            except ValueError as error:
                sheet.problems.append(Problem(number, column, str(error)))
        if len(values) == len(header):
            sheet.rows.append((number, values))
    return sheet


def _text(cell: object) -> str | None:
    if cell is None:
        return None
    if isinstance(cell, datetime | date):
        return cell.isoformat()[:10]
    if not isinstance(cell, str | int | float | Decimal):
        # Array and table formulas arrive as objects, not as text.
        raise ValueError("Only plain text, numbers and dates are accepted.")
    value = str(cell).strip()
    if value.startswith(FORMULA_STARTS):
        raise ValueError("Cells cannot start with =, +, - or @, because spreadsheets treat them as formulas.")
    if len(value) > MAX_CELL:
        raise ValueError(f"The text is longer than {MAX_CELL} characters.")
    if not value.isprintable():
        raise ValueError("The text has characters that cannot be shown.")
    return value or None


def _csv_rows(data: bytes, width: int) -> list[list[object]]:
    try:
        text = data.decode("utf-8-sig")
        rows: list[list[object]] = []
        for row in csv.reader(io.StringIO(text, newline=""), strict=True):
            rows.append(list(row))
            if len(rows) > MAX_ROWS + 1:
                break
        return rows
    except (UnicodeDecodeError, csv.Error):
        raise whole_file("This is not a readable UTF-8 CSV file.") from None


def _xlsx_rows(data: bytes, width: int) -> list[list[object]]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            parts = archive.infolist()
            if len(parts) > 200 or sum(p.file_size for p in parts) > MAX_UNPACKED_BYTES:
                raise whole_file("The workbook is too large when unpacked.")
            if any("vbaproject" in p.filename.lower() for p in parts):
                raise whole_file("Workbooks with macros are not accepted.")
        # Formulas are read as their text, so they are refused below and never calculated.
        book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
        try:
            if len(book.worksheets) != 1:
                raise whole_file("The workbook must have exactly one sheet.")
            # One extra row and column, so anything beyond the limits is noticed.
            found = book.worksheets[0].iter_rows(max_row=MAX_ROWS + 2, max_col=width + 1, values_only=True)
            rows: list[list[object]] = [list(row) for row in found]
        finally:
            book.close()
    except Rejected:
        raise
    except Exception:
        # Damaged workbooks fail in many different ways inside the library.
        raise whole_file("This is not a readable .xlsx file.") from None
    if all(len(row) > width and row[width] is None for row in rows):
        rows = [row[:width] for row in rows]
    while rows and all(cell is None for cell in rows[-1]):
        rows.pop()
    return rows


def read_clauses(data: bytes) -> tuple[int, list[Clause]]:
    """Page count and numbered clauses ("4. A delivery follow-up must …") from a text PDF."""
    if len(data) > MAX_PDF_BYTES:
        raise whole_file("The file is larger than 2 MB.")
    if not data.startswith(b"%PDF-"):
        raise whole_file("This is not a PDF file.")
    try:
        document = pypdf.PdfReader(io.BytesIO(data))
        if document.is_encrypted:
            raise whole_file("Protected PDF files are not accepted.")
        if len(document.pages) > MAX_PAGES:
            raise whole_file(f"The file has more than {MAX_PAGES} pages.")
        pages = [page.extract_text() for page in document.pages]
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
        raise whole_file("This is not a readable PDF file.") from None

    problems: list[Problem] = []
    clauses: list[Clause] = []
    for number, text in enumerate(pages, 1):
        if not text.strip():
            problems.append(
                Problem(None, None, f"Page {number} has no text. Scanned pages are not supported.")
            )
        current: tuple[int, list[str]] | None = None
        found: list[tuple[int, list[str]]] = []
        for line in (part.strip() for part in text.splitlines()):
            if start := CLAUSE_START.match(line):
                current = (int(start[1]), [start[2]])
                found.append(current)
            elif current and line:
                current[1].append(line)
        clauses += [Clause(n, number, " ".join(" ".join(words).split())) for n, words in found]
    if not clauses and not problems:
        problems.append(Problem(None, None, "No numbered clauses were found."))
    numbers = [c.number for c in clauses]
    for repeated in sorted({n for n in numbers if numbers.count(n) > 1}):
        problems.append(Problem(None, None, f"Clause {repeated} appears more than once."))
    problems += [
        Problem(None, None, f"Clause {c.number} is too long or has characters that cannot be shown.")
        for c in clauses
        if len(c.text) > MAX_CLAUSE or not c.text.isprintable()
    ]
    if problems:
        raise Rejected(*problems)
    return len(pages), clauses
