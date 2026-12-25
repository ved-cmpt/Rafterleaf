"""Who is calling, what they may do, and the history of both.

The browser only ever sends a token. The project and role are looked up here on every request.
"""

import hashlib
import hmac
import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.orm import Session, sessionmaker

from .config import Settings
from .errors import ApiError
from .models import Event, Membership, PersonRow, Project, SessionRow, Workspace
from .records import Records

Role = Literal["viewer", "coordinator", "supervisor", "auditor"]
Result = Literal["accepted", "refused", "failed"]
DEMO_PROJECT = "CY"
DEMO_START_PERSON = "cy-alex"
SYSTEM = ("system", "Delivery service")
WORKSPACE_LOCK = 771043

bearer = HTTPBearer(auto_error=False, description="The demo session token")


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@dataclass(frozen=True)
class Caller:
    person_id: str
    name: str
    role: Role
    workspace_id: UUID
    project_id: str
    project_name: str
    today: date
    clock_start: datetime
    expires_at: datetime


def add_event(
    db: Session,
    workspace_id: UUID,
    actor: tuple[str, str],
    trace_id: str,
    action: str,
    result: Result = "accepted",
    *,
    limit: int | None = None,
    order_id: str | None = None,
    version: int | None = None,
    detail: str | None = None,
) -> None:
    """Counting on the workspace row keeps the sequence free of gaps and duplicates."""
    sequence = db.scalar(
        update(Workspace)
        .where(Workspace.id == workspace_id)
        .values(event_count=Workspace.event_count + 1)
        .returning(Workspace.event_count)
    )
    if sequence is None:
        return  # The workspace expired and was removed in the meantime.
    if limit is not None and sequence > limit:
        raise ApiError(429, "workspace_full", "This demo workspace is full. Start a new one.")
    db.add(
        Event(
            workspace_id=workspace_id,
            sequence=sequence,
            actor_id=actor[0],
            actor_name=actor[1],
            action=action,
            order_id=order_id,
            version=version,
            result=result,
            detail=detail,
            trace_id=trace_id,
        )
    )
    db.flush()


@dataclass
class Unit:
    """One transaction for one known caller."""

    db: Session
    caller: Caller
    trace_id: str
    settings: Settings
    records: Records

    def require(self, *roles: Role) -> None:
        if self.caller.role not in roles:
            raise ApiError(403, "not_allowed", f"This needs the role: {' or '.join(roles)}.")

    def record(
        self,
        action: str,
        result: Result = "accepted",
        *,
        order_id: str | None = None,
        version: int | None = None,
        detail: str | None = None,
    ) -> None:
        add_event(
            self.db,
            self.caller.workspace_id,
            (self.caller.person_id, self.caller.name),
            self.trace_id,
            action,
            result,
            limit=self.settings.events_per_workspace,
            order_id=order_id,
            version=version,
            detail=detail,
        )


def identify(db: Session, token: str) -> Caller:
    row = db.execute(
        select(SessionRow, PersonRow, Membership, Project)
        .join(Workspace, Workspace.id == SessionRow.workspace_id)
        .join(PersonRow, PersonRow.id == SessionRow.person_id)
        .join(Project, Project.id == Workspace.project_id)
        .join(
            Membership,
            (Membership.person_id == SessionRow.person_id) & (Membership.project_id == Workspace.project_id),
        )
        .where(
            SessionRow.token_hash == hash_token(token),
            SessionRow.expires_at > func.now(),
            Workspace.expires_at > func.now(),
        )
    ).one_or_none()
    if row is None:
        raise ApiError(401, "session_expired", "This demo session has ended. Start a new one.")
    session, person, membership, project = row
    return Caller(
        person.id,
        person.name,
        membership.role,  # type: ignore[arg-type]
        session.workspace_id,
        project.id,
        project.name,
        project.today,
        project.clock_start,
        session.expires_at,
    )


