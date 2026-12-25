"""Read project records. Every query is limited to one project."""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, or_, select, tuple_
from sqlalchemy.orm import Session

from . import rules
from .findings import Finding, finding_for
from .models import AssetRow, ClauseRow, DeliveryRow, NoteRow, OrderRow, RevisionRow
from .rules import Asset, Clause, CurrentRevision, Delivery, Note, Order, Revision


def to_order(r: OrderRow) -> Order:
    return Order(
        r.id, r.sheet_row, r.title, r.zone, r.status, r.po_number, r.equipment_tag, r.document_id, r.planned
    )


def to_delivery(r: DeliveryRow) -> Delivery:
    return Delivery(r.po_number, r.sheet_row, r.item, r.short_name, r.required, r.expected, r.received)


def to_asset(r: AssetRow) -> Asset:
    return Asset(r.tag, r.sheet_row, r.zone, r.description)


@dataclass(frozen=True)
class Match:
    revision: Revision
    clause: Clause
    contested: bool


class Records:
    """The records of one project, read inside one transaction."""

    def __init__(self, db: Session, project_id: str, today: date) -> None:
        self.db = db
        self.project_id = project_id
        self.today = today

    def order(self, order_id: str, *, hold: bool = False) -> Order | None:
        query = select(OrderRow).where(OrderRow.project_id == self.project_id, OrderRow.id == order_id)
        row = self.db.scalar(query.with_for_update(read=True) if hold else query)
        return to_order(row) if row else None

    def orders(
        self, *, search: str = "", status: str | None = None, after_row: int = 0, limit: int | None = None
    ) -> list[Order]:
        query = select(OrderRow).where(OrderRow.project_id == self.project_id, OrderRow.sheet_row > after_row)
        if status:
            query = query.where(OrderRow.status == status)
        if search:
            columns = (OrderRow.id, OrderRow.title, OrderRow.po_number, OrderRow.equipment_tag)
            query = query.where(or_(*(c.icontains(search, autoescape=True) for c in columns)))
        return [to_order(r) for r in self.db.scalars(query.order_by(OrderRow.sheet_row).limit(limit))]

    def delivery(self, po_number: str | None, *, hold: bool = False) -> Delivery | None:
        if po_number is None:
            return None
        query = select(DeliveryRow).where(
            DeliveryRow.project_id == self.project_id, DeliveryRow.po_number == po_number
        )
        row = self.db.scalar(query.with_for_update(read=True) if hold else query)
        return to_delivery(row) if row else None

    def asset(self, tag: str, *, hold: bool = False) -> Asset | None:
        query = select(AssetRow).where(AssetRow.project_id == self.project_id, AssetRow.tag == tag)
        row = self.db.scalar(query.with_for_update(read=True) if hold else query)
        return to_asset(row) if row else None

    def assets_in_zone(self, zone: str) -> list[Asset]:
        query = select(AssetRow).where(AssetRow.project_id == self.project_id, AssetRow.zone == zone)
        return [to_asset(r) for r in self.db.scalars(query.order_by(AssetRow.sheet_row))]

    def notes(self, order_id: str) -> list[Note]:
        query = select(NoteRow).where(NoteRow.project_id == self.project_id, NoteRow.order_id == order_id)
        return [
            Note(r.id, r.order_id, r.date, r.text) for r in self.db.scalars(query.order_by(NoteRow.position))
        ]

    def revisions(self, document_ids: Iterable[str] | None = None) -> list[Revision]:
        of_project = RevisionRow.project_id == self.project_id
        rows = select(RevisionRow).where(of_project)
        clauses = select(ClauseRow).where(ClauseRow.project_id == self.project_id)
        if document_ids is not None:
            wanted = list(document_ids)
            rows = rows.where(RevisionRow.document_id.in_(wanted))
            clauses = clauses.where(ClauseRow.document_id.in_(wanted))
        grouped: dict[tuple[str, int], list[Clause]] = {}
        for c in self.db.scalars(clauses.order_by(ClauseRow.page, ClauseRow.number)):
            grouped.setdefault((c.document_id, c.revision), []).append(Clause(c.number, c.page, c.text))
        return [
            Revision(
                r.document_id,
                r.title,
                r.revision,
                r.approval,  # type: ignore[arg-type]
                r.effective,
                r.pages,
                tuple(grouped.get((r.document_id, r.revision), [])),
            )
            for r in self.db.scalars(rows.order_by(RevisionRow.document_id, RevisionRow.revision))
        ]

    def receiving_procedure(self) -> CurrentRevision:
        return rules.current_revision(self.revisions([rules.RULE_DOCUMENT]), self.today)

    def findings(self, orders: Sequence[Order]) -> list[tuple[Order, Delivery | None, Finding]]:
        numbers = {o.po_number for o in orders if o.po_number}
        rows = self.db.scalars(
            select(DeliveryRow).where(
                DeliveryRow.project_id == self.project_id, DeliveryRow.po_number.in_(numbers)
            )
        )
        deliveries = {r.po_number: to_delivery(r) for r in rows}
        documents = self.revisions({rules.RULE_DOCUMENT} | {o.document_id for o in orders if o.document_id})
        procedure = rules.current_revision(
            (r for r in documents if r.document_id == rules.RULE_DOCUMENT), self.today
        )
        result = []
        for order in orders:
            delivery = deliveries.get(order.po_number) if order.po_number else None
            own = [r for r in documents if r.document_id == order.document_id]
            result.append((order, delivery, finding_for(order, delivery, own, procedure, self.today)))
        return result

    def search(self, words: str, limit: int) -> list[Match]:
        """Keyword search. Superseded, draft and withdrawn revisions are left out before searching."""
        by_document: dict[str, list[Revision]] = {}
        for r in self.revisions():
            by_document.setdefault(r.document_id, []).append(r)
        allowed: dict[tuple[str, int], tuple[Revision, bool]] = {}
        for group in by_document.values():
            current = rules.current_revision(group, self.today)
            for r in current.revisions:
                allowed[(r.document_id, r.revision)] = (r, current.state == "conflict")
        if not allowed:
            return []
        query = func.websearch_to_tsquery("english", words)
        found = self.db.scalars(
            select(ClauseRow)
            .join(
                RevisionRow,
                (RevisionRow.project_id == ClauseRow.project_id)
                & (RevisionRow.document_id == ClauseRow.document_id)
                & (RevisionRow.revision == ClauseRow.revision),
            )
            .where(
                ClauseRow.project_id == self.project_id,
                tuple_(ClauseRow.document_id, ClauseRow.revision).in_(list(allowed)),
                RevisionRow.search.op("||")(ClauseRow.search).op("@@")(query),
            )
            .order_by(
                func.ts_rank(ClauseRow.search, query).desc(),
                ClauseRow.document_id,
                ClauseRow.revision,
                ClauseRow.page,
                ClauseRow.number,
            )
            .limit(limit)
        )
        return [
            Match(allowed[(c.document_id, c.revision)][0], Clause(c.number, c.page, c.text), contested)
            for c in found
            for contested in [allowed[(c.document_id, c.revision)][1]]
        ]

    def source(self, key: str) -> Order | Delivery | Asset | Note | tuple[Revision, Clause] | None:
        """The exact record behind a source key, or None. The row number must match too."""
        if m := re.fullmatch(r"([^@:]+)@v1:(Orders|Deliveries|Assets):\d+", key):
            name, sheet = m.groups()
            if sheet == "Orders":
                order = self.order(name)
                return order if order and rules.order_key(order) == key else None
            if sheet == "Deliveries":
                delivery = self.delivery(name)
                return delivery if delivery and rules.delivery_key(delivery) == key else None
            asset = self.asset(name)
            return asset if asset and rules.asset_key(asset) == key else None
        if m := re.fullmatch(r"([^@:]+)@v1", key):
            row = self.db.get(NoteRow, (self.project_id, m[1]))
            return Note(row.id, row.order_id, row.date, row.text) if row else None
        if m := re.fullmatch(r"([^@:]+)@\d+:p\d+:c\d+", key):
            for revision in self.revisions([m[1]]):
                for clause in revision.clauses:
                    if rules.clause_key(revision, clause) == key:
                        return revision, clause
        return None
