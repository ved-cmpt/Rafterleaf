"""What the records say about one work order, with a source key for every claim."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from .rules import (
    RULE_CLAUSE,
    Clause,
    CurrentRevision,
    Delivery,
    Order,
    Revision,
    Status,
    actual_variance,
    clause_key,
    current_revision,
    delivery_key,
    forecast_variance,
    missing_fields,
    order_key,
)

Kind = Literal[
    "late_forecast",
    "no_expected_date",
    "on_forecast",
    "received",
    "received_late",
    "document_current",
    "document_conflict",
    "document_not_approved",
    "no_records",
]

WORDS = ("zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine")


@dataclass(frozen=True)
class Claim:
    text: str
    sources: list[str]


@dataclass(frozen=True)
class Finding:
    status: Status
    kind: Kind
    summary: str
    claims: list[Claim]
    limits: list[str] = field(default_factory=list)
    forecast_variance: int | None = None
    actual_variance: int | None = None
    missing: list[str] = field(default_factory=list)
    can_follow_up: bool = False


def day_count(days: int) -> str:
    n = abs(days)
    return f"{WORDS[n] if n < len(WORDS) else n} {'day' if n == 1 else 'days'}"


def long_date(day: date) -> str:
    return f"{day:%B} {day.day}"


def rule_clause(current: CurrentRevision) -> tuple[Revision, Clause] | None:
    """The current follow-up clause, or None when there is no single current procedure."""
    if current.state != "current":
        return None
    revision = current.revisions[0]
    return next(((revision, c) for c in revision.clauses if c.number == RULE_CLAUSE), None)


def finding_for(
    order: Order,
    delivery: Delivery | None,
    documents: Iterable[Revision],
    rule: CurrentRevision,
    today: date,
) -> Finding:
    """`documents` are the revisions of the order's own document, `rule` is the receiving procedure."""
    if delivery is not None:
        return _delivery_finding(order, delivery, rule)
    if order.document_id is not None:
        return _document_finding(order, list(documents), today)
    waiting = f"{order.po_number} has no delivery record." if order.po_number else "It has no purchase order."
    return Finding(
        "insufficient_evidence",
        "no_records",
        "No delivery or document on file",
        [Claim(f"{order.id} is on the work order list. {waiting}", [order_key(order)])],
        ["Whether anything is holding up this work. No other record mentions it."],
    )


def _delivery_finding(order: Order, d: Delivery, rule: CurrentRevision) -> Finding:
    source = [delivery_key(d)]
    due = long_date(d.required)
    if d.received is not None:
        days = actual_variance(d) or 0
        timing = "the same day as" if days == 0 else f"{day_count(days)} {'after' if days > 0 else 'before'}"
        return Finding(
            "answered",
            "received_late" if days > 0 else "received",
            f"Received {day_count(days)} late" if days > 0 else "Received on time",
            [
                Claim(
                    f"The {d.short_name} on {d.po_number} arrived on {long_date(d.received)}, "
                    f"{timing} the {due} requirement.",
                    source,
                )
            ],
            []
            if order.status == "complete"
            else ["Whether the work itself is on schedule. The records only cover the delivery."],
            actual_variance=days,
        )

    waiting = Claim(f"{order.id} is waiting for the {d.short_name}.", [order_key(order)])
    if d.expected is None:
        missing, need = _follow_up_need(order, d, rule)
        return Finding(
            "insufficient_evidence",
            "no_expected_date",
            "No expected delivery date",
            [
                waiting,
                Claim(
                    f"{d.po_number} was required by {due}, but it has no expected delivery date "
                    "and no receipt.",
                    source,
                ),
                *need,
            ],
            [f"When the {d.short_name} will arrive. No record gives a date."],
            missing=missing,
            can_follow_up=True,
        )

    days = forecast_variance(d) or 0
    expected = long_date(d.expected)
    unconfirmed = f"Whether {expected} is confirmed. It is a forecast on the purchase order."
    if days <= 0:
        return Finding(
            "answered",
            "on_forecast",
            "Delivery expected on time",
            [
                Claim(
                    f"The {d.short_name} on {d.po_number} is expected on {expected}, in time for the {due} "
                    "requirement. No receipt is recorded yet.",
                    source,
                )
            ],
            [unconfirmed],
            forecast_variance=days,
        )
    missing, need = _follow_up_need(order, d, rule)
    return Finding(
        "needs_input" if missing else "answered",
        "late_forecast",
        f"Delivery expected {day_count(days)} late",
        [
            waiting,
            Claim(
                f"{d.po_number} shows {expected} as the expected delivery date, {day_count(days)} after the "
                f"{due} requirement. No receipt is recorded.",
                source,
            ),
            *need,
        ],
        [unconfirmed, "Whether work on site is delayed. The gap is between two delivery dates."],
        forecast_variance=days,
        missing=missing,
        can_follow_up=True,
    )


def _follow_up_need(order: Order, d: Delivery, rule: CurrentRevision) -> tuple[list[str], list[Claim]]:
    missing = missing_fields(d.po_number, order.equipment_tag)
    found = rule_clause(rule)
    if found is None:
        return missing, []
    ending = f"{order.id} has no equipment tag." if "equipmentTag" in missing else f"{order.id} has both."
    text = f"A follow-up needs the purchase order number and equipment tag. {ending}"
    return missing, [Claim(text, [clause_key(*found), order_key(order)])]


def _document_finding(order: Order, documents: Sequence[Revision], today: date) -> Finding:
    current = current_revision(documents, today)
    listed = Claim(f"{order.id} is marked for document review.", [order_key(order)])
    if current.state == "conflict":
        names = " and ".join(str(r.revision) for r in current.revisions)
        return Finding(
            "conflict",
            "document_conflict",
            f"Revisions {names} of {order.document_id} disagree",
            [
                listed,
                *(
                    Claim(
                        f"{r.document_id} revision {r.revision}, approved from {r.effective}, says: {c.text}",
                        [clause_key(r, c)],
                    )
                    for r in current.revisions
                    for c in r.clauses
                ),
            ],
            [f"Which revision of {order.document_id} applies. A person has to decide."],
        )
    if current.state == "current":
        revision = current.revisions[0]
        return Finding(
            "answered",
            "document_current",
            f"{revision.document_id} revision {revision.revision} applies",
            [Claim(c.text, [clause_key(revision, c)]) for c in revision.clauses],
        )
    return Finding(
        "insufficient_evidence",
        "document_not_approved",
        "No approved document on file",
        [
            listed,
            *(
                Claim(
                    f"{r.document_id} revision {r.revision} is {_standing(r, today)}, "
                    "so it cannot be relied on.",
                    [clause_key(r, r.clauses[0])],
                )
                for r in documents
                if r.clauses
            ),
        ],
        [f"Whether {order.document_id} is acceptable. A person has to review it."],
    )


def _standing(revision: Revision, today: date) -> str:
    if revision.approval == "draft":
        return "a draft"
    if revision.approval == "withdrawn":
        return "withdrawn"
    return "not in effect yet" if revision.effective and revision.effective > today else "undated"
