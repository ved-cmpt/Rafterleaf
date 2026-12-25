"""The review flow: draft, submit, then approve or return."""

from dataclasses import dataclass
from typing import Literal

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from . import rules
from .access import Unit
from .errors import ApiError, not_found
from .findings import Finding, finding_for, long_date
from .models import DecisionRow, FollowUp, FollowUpVersion, Outbox
from .rules import Delivery, Order


@dataclass(frozen=True)
class Subject:
    order: Order
    delivery: Delivery | None
    finding: Finding
    procedure: rules.CurrentRevision


def subject(unit: Unit, order_id: str, *, hold: bool = False) -> Subject:
    order = unit.records.order(order_id, hold=hold)
    if order is None:
        raise not_found()
    delivery = unit.records.delivery(order.po_number, hold=hold)
    procedure = unit.records.receiving_procedure()
    documents = unit.records.revisions([order.document_id]) if order.document_id else []
    finding = finding_for(order, delivery, documents, procedure, unit.caller.today)
    return Subject(order, delivery, finding, procedure)


def find(unit: Unit, order_id: str, *, lock: bool = False) -> FollowUp:
    query = select(FollowUp).where(
        FollowUp.workspace_id == unit.caller.workspace_id, FollowUp.order_id == order_id
    )
    found = unit.db.scalar(query.with_for_update() if lock else query)
    if found is None:
        raise not_found()
    return found


def versions(unit: Unit, follow_up: FollowUp) -> list[FollowUpVersion]:
    query = select(FollowUpVersion).where(FollowUpVersion.follow_up_id == follow_up.id)
    return list(unit.db.scalars(query.order_by(FollowUpVersion.number)))


def decisions(unit: Unit, follow_up: FollowUp) -> list[DecisionRow]:
    query = select(DecisionRow).where(DecisionRow.follow_up_id == follow_up.id)
    return list(unit.db.scalars(query.order_by(DecisionRow.version)))


def evidence_changes(
    unit: Unit, about: Subject, version: FollowUpVersion, *, hold: bool = False
) -> list[rules.Change]:
    """What changed in the source records since this version was submitted."""
    if about.delivery is None:
        return [rules.Change("delivery", version.po_number, None)]
    asset = unit.records.asset(version.equipment_tag, hold=hold)
    now = rules.snapshot(about.order, about.delivery, asset, about.procedure)
    return rules.changes(version.evidence, now)


def opening_request(delivery: Delivery) -> str:
    item = f"{delivery.po_number} ({delivery.item.lower()})"
    if delivery.expected is None:
        return f"Please give an expected delivery date for {item}."
    return (
        f"Please confirm whether {item} will arrive on {long_date(delivery.expected)}, "
        "and send the receipt once it is in."
    )


def conflict(code: str, message: str, order_id: str) -> ApiError:
    return ApiError(409, code, message, order_id=order_id)


def start(unit: Unit, order_id: str) -> FollowUp:
    unit.require("coordinator")
    about = subject(unit, order_id)
    if not about.finding.can_follow_up or about.delivery is None:
        raise conflict("not_needed", "This work order does not need a delivery follow-up.", order_id)
    follow_up = FollowUp(
        workspace_id=unit.caller.workspace_id,
        order_id=order_id,
        state="needs_input" if about.finding.missing else "draft",
        equipment_tag=about.order.equipment_tag,
        request=opening_request(about.delivery),
        created_by=unit.caller.person_id,
    )
    unit.db.add(follow_up)
    try:
        unit.db.flush()
    except IntegrityError:
        raise conflict("already_started", "This work order already has a follow-up.", order_id) from None
    unit.record("start_follow_up", order_id=order_id)
    return follow_up


def _editable(unit: Unit, order_id: str, expected_edit: int) -> FollowUp:
    follow_up = find(unit, order_id, lock=True)
    if follow_up.state not in ("needs_input", "draft"):
        raise conflict("locked", "A submitted follow-up cannot be edited.", order_id)
    _same_edit(follow_up, expected_edit)
    return follow_up


def _same_edit(follow_up: FollowUp, expected_edit: int) -> None:
    if follow_up.edit != expected_edit:
        message = "This follow-up changed since you opened it. Load it again."
        raise conflict("stale_version", message, follow_up.order_id)


def edit(
    unit: Unit, order_id: str, expected_edit: int, equipment_tag: str | None, request: str | None
) -> FollowUp:
    unit.require("coordinator")
    follow_up = _editable(unit, order_id, expected_edit)
    if equipment_tag is not None:
        about = subject(unit, order_id)
        asset = unit.records.asset(equipment_tag)
        if asset is None or not rules.tag_allowed(about.order, asset):
            message = f"Choose a tag from zone {about.order.zone} of the asset register."
            raise ApiError(
                422,
                "tag_not_in_zone",
                message,
                order_id=order_id,
                fields=[{"field": "equipmentTag", "message": message}],
            )
        follow_up.equipment_tag = asset.tag
        follow_up.state = "draft"
        unit.record("confirm_tag", order_id=order_id, detail=rules.asset_key(asset))
    if request is not None:
        follow_up.request = request
        unit.record("edit_request", order_id=order_id)
    follow_up.edit += 1
    return follow_up