class Gate:
    """Opens a transaction after checking the token. Refusals are rolled back, then recorded."""

    def __init__(
        self, request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
    ) -> None:
        self.sessions: sessionmaker[Session] = request.app.state.sessions
        self.settings: Settings = request.app.state.settings
        self.trace_id: str = request.state.trace_id
        self.token = credentials.credentials if credentials else None

    @contextmanager
    def open(self, action: str) -> Iterator[Unit]:
        if not self.token:
            raise ApiError(401, "sign_in_needed", "Start a demo session first.")
        with self.sessions() as db:
            caller = identify(db, self.token)
            unit = Unit(
                db, caller, self.trace_id, self.settings, Records(db, caller.project_id, caller.today)
            )
            try:
                yield unit
                db.commit()
            except ApiError as error:
                db.rollback()
                # The message is fixed wording, so nothing hidden or typed by a visitor is stored.
                unit.record(action, "refused", order_id=error.order_id, detail=error.message)
                db.commit()
                raise


GateDep = Annotated[Gate, Depends()]


def visitor_hash(address: str, settings: Settings) -> str:
    return hmac.new(settings.visitor_key, address.encode(), hashlib.sha256).hexdigest()


def start_workspace(db: Session, address: str, trace_id: str, settings: Settings) -> str:
    """Creates a private demo workspace and returns its token. Only a hash of the token is stored."""
    db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": WORKSPACE_LOCK})
    hour_ago = func.now() - timedelta(hours=1)
    # Kept for an hour at least, so ending a session early does not reset the visitor's limit.
    db.execute(delete(Workspace).where(Workspace.expires_at <= func.now(), Workspace.created_at < hour_ago))
    visitor = visitor_hash(address, settings)
    recent = db.scalar(
        select(func.count()).where(Workspace.visitor_hash == visitor, Workspace.created_at >= hour_ago)
    )
    if (recent or 0) >= settings.workspaces_per_visitor_hour:
        raise ApiError(
            429, "too_many_workspaces", "Too many demo workspaces. Try again later.", retry_after=600
        )
    live = db.scalar(select(func.count()).where(Workspace.expires_at > func.now()))
    if (live or 0) >= settings.live_workspaces:
        raise ApiError(503, "demo_busy", "The demo is full right now. Try again later.", retry_after=600)
    person = db.get(PersonRow, DEMO_START_PERSON)
    if person is None:
        raise ApiError(503, "not_ready", "The sample records are not loaded yet.", retry_after=30)

    expires_at = datetime.now(UTC) + settings.workspace_life
    workspace = Workspace(project_id=DEMO_PROJECT, visitor_hash=visitor, expires_at=expires_at)
    db.add(workspace)
    db.flush()
    token = secrets.token_urlsafe(32)
    db.add(
        SessionRow(
            token_hash=hash_token(token),
            workspace_id=workspace.id,
            person_id=person.id,
            expires_at=expires_at,
        )
    )
    add_event(
        db, workspace.id, (person.id, person.name), trace_id, "start_demo", detail="Demo workspace created"
    )
    return token


def personas(db: Session, project_id: str) -> list[tuple[PersonRow, Membership]]:
    rows = db.execute(
        select(PersonRow, Membership)
        .join(Membership, Membership.person_id == PersonRow.id)
        .where(Membership.project_id == project_id, PersonRow.demo_persona)
        .order_by(PersonRow.id)
    )
    return [(person, membership) for person, membership in rows]


def switch_persona(unit: Unit, token: str, person_id: str) -> None:
    chosen = next((p for p, _ in personas(unit.db, unit.caller.project_id) if p.id == person_id), None)
    if chosen is None:
        raise not_a_persona()
    unit.db.execute(
        update(SessionRow).where(SessionRow.token_hash == hash_token(token)).values(person_id=chosen.id)
    )
    unit.record("switch_persona", detail=f"Now acting as {chosen.name}")


def not_a_persona() -> ApiError:
    return ApiError(404, "not_found", "That person is not part of this demo.")


def end_workspace(unit: Unit) -> None:
    unit.db.execute(
        update(Workspace).where(Workspace.id == unit.caller.workspace_id).values(expires_at=func.now())
    )
