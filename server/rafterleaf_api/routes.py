"""The routes under /api/v1."""

import base64
import binascii
from collections.abc import Callable
from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Path, Query, Request, Response
from sqlalchemy import or_, select

from . import access, delivery, followups, rules
from .access import GateDep, Unit
from .errors import ApiError, not_found
from .findings import Finding
from .models import Event, FollowUp, Outbox
from .rules import Asset, Clause, Delivery, Note, Order, Revision
from .schemas import (
    AssetOut,
    ChangeOut,
    ClaimOut,
    ClauseOut,
    DecideIn,
    DecisionOut,
    DeliveryOut,
    DeliveryStatus,
    DocumentOut,
    EditIn,
    ErrorOut,
    EventOut,
    EvidenceOut,
    ExpectedEdit,
    FindingOut,
    FindingSummary,
    FollowUpList,
    FollowUpOut,
    HistoryOut,
    Identifier,
    NewSessionOut,
    NoteOut,
    OrderDetail,
    OrderListItem,
    OrderOut,
    OrderPage,
    OrderStatus,
    PersonaIn,
    PersonaOut,
    ProjectOut,
    ReportLine,
    ReportOut,
    RevisionOut,
    Search,
    SearchHit,
    SearchOut,
    SessionOut,
    StartIn,
    VersionOut,
)


def errors(*statuses: int) -> dict[int | str, dict[str, Any]]:
    return {status: {"model": ErrorOut} for status in statuses}


router = APIRouter(prefix="/api/v1", responses=errors(401, 422, 429, 503))
OrderId = Annotated[Identifier, Path(examples=["WO-1042"])]
Cursor = Annotated[str | None, Query(max_length=40, description="nextCursor from the page before")]


# --- Paging ---


def write_cursor(position: int) -> str:
    return base64.urlsafe_b64encode(f"after:{position}".encode()).decode()


def read_cursor(cursor: str | None) -> int:
    if cursor is None:
        return 0
    try:
        name, _, position = (
            base64.b64decode(cursor, altchars=b"-_", validate=True).decode("ascii").partition(":")
        )
        if name == "after" and position.isdecimal() and len(position) < 10:
            return int(position)
    except (binascii.Error, ValueError):
        pass
    message = "Use the nextCursor value from the page before."
    raise ApiError(422, "invalid_request", message, fields=[{"field": "cursor", "message": message}])


# --- Records to responses ---


def order_out(o: Order) -> OrderOut:
    return OrderOut.model_validate({**vars(o), "source": rules.order_key(o)})


def delivery_out(d: Delivery) -> DeliveryOut:
    return DeliveryOut.model_validate({**vars(d), "source": rules.delivery_key(d)})


def asset_out(a: Asset) -> AssetOut:
    return AssetOut.model_validate({**vars(a), "source": rules.asset_key(a)})


def note_out(n: Note) -> NoteOut:
    return NoteOut.model_validate({**vars(n), "source": rules.note_key(n)})


def clause_values(r: Revision, c: Clause, *, current: bool) -> dict[str, Any]:
    return {
        "document_id": r.document_id,
        "title": r.title,
        "revision": r.revision,
        "approval": r.approval,
        "effective": r.effective,
        "page": c.page,
        "number": c.number,
        "text": c.text,
        "is_current": current,
        "source": rules.clause_key(r, c),
    }


def finding_out(f: Finding) -> FindingOut:
    return FindingOut(
        **summary_out(f).model_dump(),
        claims=[ClaimOut(text=c.text, sources=c.sources) for c in f.claims],
        limits=f.limits,
        missing=f.missing,
        can_follow_up=f.can_follow_up,
    )


def summary_out(f: Finding) -> FindingSummary:
    return FindingSummary.model_validate(f)


def follow_up_out(unit: Unit, follow_up: FollowUp) -> FollowUpOut:
    versions = followups.versions(unit, follow_up)
    changes: list[rules.Change] = []
    if follow_up.state == "submitted":
        about = followups.subject(unit, follow_up.order_id)
        changes = followups.evidence_changes(unit, about, versions[-1])
    outbox = unit.db.scalar(select(Outbox).where(Outbox.follow_up_id == follow_up.id))
    status = None
    if outbox is not None:
        waiting = outbox.status == "pending" and not unit.settings.business_url
        status = DeliveryStatus.model_validate(
            {
                "status": "not_connected" if waiting else outbox.status,
                "attempts": outbox.attempts,
                "reference": outbox.reference,
                "last_error": outbox.last_error,
            }
        )
    missing = [] if follow_up.equipment_tag else ["equipmentTag"]
    if not follow_up.request.strip():
        missing.append("request")
    return FollowUpOut(
        order_id=follow_up.order_id,
        state=follow_up.state,  # type: ignore[arg-type]
        edit=follow_up.edit,
        equipment_tag=follow_up.equipment_tag,
        request=follow_up.request,
        missing=missing,
        created_by=follow_up.created_by,
        record_id=follow_up.record_id,
        can_decide=unit.caller.role == "supervisor"
        and follow_up.state == "submitted"
        and unit.caller.person_id not in (versions[-1].submitted_by, follow_up.created_by),
        evidence_changes=[ChangeOut.model_validate(c) for c in changes],
        versions=[VersionOut.model_validate(v) for v in versions],
        decisions=[DecisionOut.model_validate(d) for d in followups.decisions(unit, follow_up)],
        delivery=status,
    )


