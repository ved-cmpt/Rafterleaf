"""Plain Python decisions: status, precomputed facts, missing fields and required sources."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import cast

from .contract import FieldName, Status
from .records import Json, variance

FIELD_PHRASES: dict[FieldName, tuple[str, str]] = {
    "purchase_order_number": ("purchase order number", "poNumber"),
    "equipment_tag": ("equipment tag", "equipmentTag"),
}
RESPONSE_FIELDS = {
    "claims": "One short factual sentence for each entry in pointsToCover, in that order, citing "
    "its sources. Add at most one more only if the question needs it.",
    "missingFields": "Names in requiredFields marked MISSING. Otherwise an empty list.",
    "followUpQuestion": "One question for the coordinator when something is missing, or null.",
}


@dataclass
class Findings:
    """Everything the model may see and everything the checker holds it to."""

    question: str
    intent: str
    today: date
    status: Status
    order_id: str | None = None
    evidence: dict[str, Json] = field(default_factory=dict)
    facts: Json = field(default_factory=dict)
    required_fields: dict[str, str | None] = field(default_factory=dict)
    must_cite: list[list[str]] = field(default_factory=list)
    points: list[Json] = field(default_factory=list)

    @property
    def missing(self) -> list[FieldName]:
        return [cast(FieldName, k) for k, v in self.required_fields.items() if v is None]

    @property
    def order(self) -> Json | None:
        orders = (e["fields"] for e in self.evidence.values() if e["kind"] == "order")
        return next(orders, None)

    def _visible_evidence(self) -> list[Json]:
        """An old revision is shown without its wording, so an outdated rule cannot be repeated."""
        items = []
        for item in self.evidence.values():
            if item["authority"] == "superseded":
                fields = {k: v for k, v in item["fields"].items() if k != "text"}
                fields["supersededBy"] = self.facts["revision"]["currentRevision"]
                item = item | {"fields": fields}
            items.append(item)
        return items

    def payload(self) -> Json:
        """Structured input for the model. Instructions are sent separately."""
        return {
            # Counts already name their rows, so the rows themselves would only distract.
            "evidence": [] if "week" in self.facts else self._visible_evidence(),
            "facts": self.facts,
            "today": self.today.isoformat(),
            "intent": self.intent,
            "question": self.question,
            "requiredFields": {k: v or "MISSING" for k, v in self.required_fields.items()},
            "allowedSources": list(self.evidence),
            "responseFields": RESPONSE_FIELDS,
            "pointsToCover": self.points,
        }


def describe_variance(kind: str, days: int | None) -> str:
    if days is None:
        return "unknown"
    what = "received" if kind == "actual" else "expected"
    if days == 0:
        return f"{what} on the required date"
    unit = "day" if abs(days) == 1 else "days"
    return (
        f"{what} {abs(days)} calendar {unit} {'after' if days > 0 else 'before'} the required date"
    )


def delivery_facts(item: Json) -> Json:
    fields = item["fields"]
    kind, days = variance(fields)
    return {
        "required": fields["required"],
        "expected": fields["expected"] or "not recorded",
        "received": fields["received"] or "no receipt recorded",
        "difference": describe_variance(kind, days),
        "source": item["source"],
    }


def point(text: str, *sources: str) -> Json:
    """Something the answer has to cover, with the sources to cite. Python decides these."""
    return {"point": text, "sources": list(sources)}


def delivery_points(item: Json) -> list[Json]:
    fields = item["fields"]
    if fields["received"]:
        topics = ["The required date, the received date and the difference in days"]
    elif fields["expected"]:
        topics = [
            "The required date, the expected date and the difference in days",
            "That no receipt is recorded",
        ]
    else:
        topics = ["That no expected date is recorded", "The required date"]
    return [point(topic, item["source"]) for topic in topics]


def by_kind(items: list[Json], kind: str) -> list[Json]:
    return [i for i in items if i["kind"] == kind]


def decide(
    question: str,
    intent: str,
    today: date,
    order_id: str | None,
    items: list[Json],
    weekly: Json | None = None,
) -> Findings:
    """Choose the status from the records alone. The model has no say in it."""
    found = Findings(question, intent, today, "insufficient_evidence", order_id)
    found.evidence = {i["source"]: i for i in items}
    orders, deliveries = by_kind(items, "order"), by_kind(items, "delivery")
    clauses = by_kind(items, "clause")
    if intent == "procedure_or_instruction" and clauses:
        # The documents answer the question. An order's own zone or note is not an instruction.
        found.evidence = {c["source"]: c for c in clauses}
    found.must_cite = [list(found.evidence)] if items else []
    if orders:
        found.points = [
            point("What the records do not say about the question", orders[0]["source"])
        ]
    if deliveries:
        found.facts["delivery"] = delivery_facts(deliveries[0])

    if intent == "delivery_blocker" and orders and clauses:
        _decide_blocker(found, orders[0], deliveries, clauses[0])
    elif intent == "delivery_date" and deliveries:
        fields = deliveries[0]["fields"]
        known = fields["received"] or fields["expected"]
        found.required_fields = {"expected_delivery_date": known}
        found.status = "answered" if known else "insufficient_evidence"
        found.must_cite = [[deliveries[0]["source"]]]
        found.points = delivery_points(deliveries[0])
    elif intent == "procedure_or_instruction" and clauses:
        _decide_procedure(found, clauses)
    elif intent == "weekly_counts" and weekly:
        found.status = "answered"
        found.points = [
            point(
                "The number for the one count the question asks about, as a single sentence "
                "that cites every source listed for that count"
            )
        ]
        found.facts["week"] = {
            "from": weekly["weekStart"],
            "to": weekly["weekEnd"],
            "counts": {k: m for k, m in weekly["metrics"].items() if m["count"]},
        }
    return found


def _decide_blocker(found: Findings, order: Json, deliveries: list[Json], clause: Json) -> None:
    """A follow-up needs whatever the current procedure lists, so the list comes from its text."""
    text = clause["fields"]["text"].lower()
    found.required_fields = {
        name: order["fields"][column]
        for name, (phrase, column) in FIELD_PHRASES.items()
        if phrase in text
    }
    found.status = "needs_input" if found.missing else "answered"
    subject = deliveries[0] if deliveries else order
    found.must_cite = [[subject["source"]], [clause["source"]]]
    no_order = [point("That no purchase order number is recorded", order["source"])]
    found.points = [
        *(delivery_points(subject) if deliveries else no_order),
        point("What a delivery follow-up must include", clause["source"]),
    ]


def _decide_procedure(found: Findings, clauses: list[Json]) -> None:
    conflicting = [c for c in clauses if c["authority"] == "conflict"]
    if conflicting:
        found.status = "conflict"
        document = conflicting[0]["fields"]
        found.facts["conflict"] = {
            "documentId": document["documentId"],
            "revisions": sorted({c["fields"]["revision"] for c in conflicting}),
            "problem": "Both revisions are approved with the same effective date, "
            "but their text differs. A person must decide.",
        }
        found.must_cite = [[c["source"]] for c in conflicting]
        found.points = [
            *(
                point(f"What revision {c['fields']['revision']} says, naming it", c["source"])
                for c in conflicting
            ),
            point("That they conflict and a person must decide", *found.evidence),
        ]
        return
    found.status = "answered"
    current = next(c for c in clauses if c["authority"] == "current")
    old = [c for c in clauses if c["authority"] == "superseded"]
    found.must_cite = [[current["source"]], *([c["source"]] for c in old)]
    found.points = [
        point("What the current revision says about the question", current["source"]),
        *(
            point(
                f"Why revision {c['fields']['revision']} is not used: it was superseded by "
                f"revision {current['fields']['revision']}, which took effect later",
                c["source"],
                current["source"],
            )
            for c in old
        ),
    ]
    found.facts["revision"] = {
        "documentId": current["fields"]["documentId"],
        "currentRevision": current["fields"]["revision"],
        "effective": current["fields"]["effective"],
        "notUsed": [
            {
                "revision": c["fields"]["revision"],
                "effective": c["fields"]["effective"],
                "reason": f"superseded by revision {current['fields']['revision']}, "
                "which took effect later",
                "source": c["source"],
            }
            for c in old
        ],
    }
