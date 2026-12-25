"""Database tables. Records belong to a project; everything a visitor does belongs to a workspace."""

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

ROLES = ("viewer", "coordinator", "supervisor", "auditor")


def one_of(column: str, values: tuple[str, ...]) -> CheckConstraint:
    listed = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{column} IN ({listed})", name=f"{column}_allowed")


class Base(DeclarativeBase):
    type_annotation_map = {  # noqa: RUF012
        str: Text,
        datetime: DateTime(timezone=True),
        dict[str, Any]: JSONB,
        list[str]: JSONB,
    }


Base.metadata.naming_convention = {
    "pk": "pk_%(table_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
}


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    time_zone: Mapped[str]
    clock_start: Mapped[datetime]
    today: Mapped[date]


class PersonRow(Base):
    __tablename__ = "people"
    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    # Only these people are offered in the demo's persona switch.
    demo_persona: Mapped[bool]


class Membership(Base):
    __tablename__ = "memberships"
    person_id: Mapped[str] = mapped_column(ForeignKey("people.id"), primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    role: Mapped[str]
    __table_args__ = (one_of("role", ROLES),)


class DeliveryRow(Base):
    __tablename__ = "deliveries"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    po_number: Mapped[str] = mapped_column(primary_key=True)
    sheet_row: Mapped[int]
    item: Mapped[str]
    short_name: Mapped[str]
    required: Mapped[date]
    expected: Mapped[date | None]
    received: Mapped[date | None]


class AssetRow(Base):
    __tablename__ = "assets"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    tag: Mapped[str] = mapped_column(primary_key=True)
    sheet_row: Mapped[int]
    zone: Mapped[str]
    description: Mapped[str]


class OrderRow(Base):
    __tablename__ = "orders"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    sheet_row: Mapped[int]
    title: Mapped[str]
    zone: Mapped[str]
    status: Mapped[str]
    po_number: Mapped[str | None]
    equipment_tag: Mapped[str | None]
    document_id: Mapped[str | None]
    planned: Mapped[date]
    __table_args__ = (
        ForeignKeyConstraint(["project_id", "po_number"], ["deliveries.project_id", "deliveries.po_number"]),
        ForeignKeyConstraint(["project_id", "equipment_tag"], ["assets.project_id", "assets.tag"]),
        one_of("status", ("waiting_materials", "scheduled", "in_progress", "needs_review", "complete")),
        Index(None, "project_id", "sheet_row"),
    )


class NoteRow(Base):
    __tablename__ = "notes"
    project_id: Mapped[str] = mapped_column(primary_key=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    position: Mapped[int]
    order_id: Mapped[str]
    date: Mapped[date]
    text: Mapped[str]
    __table_args__ = (ForeignKeyConstraint(["project_id", "order_id"], ["orders.project_id", "orders.id"]),)


class RevisionRow(Base):
    __tablename__ = "document_revisions"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"), primary_key=True)
    document_id: Mapped[str] = mapped_column(primary_key=True)
    revision: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    approval: Mapped[str]
    effective: Mapped[date | None]
    pages: Mapped[int]
    search: Mapped[Any] = mapped_column(
        TSVECTOR, Computed("to_tsvector('english', document_id || ' ' || title)", persisted=True)
    )
    __table_args__ = (one_of("approval", ("approved", "draft", "withdrawn")),)


class ClauseRow(Base):
    __tablename__ = "clauses"
    project_id: Mapped[str] = mapped_column(primary_key=True)
    document_id: Mapped[str] = mapped_column(primary_key=True)
    revision: Mapped[int] = mapped_column(primary_key=True)
    page: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[int] = mapped_column(primary_key=True)
    text: Mapped[str]
    search: Mapped[Any] = mapped_column(TSVECTOR, Computed("to_tsvector('english', text)", persisted=True))
    __table_args__ = (
        ForeignKeyConstraint(
            ["project_id", "document_id", "revision"],
            [
                "document_revisions.project_id",
                "document_revisions.document_id",
                "document_revisions.revision",
            ],
        ),
        Index(None, "search", postgresql_using="gin"),
    )


class Workspace(Base):
    __tablename__ = "workspaces"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id"))
    visitor_hash: Mapped[str]
    event_count: Mapped[int] = mapped_column(server_default=text("0"), default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime]
    __table_args__ = (Index(None, "visitor_hash", "created_at"), Index(None, "expires_at"))


class SessionRow(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)
    person_id: Mapped[str] = mapped_column(ForeignKey("people.id"))
    expires_at: Mapped[datetime]


class FollowUp(Base):
    __tablename__ = "follow_ups"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    order_id: Mapped[str]
    state: Mapped[str]
    # Goes up on every change, so a stale browser tab cannot overwrite newer work.
    edit: Mapped[int] = mapped_column(default=1)
    equipment_tag: Mapped[str | None]
    request: Mapped[str]
    created_by: Mapped[str] = mapped_column(ForeignKey("people.id"))
    record_id: Mapped[str | None]
    __table_args__ = (
        UniqueConstraint("workspace_id", "order_id"),
        one_of("state", ("needs_input", "draft", "submitted", "returned", "approved")),
    )


class FollowUpVersion(Base):
    """Submitted content. A trigger refuses every later change."""

    __tablename__ = "follow_up_versions"
    follow_up_id: Mapped[UUID] = mapped_column(
        ForeignKey("follow_ups.id", ondelete="CASCADE"), primary_key=True
    )
    number: Mapped[int] = mapped_column(primary_key=True)
    po_number: Mapped[str]
    equipment_tag: Mapped[str]
    issue: Mapped[str]
    request: Mapped[str]
    sources: Mapped[list[str]]
    # The source values at submission, compared again before approval.
    evidence: Mapped[dict[str, Any]]
    submitted_by: Mapped[str] = mapped_column(ForeignKey("people.id"))
    submitted_at: Mapped[datetime] = mapped_column(server_default=func.now())


class DecisionRow(Base):
    """The primary key allows one decision for each version."""

    __tablename__ = "decisions"
    follow_up_id: Mapped[UUID] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column(primary_key=True)
    outcome: Mapped[str]
    reason: Mapped[str | None]
    decided_by: Mapped[str] = mapped_column(ForeignKey("people.id"))
    decided_at: Mapped[datetime] = mapped_column(server_default=func.now())
    __table_args__ = (
        ForeignKeyConstraint(
            ["follow_up_id", "version"],
            ["follow_up_versions.follow_up_id", "follow_up_versions.number"],
            ondelete="CASCADE",
        ),
        one_of("outcome", ("approved", "returned")),
    )


class Outbox(Base):
    __tablename__ = "outbox"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    follow_up_id: Mapped[UUID] = mapped_column(ForeignKey("follow_ups.id", ondelete="CASCADE"), unique=True)
    # The business service recognises a repeat by this key.
    delivery_key: Mapped[str] = mapped_column(unique=True)
    payload: Mapped[dict[str, Any]]
    trace_id: Mapped[str]
    status: Mapped[str] = mapped_column(default="pending")
    attempts: Mapped[int] = mapped_column(default=0)
    attempt_limit: Mapped[int] = mapped_column(default=3)
    leased_until: Mapped[datetime | None]
    reference: Mapped[str | None]
    last_error: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    __table_args__ = (
        one_of("status", ("pending", "delivered", "failed")),
        Index("ix_outbox_waiting", "created_at", postgresql_where=text("status = 'pending'")),
    )


class Event(Base):
    """Append-only history. Triggers refuse updates, and deletes while the workspace exists."""

    __tablename__ = "events"
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id", ondelete="CASCADE"))
    sequence: Mapped[int]
    actor_id: Mapped[str]
    actor_name: Mapped[str]
    action: Mapped[str]
    order_id: Mapped[str | None]
    version: Mapped[int | None]
    result: Mapped[str]
    detail: Mapped[str | None]
    trace_id: Mapped[str]
    recorded_at: Mapped[datetime] = mapped_column(server_default=func.now())
    __table_args__ = (
        UniqueConstraint("workspace_id", "sequence"),
        one_of("result", ("accepted", "refused", "failed")),
    )