# --- Demo session ---


def session_values(unit: Unit) -> dict[str, Any]:
    people = [
        PersonaOut(id=p.id, name=p.name, role=m.role)  # type: ignore[arg-type]
        for p, m in access.personas(unit.db, unit.caller.project_id)
    ]
    caller = unit.caller
    return {
        "persona": PersonaOut(id=caller.person_id, name=caller.name, role=caller.role),
        "personas": people,
        "project": ProjectOut(id=caller.project_id, name=caller.project_name, today=caller.today),
        "expires_at": caller.expires_at,
    }


@router.post("/demo/sessions", status_code=201, tags=["Demo session"])
def start_demo(request: Request, gate: GateDep) -> NewSessionOut:
    """Creates a private demo workspace. Send the token as a bearer token from then on."""
    with gate.sessions.begin() as db:
        token = access.start_workspace(db, request.state.visitor, gate.trace_id, gate.settings)
    gate.token = token
    with gate.open("open_session") as unit:
        return NewSessionOut(token=token, **session_values(unit))


@router.get("/session", tags=["Demo session"])
def read_session(gate: GateDep) -> SessionOut:
    with gate.open("open_session") as unit:
        return SessionOut(**session_values(unit))


@router.put("/session/persona", tags=["Demo session"], responses=errors(404))
def change_persona(body: PersonaIn, gate: GateDep) -> SessionOut:
    """Switches between the demo people. The role always comes from the server's records."""
    with gate.open("switch_persona") as unit:
        access.switch_persona(unit, gate.token or "", body.person_id)
    with gate.open("open_session") as unit:
        return SessionOut(**session_values(unit))


@router.delete("/session", status_code=204, tags=["Demo session"])
def end_session(gate: GateDep) -> Response:
    with gate.open("end_demo") as unit:
        access.end_workspace(unit)
    return Response(status_code=204)


# --- Reading records ---


@router.get("/projects", tags=["Records"])
def list_projects(gate: GateDep) -> list[ProjectOut]:
    with gate.open("list_projects") as unit:
        c = unit.caller
        return [ProjectOut(id=c.project_id, name=c.project_name, today=c.today)]


