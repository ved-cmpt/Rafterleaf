"""Business rules. Plain functions on plain records: no database, no web, no clock."""

from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from typing import Literal

Status = Literal["answered", "needs_input", "insufficient_evidence", "conflict", "unavailable"]
Approval = Literal["approved", "draft", "withdrawn"]

# The clause that says what a delivery follow-up must contain.
RULE_DOCUMENT = "RC-07"
RULE_CLAUSE = 4


@dataclass(frozen=True)
class Order:
    id: str
    row: int
    title: str
    zone: str
    status: str
    po_number: str | None
    equipment_tag: str | None
    document_id: str | None
    planned: date


@dataclass(frozen=True)
class Delivery:
    po_number: str
    row: int
    item: str
    short_name: str
    required: date
    expected: date | None
    received: date | None


@dataclass(frozen=True)
class Asset:
    tag: str
    row: int
    zone: str
    description: str


@dataclass(frozen=True)
class Note:
    id: str
    order_id: str
    date: date
    text: str


@dataclass(frozen=True)
class Clause:
    number: int
    page: int
    text: str


@dataclass(frozen=True)
class Revision:
    document_id: str
    title: str
    revision: int
    approval: Approval
    effective: date | None
    pages: int
    clauses: tuple[Clause, ...]


# --- Source keys ---


def order_key(order: Order) -> str:
    return f"{order.id}@v1:Orders:{order.row}"


def delivery_key(delivery: Delivery) -> str:
    return f"{delivery.po_number}@v1:Deliveries:{delivery.row}"


def asset_key(asset: Asset) -> str:
    return f"{asset.tag}@v1:Assets:{asset.row}"


def note_key(note: Note) -> str:
    return f"{note.id}@v1"


def clause_key(revision: Revision, clause: Clause) -> str:
    return f"{revision.document_id}@{revision.revision}:p{clause.page}:c{clause.number}"


# --- Dates ---


def forecast_variance(delivery: Delivery) -> int | None:
    """Expected minus required, only while nothing has been received. None means unknown."""
    if delivery.received is not None or delivery.expected is None:
        return None
    return (delivery.expected - delivery.required).days


def actual_variance(delivery: Delivery) -> int | None:
    """Received minus required. None until a receipt exists."""
    if delivery.received is None:
        return None
    return (delivery.received - delivery.required).days


def week_of(day: date) -> tuple[date, date]:
    """Monday to Sunday around a day."""
    monday = day - timedelta(days=day.weekday())
    return monday, monday + timedelta(days=6)


# --- Document revisions ---


@dataclass(frozen=True)
class CurrentRevision:
    """`current` has one revision, `conflict` has two or more, `none` has none."""

    state: Literal["current", "conflict", "none"]
    revisions: tuple[Revision, ...]


def _wording(revision: Revision) -> frozenset[tuple[int, str]]:
    return frozenset((c.number, c.text) for c in revision.clauses)


def current_revision(revisions: Iterable[Revision], today: date) -> CurrentRevision:
    """Pick the current revision among the revisions of one document."""
    eligible = [
        r for r in revisions if r.approval == "approved" and r.effective is not None and r.effective <= today
    ]
    if not eligible:
        return CurrentRevision("none", ())
    latest = max(r.effective for r in eligible if r.effective is not None)
    tied = sorted((r for r in eligible if r.effective == latest), key=lambda r: r.revision)
    if len({_wording(r) for r in tied}) > 1:
        return CurrentRevision("conflict", tuple(tied))
    return CurrentRevision("current", (tied[-1],))


def why_not_used(revision: Revision, current: CurrentRevision, today: date) -> str | None:
    """Plain reason a revision is not relied on, or None when it is current."""
    if revision in current.revisions:
        return None
    if revision.approval == "draft":
        return "It is a draft and was never approved."
    if revision.approval == "withdrawn":
        return "It was withdrawn."
    if revision.effective is None:
        return "It has no effective date."
    if revision.effective > today:
        return f"It does not take effect until {revision.effective.isoformat()}."
    used = current.revisions[-1]
    if revision.effective == used.effective:
        return f"Revision {used.revision} has the same date and the same wording."
    return f"Revision {used.revision} replaced it on {used.effective}."


# --- Follow-ups ---


def missing_fields(po_number: str | None, equipment_tag: str | None) -> list[str]:
    """What the receiving procedure still needs before a follow-up can be submitted."""
    missing = []
    if not po_number:
        missing.append("poNumber")
    if not equipment_tag:
        missing.append("equipmentTag")
    return missing


def tag_allowed(order: Order, asset: Asset | None) -> bool:
    return asset is not None and asset.zone == order.zone


def snapshot(
    order: Order, delivery: Delivery, asset: Asset | None, procedure: CurrentRevision
) -> dict[str, str | None]:
    """The exact values behind a submission, kept so any later change can be shown."""
    values: dict[str, str | None] = {}
    for name, record in (("order", order), ("delivery", delivery), ("asset", asset)):
        for key, value in (asdict(record) if record else {}).items():
            values[f"{name}.{key}"] = None if value is None else str(value)
    clauses = [
        f"{clause_key(r, c)} {c.text}"
        for r in procedure.revisions
        for c in r.clauses
        if c.number == RULE_CLAUSE
    ]
    values["procedure"] = " | ".join(clauses) or None
    return values


@dataclass(frozen=True)
class Change:
    field: str
    submitted: str | None
    current: str | None


def changes(submitted: dict[str, str | None], current: dict[str, str | None]) -> list[Change]:
    return [
        Change(name, submitted.get(name), current.get(name))
        for name in sorted(submitted.keys() | current.keys())
        if submitted.get(name) != current.get(name)
    ]
