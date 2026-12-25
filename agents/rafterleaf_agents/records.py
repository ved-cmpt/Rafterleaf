"""Project records, source keys and the business rules every process shares.

Dates are compared with the data set's own `today`. The real clock is never used here.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta
from pathlib import Path
from typing import Any

Json = dict[str, Any]

REPO = Path(__file__).resolve().parents[2]
SEED = REPO / "data" / "seed.json"

ORDER_ID = re.compile(r"\bWO-\d{4}\b")
DOCUMENT_ID = re.compile(r"\b[A-Z]{2}-\d{2}\b")
CLAUSE_KEY = re.compile(r"^([A-Z]{2}-\d{2})@(\d+):p(\d+):c(\d+)$")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"(?:\+?\d{1,2}[\s.-])?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b")


class NotFound(Exception):
    """The record does not exist in this project."""


@dataclass
class Project:
    id: str
    name: str
    today: date
    people: dict[str, str] = field(default_factory=dict)
    orders: list[Json] = field(default_factory=list)
    deliveries: list[Json] = field(default_factory=list)
    assets: list[Json] = field(default_factory=list)
    notes: list[Json] = field(default_factory=list)
    documents: list[Json] = field(default_factory=list)


def load_projects(paths: Iterable[Path]) -> dict[str, Project]:
    """Read data files in order. A later file may add notes or people to an earlier project."""
    projects: dict[str, Project] = {}
    today: date | None = None
    for path in paths:
        raw = json.loads(path.read_text(encoding="utf-8"))
        if "today" in raw:
            today = date.fromisoformat(raw["today"])
        if today is None:
            raise ValueError(f"{path.name} has no `today` and no earlier file set one")
        own = raw["project"]
        project = projects.setdefault(own["id"], Project(own["id"], own["name"], today))
        project.orders += raw["orders"]
        project.deliveries += raw["deliveries"]
        project.assets += raw["assets"]
        project.documents += raw["documents"]
        for person in raw["people"]:
            projects[person.get("project", own["id"])].people[person["id"]] = person["role"]
        for note in raw["notes"]:
            projects[note.get("project", own["id"])].notes.append(note)
    return projects


def redact(text: str) -> str:
    """Remove contact details that an answer never needs."""
    return PHONE.sub("[phone removed]", EMAIL.sub("[email removed]", text))


def evidence(source: str, kind: str, fields: Json, authority: str = "record") -> Json:
    return {"source": source, "kind": kind, "authority": authority, "fields": fields}


def _row(rows: list[Json], key: str, value: str) -> tuple[int, Json]:
    for index, row in enumerate(rows):
        if row[key] == value:
            return index + 2, row
    raise NotFound(value)


def order_evidence(project: Project, order_id: str) -> Json:
    row, order = _row(project.orders, "id", order_id)
    return evidence(f"{order_id}@v1:Orders:{row}", "order", dict(order))


def delivery_evidence(project: Project, po_number: str) -> Json:
    row, delivery = _row(project.deliveries, "poNumber", po_number)
    return evidence(f"{po_number}@v1:Deliveries:{row}", "delivery", dict(delivery))


def asset_evidence(project: Project, tag: str) -> Json:
    row, asset = _row(project.assets, "tag", tag)
    return evidence(f"{tag}@v1:Assets:{row}", "asset", dict(asset))


def note_evidence(note: Json) -> Json:
    fields = {"id": note["id"], "date": note["date"], "text": redact(note["text"])}
    return evidence(f"{note['id']}@v1", "note", fields)


def notes_for_order(project: Project, order_id: str) -> list[Json]:
    return [note_evidence(n) for n in project.notes if n["orderId"] == order_id]


def variance(delivery: Json) -> tuple[str, int | None]:
    """Return the kind of variance and its size in calendar days. Unknown is None, never zero."""
    required, expected, received = (
        date.fromisoformat(delivery[k]) if delivery[k] else None
        for k in ("required", "expected", "received")
    )
    if required and received:
        return "actual", (received - required).days
    if required and expected and not received:
        return "forecast", (expected - required).days
    return "unknown", None


# Documents


@dataclass(frozen=True)
class Revision:
    document: Json
    authority: str  # current, conflict, superseded, future, draft or withdrawn

    @property
    def id(self) -> str:
        return f"{self.document['documentId']}@{self.document['revision']}"


def _wording(document: Json) -> list[tuple[int, int, str]]:
    return sorted((c["page"], c["number"], c["text"]) for c in document["clauses"])


def revisions(project: Project, document_id: str) -> list[Revision]:
    """Classify every revision of one document."""
    docs = [d for d in project.documents if d["documentId"] == document_id]
    if not docs:
        raise NotFound(document_id)
    today = project.today.isoformat()
    live = [
        d
        for d in docs
        if d["approval"] == "approved" and d["effective"] and d["effective"] <= today
    ]
    latest = max((d["effective"] for d in live), default=None)
    tied = [d for d in live if d["effective"] == latest]
    newest = max(tied, key=lambda d: d["revision"], default=None)
    conflict = any(_wording(d) != _wording(tied[0]) for d in tied)

    def authority(doc: Json) -> str:
        if doc["approval"] != "approved":
            return str(doc["approval"])
        if doc not in live:
            return "future"
        if doc in tied and conflict:
            return "conflict"
        return "current" if doc is newest else "superseded"

    return [Revision(d, authority(d)) for d in docs]


def usable_revisions(project: Project) -> list[Revision]:
    """Revisions that search may return: the current one, or both sides of a conflict."""
    ids = dict.fromkeys(d["documentId"] for d in project.documents)
    return [r for i in ids for r in revisions(project, i) if r.authority in ("current", "conflict")]


def clause_evidence(revision: Revision, clause: Json) -> Json:
    doc = revision.document
    source = f"{revision.id}:p{clause['page']}:c{clause['number']}"
    fields = {
        "documentId": doc["documentId"],
        "title": doc["title"],
        "revision": doc["revision"],
        "effective": doc["effective"],
        "page": clause["page"],
        "clause": clause["number"],
        "text": redact(clause["text"]),
    }
    return evidence(source, "clause", fields, revision.authority)


def resolve(project: Project, source: str) -> Json:
    """Return the record behind one source key. A key with a wrong row or page does not resolve."""
    found: Json | None = None
    if match := CLAUSE_KEY.match(source):
        for revision in revisions(project, match[1]):
            if revision.authority in ("draft", "withdrawn", "future"):
                continue
            for clause in revision.document["clauses"]:
                item = clause_evidence(revision, clause)
                if item["source"] == source:
                    return item
        raise NotFound(source)
    record_id = source.partition("@")[0]
    if ":Orders:" in source:
        found = order_evidence(project, record_id)
    elif ":Deliveries:" in source:
        found = delivery_evidence(project, record_id)
    elif ":Assets:" in source:
        found = asset_evidence(project, record_id)
    else:
        found = next((note_evidence(n) for n in project.notes if n["id"] == record_id), None)
    if found is None or found["source"] != source:
        raise NotFound(source)
    return found


def weekly_counts(project: Project) -> Json:
    """Count the Monday to Sunday week that contains `today`. Every count lists its rows."""
    start = project.today - timedelta(days=project.today.weekday())
    end = start + timedelta(days=6)
    metrics: dict[str, list[str]] = {
        "received_this_week": [],
        "overdue": [],
        "no_delivery_date": [],
        "orders_needing_review": [],
    }
    for delivery in project.deliveries:
        source = delivery_evidence(project, delivery["poNumber"])["source"]
        received = delivery["received"]
        if received and start.isoformat() <= received <= end.isoformat():
            metrics["received_this_week"].append(source)
        if not received and delivery["required"] < project.today.isoformat():
            metrics["overdue"].append(source)
        if not received and not delivery["expected"]:
            metrics["no_delivery_date"].append(source)
    for order in project.orders:
        if order["status"] == "needs_review":
            metrics["orders_needing_review"].append(order_evidence(project, order["id"])["source"])
    return {
        "weekStart": start.isoformat(),
        "weekEnd": end.isoformat(),
        "metrics": {k: {"count": len(v), "sources": v} for k, v in metrics.items()},
    }
