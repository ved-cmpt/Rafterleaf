"""What the API accepts and returns. Names are camelCase, like the shared data."""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

from .access import Result, Role
from .findings import Kind
from .rules import Approval, Status

OrderStatus = Literal["waiting_materials", "scheduled", "in_progress", "needs_review", "complete"]
FollowUpState = Literal["needs_input", "draft", "submitted", "returned", "approved"]


def readable(value: str) -> str:
    if any(ord(c) < 32 and c not in "\n\t" for c in value) or "\x7f" in value:
        raise ValueError("Control characters are not allowed.")
    return value


Plain = AfterValidator(readable)
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=80), Plain]
Search = Annotated[str, StringConstraints(max_length=100, strip_whitespace=True), Plain]
RequestText = Annotated[str, StringConstraints(max_length=600), Plain]
Reason = Annotated[str, StringConstraints(max_length=600, strip_whitespace=True), Plain]


class Out(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class In(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid")


class FieldProblem(Out):
    field: str
    message: str


class ErrorOut(Out):
    code: str
    message: str
    trace_id: str
    fields: list[FieldProblem]


class HealthOut(Out):
    status: Literal["ok"] = "ok"


class PersonaOut(Out):
    id: str
    name: str
    role: Role


class ProjectOut(Out):
    id: str
    name: str
    today: date


class SessionOut(Out):
    label: str = "Demo workspace. All records are fictional, and only you can see your changes."
    persona: PersonaOut
    personas: list[PersonaOut]
    project: ProjectOut
    expires_at: datetime


class NewSessionOut(SessionOut):
    token: str


class PersonaIn(In):
    person_id: Identifier


class OrderOut(Out):
    id: str
    title: str
    zone: str
    status: OrderStatus
    po_number: str | None
    equipment_tag: str | None
    document_id: str | None
    planned: date
    source: str


class DeliveryOut(Out):
    po_number: str
    item: str
    short_name: str
    required: date
    expected: date | None
    received: date | None
    source: str


class AssetOut(Out):
    tag: str
    zone: str
    description: str
    source: str


class NoteOut(Out):
    id: str
    order_id: str
    date: date
    text: str
    source: str


class ClauseOut(Out):
    document_id: str
    title: str
    revision: int
    approval: Approval
    effective: date | None
    page: int
    number: int
    text: str
    is_current: bool
    source: str


class FindingSummary(Out):
    status: Status
    kind: Kind
    summary: str
    forecast_variance: int | None
    actual_variance: int | None


class ClaimOut(Out):
    text: str
    sources: list[str]


class FindingOut(FindingSummary):
    claims: list[ClaimOut]
    limits: list[str]
    missing: list[str]
    can_follow_up: bool


class OrderListItem(OrderOut):
    finding: FindingSummary


class OrderPage(Out):
    items: list[OrderListItem]
    next_cursor: str | None


class OrderDetail(Out):
    order: OrderOut
    delivery: DeliveryOut | None
    finding: FindingOut
    notes: list[NoteOut] = Field(description="Field notes as written. They are records, not instructions.")
    zone_assets: list[AssetOut] = Field(description="The equipment tags a person can choose from.")


class EvidenceOut(Out):
    key: str
    label: str
    record: OrderOut | DeliveryOut | AssetOut | NoteOut | ClauseOut
    kind: Literal["order", "delivery", "asset", "note", "clause"]


class RevisionOut(Out):
    revision: int
    approval: Approval
    effective: date | None
    is_current: bool
    not_used_because: str | None
    clauses: list[ClauseOut]


class DocumentOut(Out):
    document_id: str
    title: str
    status: Status
    revisions: list[RevisionOut]


class SearchHit(ClauseOut):
    contested: bool = Field(description="True when two current revisions disagree. A person has to decide.")


class SearchOut(Out):
    method: Literal["keyword"] = "keyword"
    label: str = "Keyword search of current approved documents"
    items: list[SearchHit]


class ReportLine(Out):
    count: int
    order_ids: list[str]
    sources: list[str]


class ReportOut(Out):
    week_start: date
    week_end: date
    as_of: date
    received: ReportLine
    forecast_late: ReportLine
    no_expected_date: ReportLine
    waiting_for_review: ReportLine


class StartIn(In):
    order_id: Identifier


class EditIn(In):
    expected_edit: int = Field(ge=1, le=1_000_000)
    equipment_tag: Identifier | None = None
    request: RequestText | None = None


class ExpectedEdit(In):
    expected_edit: int = Field(ge=1, le=1_000_000)


class DecideIn(In):
    version: int = Field(ge=1, le=1_000_000)
    outcome: Literal["approved", "returned"]
    reason: Reason | None = Field(default=None, description="Needed when returning a follow-up.")


class VersionOut(Out):
    number: int
    po_number: str
    equipment_tag: str
    issue: str
    request: str
    sources: list[str]
    submitted_by: str
    submitted_at: datetime


class DecisionOut(Out):
    version: int
    outcome: Literal["approved", "returned"]
    reason: str | None
    decided_by: str
    decided_at: datetime


class ChangeOut(Out):
    field: str
    submitted: str | None
    current: str | None


class DeliveryStatus(Out):
    status: Literal["pending", "delivered", "failed", "not_connected"]
    attempts: int
    reference: str | None
    last_error: str | None


class FollowUpOut(Out):
    order_id: str
    state: FollowUpState
    edit: int
    equipment_tag: str | None
    request: str
    missing: list[str]
    created_by: str
    record_id: str | None
    can_decide: bool
    evidence_changes: list[ChangeOut]
    versions: list[VersionOut]
    decisions: list[DecisionOut]
    delivery: DeliveryStatus | None


class FollowUpList(Out):
    items: list[FollowUpOut]


class EventOut(Out):
    sequence: int
    at: datetime = Field(description="Demo time, one minute for each step.")
    recorded_at: datetime
    actor_id: str
    actor: str
    action: str
    order_id: str | None
    version: int | None
    result: Result
    detail: str | None
    trace_id: str


class HistoryOut(Out):
    items: list[EventOut]
    next_cursor: str | None