def submit(unit: Unit, order_id: str, expected_edit: int) -> FollowUp:
    unit.require("coordinator")
    follow_up = _editable(unit, order_id, expected_edit)
    about = subject(unit, order_id, hold=True)
    if about.delivery is None or not about.finding.can_follow_up:
        raise conflict("not_needed", "This work order no longer needs a delivery follow-up.", order_id)
    missing = rules.missing_fields(about.delivery.po_number, follow_up.equipment_tag)
    if not follow_up.request.strip():
        missing.append("request")
    if missing or follow_up.equipment_tag is None:
        fields = [{"field": name, "message": "Needed before submitting."} for name in missing]
        raise ApiError(422, "missing_fields", "Some details are missing.", order_id=order_id, fields=fields)
    asset = unit.records.asset(follow_up.equipment_tag, hold=True)
    if asset is None or not rules.tag_allowed(about.order, asset):
        raise conflict("evidence_changed", "The equipment tag no longer matches the order's zone.", order_id)
    if about.procedure.state != "current":
        raise conflict("no_current_procedure", "There is no single current receiving procedure.", order_id)

    number = len(versions(unit, follow_up)) + 1
    procedure = about.procedure.revisions[0]
    unit.db.add(
        FollowUpVersion(
            follow_up_id=follow_up.id,
            number=number,
            po_number=about.delivery.po_number,
            equipment_tag=asset.tag,
            issue=about.finding.summary,
            request=follow_up.request.strip(),
            sources=[
                rules.order_key(about.order),
                rules.delivery_key(about.delivery),
                *(rules.clause_key(procedure, c) for c in procedure.clauses if c.number == rules.RULE_CLAUSE),
                rules.asset_key(asset),
            ],
            evidence=rules.snapshot(about.order, about.delivery, asset, about.procedure),
            submitted_by=unit.caller.person_id,
        )
    )
    follow_up.state = "submitted"
    follow_up.edit += 1
    unit.record("submit_follow_up", order_id=order_id, version=number)
    return follow_up


def revise(unit: Unit, order_id: str, expected_edit: int) -> FollowUp:
    unit.require("coordinator")
    follow_up = find(unit, order_id, lock=True)
    if follow_up.state != "returned":
        raise conflict("not_returned", "Only a returned follow-up can be revised.", order_id)
    _same_edit(follow_up, expected_edit)
    follow_up.state = "draft"
    follow_up.edit += 1
    unit.record("revise_follow_up", order_id=order_id, version=len(versions(unit, follow_up)) + 1)
    return follow_up


def decide(
    unit: Unit, order_id: str, version: int, outcome: Literal["approved", "returned"], reason: str | None
) -> tuple[FollowUp, Outbox | None]:
    """Saves the decision and, for an approval, its one outbox record in the same transaction."""
    unit.require("supervisor")
    # The row lock makes a second simultaneous decision wait, then see that it is too late.
    follow_up = find(unit, order_id, lock=True)
    if follow_up.state != "submitted":
        raise conflict("nothing_to_decide", "There is no submitted follow-up to decide on.", order_id)
    latest = versions(unit, follow_up)[-1]
    if latest.number != version:
        raise conflict("stale_version", "A newer version was submitted. Review that one.", order_id)
    if unit.caller.person_id in (latest.submitted_by, follow_up.created_by):
        raise ApiError(403, "own_follow_up", "You cannot decide on your own follow-up.", order_id=order_id)
    if outcome == "approved" and evidence_changes(
        unit, subject(unit, order_id, hold=True), latest, hold=True
    ):
        message = (
            "A source record changed after this was submitted. Return it so a new version can be prepared."
        )
        raise conflict("evidence_changed", message, order_id)

    unit.db.add(
        DecisionRow(
            follow_up_id=follow_up.id,
            version=version,
            outcome=outcome,
            reason=reason,
            decided_by=unit.caller.person_id,
        )
    )
    follow_up.state = outcome
    follow_up.edit += 1
    outbox = None
    if outcome == "approved":
        follow_up.record_id = f"FU-{order_id.removeprefix('WO-')}"
        outbox = Outbox(
            follow_up_id=follow_up.id,
            delivery_key=f"followup-{follow_up.id}",
            payload={
                "recordId": follow_up.record_id,
                "orderId": order_id,
                "poNumber": latest.po_number,
                "equipmentTag": latest.equipment_tag,
                "request": latest.request,
            },
            trace_id=unit.trace_id,
        )
        unit.db.add(outbox)
    unit.db.flush()
    action = "approve_follow_up" if outcome == "approved" else "return_follow_up"
    unit.record(action, order_id=order_id, version=version, detail=reason)
    return follow_up, outbox