@router.get("/orders", tags=["Records"])
def list_orders(
    gate: GateDep,
    q: Annotated[Search, Query(description="Matches the ID, title, purchase order or equipment tag")] = "",
    status: OrderStatus | None = None,
    cursor: Cursor = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> OrderPage:
    with gate.open("list_orders") as unit:
        found = unit.records.orders(search=q, status=status, after_row=read_cursor(cursor), limit=limit + 1)
        page = found[:limit]
        return OrderPage(
            items=[
                OrderListItem(**order_out(o).model_dump(), finding=summary_out(f))
                for o, _, f in unit.records.findings(page)
            ],
            next_cursor=write_cursor(page[-1].row) if len(found) > limit else None,
        )


@router.get("/orders/{order_id}", tags=["Records"], responses=errors(404))
def read_order(order_id: OrderId, gate: GateDep) -> OrderDetail:
    with gate.open("open_order") as unit:
        about = followups.subject(unit, order_id)
        return OrderDetail(
            order=order_out(about.order),
            delivery=delivery_out(about.delivery) if about.delivery else None,
            finding=finding_out(about.finding),
            notes=[note_out(n) for n in unit.records.notes(order_id)],
            zone_assets=[asset_out(a) for a in unit.records.assets_in_zone(about.order.zone)],
        )


@router.get("/evidence/{source_key}", tags=["Records"], responses=errors(404))
def read_evidence(
    source_key: Annotated[Identifier, Path(examples=["PO-318@v1:Deliveries:8"])], gate: GateDep
) -> EvidenceOut:
    with gate.open("open_evidence") as unit:
        match unit.records.source(source_key):
            case Order() as o:
                label = f"{o.id}, Orders row {o.row}"
                return EvidenceOut(kind="order", key=source_key, label=label, record=order_out(o))
            case Delivery() as d:
                label = f"{d.po_number}, Deliveries row {d.row}"
                return EvidenceOut(kind="delivery", key=source_key, label=label, record=delivery_out(d))
            case Asset() as a:
                label = f"{a.tag}, Assets row {a.row}"
                return EvidenceOut(kind="asset", key=source_key, label=label, record=asset_out(a))
            case Note() as n:
                return EvidenceOut(
                    kind="note", key=source_key, label=f"Field note {n.id}", record=note_out(n)
                )
            case (Revision() as r, Clause() as c):
                current = rules.current_revision(unit.records.revisions([r.document_id]), unit.caller.today)
                label = f"{r.document_id} revision {r.revision}, page {c.page}, clause {c.number}"
                clause = ClauseOut(**clause_values(r, c, current=r in current.revisions))
                return EvidenceOut(kind="clause", key=source_key, label=label, record=clause)
        raise not_found()


@router.get("/documents/search", tags=["Records"])
def search_documents(
    gate: GateDep,
    q: Annotated[Search, Query(min_length=2)],
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> SearchOut:
    """Keyword search only. Old, draft and withdrawn revisions are never searched."""
    with gate.open("search_documents") as unit:
        return SearchOut(
            items=[
                SearchHit(**clause_values(m.revision, m.clause, current=True), contested=m.contested)
                for m in unit.records.search(q, limit)
            ]
        )


@router.get("/documents/{document_id}", tags=["Records"], responses=errors(404))
def read_document(document_id: Annotated[Identifier, Path(examples=["RC-07"])], gate: GateDep) -> DocumentOut:
    """Every revision, which one is current, and why the others are not used."""
    with gate.open("open_document") as unit:
        revisions = unit.records.revisions([document_id])
        if not revisions:
            raise not_found()
        today = unit.caller.today
        current = rules.current_revision(revisions, today)
        status: dict[str, rules.Status] = {
            "current": "answered",
            "conflict": "conflict",
            "none": "insufficient_evidence",
        }
        return DocumentOut(
            document_id=document_id,
            title=(current.revisions or revisions)[-1].title,
            status=status[current.state],
            revisions=[
                RevisionOut(
                    revision=r.revision,
                    approval=r.approval,
                    effective=r.effective,
                    is_current=r in current.revisions,
                    not_used_because=rules.why_not_used(r, current, today),
                    clauses=[
                        ClauseOut(**clause_values(r, c, current=r in current.revisions)) for c in r.clauses
                    ],
                )
                for r in revisions
            ],
        )


@router.get("/reports/weekly", tags=["Records"])
def weekly_report(gate: GateDep) -> ReportOut:
    """Counts for the week around the project's current day. Each count lists its records."""
    with gate.open("open_report") as unit:
        monday, sunday = rules.week_of(unit.caller.today)
        rows = unit.records.findings(unit.records.orders())

        def line(wanted: Callable[[Order, Delivery | None, Finding], bool]) -> ReportLine:
            hits = [(o, d) for o, d, f in rows if wanted(o, d, f)]
            sources = [rules.delivery_key(d) if d else rules.order_key(o) for o, d in hits]
            return ReportLine(count=len(hits), order_ids=[o.id for o, _ in hits], sources=sources)

        return ReportOut(
            week_start=monday,
            week_end=sunday,
            as_of=unit.caller.today,
            received=line(lambda o, d, f: bool(d and d.received and monday <= d.received <= sunday)),
            forecast_late=line(lambda o, d, f: f.kind == "late_forecast"),
            no_expected_date=line(lambda o, d, f: f.kind == "no_expected_date"),
            waiting_for_review=line(lambda o, d, f: o.status == "needs_review"),
        )


# --- Follow-ups ---


def in_workspace(unit: Unit, state: str | None = None) -> list[FollowUp]:
    query = select(FollowUp).where(FollowUp.workspace_id == unit.caller.workspace_id)
    if state:
        query = query.where(FollowUp.state == state)
    return list(unit.db.scalars(query.order_by(FollowUp.order_id)))


@router.get("/follow-ups", tags=["Follow-ups"], responses=errors(403))
def list_follow_ups(gate: GateDep) -> FollowUpList:
    with gate.open("list_follow_ups") as unit:
        unit.require("coordinator", "supervisor", "auditor")
        return FollowUpList(items=[follow_up_out(unit, f) for f in in_workspace(unit)])


@router.get("/review-queue", tags=["Follow-ups"], responses=errors(403))
def review_queue(gate: GateDep) -> FollowUpList:
    """Submitted follow-ups. `canDecide` says whether this person may decide."""
    with gate.open("open_review_queue") as unit:
        unit.require("coordinator", "supervisor", "auditor")
        return FollowUpList(items=[follow_up_out(unit, f) for f in in_workspace(unit, "submitted")])


@router.post("/follow-ups", status_code=201, tags=["Follow-ups"], responses=errors(403, 404, 409))
def start_follow_up(body: StartIn, gate: GateDep) -> FollowUpOut:
    with gate.open("start_follow_up") as unit:
        return follow_up_out(unit, followups.start(unit, body.order_id))


@router.get("/follow-ups/{order_id}", tags=["Follow-ups"], responses=errors(403, 404))
def read_follow_up(order_id: OrderId, gate: GateDep) -> FollowUpOut:
    with gate.open("open_follow_up") as unit:
        unit.require("coordinator", "supervisor", "auditor")
        return follow_up_out(unit, followups.find(unit, order_id))


@router.patch("/follow-ups/{order_id}", tags=["Follow-ups"], responses=errors(403, 404, 409))
def edit_follow_up(order_id: OrderId, body: EditIn, gate: GateDep) -> FollowUpOut:
    with gate.open("edit_follow_up") as unit:
        changed = followups.edit(unit, order_id, body.expected_edit, body.equipment_tag, body.request)
        return follow_up_out(unit, changed)


@router.post("/follow-ups/{order_id}/submit", tags=["Follow-ups"], responses=errors(403, 404, 409))
def submit_follow_up(order_id: OrderId, body: ExpectedEdit, gate: GateDep) -> FollowUpOut:
    with gate.open("submit_follow_up") as unit:
        return follow_up_out(unit, followups.submit(unit, order_id, body.expected_edit))


@router.post("/follow-ups/{order_id}/revise", tags=["Follow-ups"], responses=errors(403, 404, 409))
def revise_follow_up(order_id: OrderId, body: ExpectedEdit, gate: GateDep) -> FollowUpOut:
    """Opens a returned follow-up again. The next submission becomes a new version."""
    with gate.open("revise_follow_up") as unit:
        return follow_up_out(unit, followups.revise(unit, order_id, body.expected_edit))


@router.post("/follow-ups/{order_id}/decision", tags=["Follow-ups"], responses=errors(403, 404, 409))
def decide(
    order_id: OrderId, body: DecideIn, gate: GateDep, request: Request, later: BackgroundTasks
) -> FollowUpOut:
    """Approval records a fictional internal follow-up. It buys nothing and contacts nobody."""
    with gate.open("decide_follow_up") as unit:
        if body.outcome == "returned" and not body.reason:
            message = "Give a reason so the coordinator knows what to change."
            raise ApiError(422, "missing_fields", message, fields=[{"field": "reason", "message": message}])
        follow_up, outbox = followups.decide(unit, order_id, body.version, body.outcome, body.reason or None)
        result = follow_up_out(unit, follow_up)
    if outbox is not None:
        later.add_task(request.app.state.courier.deliver, outbox.id)
    return result


@router.post("/follow-ups/{order_id}/delivery/retry", tags=["Follow-ups"], responses=errors(403, 404, 409))
def retry_delivery(order_id: OrderId, gate: GateDep, request: Request, later: BackgroundTasks) -> FollowUpOut:
    """One more try after the automatic ones failed. It looks for a saved follow-up first."""
    with gate.open("retry_delivery") as unit:
        unit.require("supervisor")
        follow_up = followups.find(unit, order_id)
        outbox = delivery.allow_retry(unit, follow_up)
        unit.db.flush()
        result = follow_up_out(unit, follow_up)
    later.add_task(request.app.state.courier.deliver, outbox.id)
    return result


# --- History ---


@router.get("/history", tags=["History"], responses=errors(403))
def read_history(
    gate: GateDep, cursor: Cursor = None, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> HistoryOut:
    """Coordinators see their own steps and the steps on follow-ups they started."""
    with gate.open("open_history") as unit:
        unit.require("coordinator", "supervisor", "auditor")
        caller = unit.caller
        query = select(Event).where(
            Event.workspace_id == caller.workspace_id, Event.sequence > read_cursor(cursor)
        )
        if caller.role == "coordinator":
            own = select(FollowUp.order_id).where(
                FollowUp.workspace_id == caller.workspace_id, FollowUp.created_by == caller.person_id
            )
            query = query.where(or_(Event.actor_id == caller.person_id, Event.order_id.in_(own)))
        found = list(unit.db.scalars(query.order_by(Event.sequence).limit(limit + 1)))
        page = found[:limit]
        return HistoryOut(
            items=[
                EventOut(
                    sequence=e.sequence,
                    at=caller.clock_start + timedelta(minutes=e.sequence - 1),
                    recorded_at=e.recorded_at,
                    actor_id=e.actor_id,
                    actor=e.actor_name,
                    action=e.action,
                    order_id=e.order_id,
                    version=e.version,
                    result=e.result,  # type: ignore[arg-type]
                    detail=e.detail,
                    trace_id=e.trace_id,
                )
                for e in page
            ],
            next_cursor=write_cursor(page[-1].sequence) if len(found) > limit else None,
        )
