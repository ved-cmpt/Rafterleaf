"""Hands approved follow-ups to the business service, exactly once.

Nothing polls. Delivery runs right after an approval, once at start-up for anything left over,
and when a supervisor asks for another try.
"""

import logging
import time
from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from .access import SYSTEM, Result, Unit, add_event
from .config import Settings
from .errors import ApiError
from .models import FollowUp, Outbox

log = logging.getLogger("rafterleaf")
LEASE = timedelta(seconds=30)


@dataclass(frozen=True)
class Try:
    id: UUID
    key: str
    payload: dict[str, Any]
    number: int
    limit: int


class Failed(Exception):
    """`final` means that trying again cannot help."""

    def __init__(self, message: str, *, final: bool = False) -> None:
        super().__init__(message)
        self.final = final


class Courier:
    def __init__(self, sessions: sessionmaker[Session], settings: Settings) -> None:
        self.sessions = sessions
        self.settings = settings

    @property
    def connected(self) -> bool:
        return bool(self.settings.business_url)

    def deliver(self, outbox_id: UUID) -> None:
        """Tries until delivered or out of tries. Holds no database connection while waiting."""
        if not self.connected:
            return
        while (attempt := self._claim(outbox_id)) is not None:
            try:
                reference, found = self._send(attempt)
            except Failed as problem:
                over = problem.final or attempt.number >= attempt.limit
                self._finish(
                    attempt, "failed" if over else "pending", "failed", f"Try {attempt.number}: {problem}"
                )
                if over:
                    return
                delays = self.settings.retry_delays
                time.sleep(delays[min(attempt.number, len(delays)) - 1] if delays else 0)
            else:
                how = "found the saved follow-up, nothing was sent again" if found else "delivered"
                self._finish(
                    attempt, "delivered", "accepted", f"Try {attempt.number}: {how}", reference=reference
                )
                return

    def _claim(self, outbox_id: UUID) -> Try | None:
        """Counts the try before it starts, so a crash can never lead to more tries than allowed."""
        with self.sessions.begin() as db:
            row = db.scalar(
                update(Outbox)
                .where(
                    Outbox.id == outbox_id,
                    Outbox.status == "pending",
                    Outbox.attempts < Outbox.attempt_limit,
                    or_(Outbox.leased_until.is_(None), Outbox.leased_until < func.now()),
                )
                .values(attempts=Outbox.attempts + 1, leased_until=func.now() + LEASE)
                .returning(Outbox)
            )
            return (
                Try(row.id, row.delivery_key, row.payload, row.attempts, row.attempt_limit) if row else None
            )

    def _send(self, attempt: Try) -> tuple[str, bool]:
        """Returns the service's reference, and whether it was already there."""
        try:
            with httpx.Client(
                base_url=self.settings.business_url, timeout=self.settings.business_timeout
            ) as http:
                if attempt.number > 1:
                    # An earlier try may have been saved even though its reply was lost.
                    known = http.get(f"/follow-ups/{attempt.key}")
                    if known.status_code == 200:
                        return str(known.json()["reference"]), True
                    if known.status_code != 404:
                        raise Failed("the lookup did not work, so nothing was sent")
                reply = http.put(f"/follow-ups/{attempt.key}", json=attempt.payload)
                if reply.status_code in (200, 201):
                    return str(reply.json()["reference"]), reply.status_code == 200
        except (httpx.HTTPError, ValueError, KeyError) as error:
            raise Failed("no usable reply") from error
        raise Failed(f"refused with {reply.status_code}", final=400 <= reply.status_code < 500)

    def _finish(
        self, attempt: Try, status: str, result: Result, detail: str, reference: str | None = None
    ) -> None:
        with self.sessions.begin() as db:
            row = db.scalar(
                update(Outbox)
                .where(Outbox.id == attempt.id, Outbox.attempts == attempt.number)
                .values(
                    status=status,
                    leased_until=None,
                    reference=reference,
                    last_error=None if result == "accepted" else detail,
                )
                .returning(Outbox)
            )
            if row is None:
                return  # The workspace expired while this was running.
            follow_up = db.get_one(FollowUp, row.follow_up_id)
            add_event(
                db,
                follow_up.workspace_id,
                SYSTEM,
                row.trace_id,
                "deliver_follow_up",
                result,
                order_id=follow_up.order_id,
                detail=detail,
            )

    def resume(self) -> None:
        """Finish what an earlier process left behind. Runs once, at start-up."""
        if not self.connected:
            return
        try:
            with self.sessions.begin() as db:
                db.execute(
                    update(Outbox)
                    .where(
                        Outbox.status == "pending",
                        Outbox.attempts >= Outbox.attempt_limit,
                        Outbox.leased_until < func.now(),
                    )
                    .values(status="failed", last_error="The last try was interrupted.")
                )
                waiting = list(
                    db.scalars(
                        select(Outbox.id)
                        .where(Outbox.status == "pending")
                        .order_by(Outbox.created_at)
                        .limit(20)
                    )
                )
            for outbox_id in waiting:
                self.deliver(outbox_id)
        except Exception:
            log.exception("could not resume deliveries")


def allow_retry(unit: Unit, follow_up: FollowUp) -> Outbox:
    """Lets a supervisor add one more try after the automatic ones ran out."""
    unit.require("supervisor")
    outbox = unit.db.scalar(select(Outbox).where(Outbox.follow_up_id == follow_up.id).with_for_update())
    now = unit.db.scalar(select(func.now()))
    stuck = (
        outbox is not None
        and outbox.status == "pending"
        and now is not None
        and (outbox.leased_until is None or outbox.leased_until < now)
    )
    if outbox is None or not (outbox.status == "failed" or stuck):
        raise ApiError(
            409, "nothing_to_retry", "There is no failed delivery to retry.", order_id=follow_up.order_id
        )
    if not unit.settings.business_url:
        raise ApiError(503, "not_connected", "No business service is connected.", order_id=follow_up.order_id)
    outbox.status = "pending"
    outbox.leased_until = None
    outbox.attempt_limit = outbox.attempts + 1
    unit.record("retry_delivery", order_id=follow_up.order_id)
    return outbox
