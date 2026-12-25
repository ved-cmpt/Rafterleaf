from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from threading import Barrier
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from rafterleaf_api.access import hash_token
from rafterleaf_api.models import SessionRow

from .conftest import Business, Visitor, new_visitor, ok, refused

PATH = "/follow-ups/WO-1042"


def workspace(db: Session, visitor: Visitor) -> UUID:
    return db.get_one(SessionRow, hash_token(visitor.token)).workspace_id


def count(db: Session, table: str, visitor: Visitor) -> int:
    query = (
        f"SELECT count(*) FROM {table} t JOIN follow_ups f ON f.id = t.follow_up_id"
        " WHERE f.workspace_id = :id"
    )
    found = db.scalar(text(query), {"id": workspace(db, visitor)})
    db.rollback()
    return int(found or 0)


@contextmanager
def altered(db: Session, change: str, undo: str) -> Iterator[None]:
    db.execute(text(change))
    db.commit()
    try:
        yield
    finally:
        db.execute(text(undo))
        db.commit()


late_delivery = (
    "UPDATE deliveries SET expected = '2027-05-24' WHERE po_number = 'PO-318'",
    "UPDATE deliveries SET expected = '2027-05-21' WHERE po_number = 'PO-318'",
)


def test_the_whole_story(visitor: Visitor) -> None:
    draft = ok(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 201)
    assert (draft["state"], draft["missing"]) == ("needs_input", ["equipmentTag"])
    problem = refused(visitor.post(f"{PATH}/submit", {"expectedEdit": 1}), 422, "missing_fields")
    assert [f["field"] for f in problem["fields"]] == ["equipmentTag"]
    sent = ok(visitor.call("PATCH", PATH, json={"expectedEdit": 1, "equipmentTag": "P-204"}))
    sent = ok(visitor.post(f"{PATH}/submit", {"expectedEdit": sent["edit"]}))
    assert sent["versions"][0]["sources"] == [
        "WO-1042@v1:Orders:5",
        "PO-318@v1:Deliveries:8",
        "RC-07@3:p2:c4",
        "P-204@v1:Assets:5",
    ]
    visitor.act_as("cy-jo")
    assert [f["canDecide"] for f in ok(visitor.get("/review-queue"))["items"]] == [True]
    refused(visitor.decide(outcome="returned", reason="  "), 422, "missing_fields")
    back = ok(visitor.decide(outcome="returned", reason="Ask for the receipt too."))
    assert (back["state"], back["delivery"]) == ("returned", None)

    visitor.act_as("cy-alex")
    refused(visitor.call("PATCH", PATH, json={"expectedEdit": back["edit"], "request": "x"}), 409, "locked")
    again = ok(visitor.post(f"{PATH}/revise", {"expectedEdit": back["edit"]}))
    again = ok(
        visitor.call("PATCH", PATH, json={"expectedEdit": again["edit"], "request": "Send the receipt."})
    )
    again = ok(visitor.post(f"{PATH}/submit", {"expectedEdit": again["edit"]}))
    assert [v["number"] for v in again["versions"]] == [1, 2]
    assert again["versions"][0] == sent["versions"][0]

    visitor.act_as("cy-jo")
    refused(visitor.decide(version=1), 409, "stale_version")
    done = ok(visitor.decide(version=2))
    assert (done["state"], done["recordId"]) == ("approved", "FU-1042")
    # No business service is connected here, and the answer says so.
    assert done["delivery"]["status"] == "not_connected"
    assert ok(visitor.get("/review-queue"))["items"] == []
    actions = [(e["actor"], e["action"], e["version"]) for e in visitor.events() if e["result"] == "accepted"]
    assert [a for a in actions if a[1] != "switch_persona"] == [
        ("Alex", "start_demo", None),
        ("Alex", "start_follow_up", None),
        ("Alex", "confirm_tag", None),
        ("Alex", "submit_follow_up", 1),
        ("Jo", "return_follow_up", 1),
        ("Alex", "revise_follow_up", 2),
        ("Alex", "edit_request", None),
        ("Alex", "submit_follow_up", 2),
        ("Jo", "approve_follow_up", 2),
    ]


@pytest.mark.parametrize("tag", ["C-110", "V-307", "L-101", "P-999"])
def test_a_tag_from_elsewhere_is_refused(visitor: Visitor, tag: str) -> None:
    ok(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 201)
    refused(
        visitor.call("PATCH", PATH, json={"expectedEdit": 1, "equipmentTag": tag}), 422, "tag_not_in_zone"
    )
    assert ok(visitor.get(PATH))["equipmentTag"] is None


def test_starting_twice_or_without_need(visitor: Visitor) -> None:
    ok(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 201)
    refused(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 409, "already_started")
    refused(visitor.post("/follow-ups", {"orderId": "WO-1043"}), 409, "not_needed")
    refused(visitor.post("/follow-ups", {"orderId": "WO-9999"}), 404, "not_found")


def test_a_stale_edit_does_not_overwrite_newer_work(visitor: Visitor) -> None:
    ok(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 201)
    ok(visitor.call("PATCH", PATH, json={"expectedEdit": 1, "equipmentTag": "P-204"}))
    stale = {"expectedEdit": 1, "equipmentTag": "P-205"}
    refused(visitor.call("PATCH", PATH, json=stale), 409, "stale_version")
    refused(visitor.post(f"{PATH}/submit", {"expectedEdit": 1}), 409, "stale_version")
    assert ok(visitor.get(PATH))["equipmentTag"] == "P-204"


def test_a_submitted_version_is_locked(visitor: Visitor, db: Session) -> None:
    sent = visitor.submitted()
    visitor.act_as("cy-alex")
    body = {"expectedEdit": sent["edit"], "request": "Something else"}
    refused(visitor.call("PATCH", PATH, json=body), 409, "locked")
    refused(visitor.post(f"{PATH}/submit", {"expectedEdit": sent["edit"]}), 409, "locked")
    with pytest.raises(DBAPIError, match="cannot be changed"):
        db.execute(text("UPDATE follow_up_versions SET request = 'x'"))
    db.rollback()


def test_a_changed_record_blocks_approval_until_a_new_version(visitor: Visitor, db: Session) -> None:
    visitor.submitted()
    with altered(db, *late_delivery):
        change = {"field": "delivery.expected", "submitted": "2027-05-21", "current": "2027-05-24"}
        assert ok(visitor.get(PATH))["evidenceChanges"] == [change]
        refused(visitor.decide(), 409, "evidence_changed")
        assert (count(db, "decisions", visitor), count(db, "outbox", visitor)) == (0, 0)
        back = ok(visitor.decide(outcome="returned", reason="The date changed."))
        visitor.act_as("cy-alex")
        again = ok(visitor.post(f"{PATH}/revise", {"expectedEdit": back["edit"]}))
        again = ok(visitor.post(f"{PATH}/submit", {"expectedEdit": again["edit"]}))
        assert again["versions"][1]["issue"] == "Delivery expected seven days late"
        assert ok(visitor.act_as("cy-jo").decide(version=2))["state"] == "approved"


def test_a_new_procedure_revision_also_blocks_approval(visitor: Visitor, db: Session) -> None:
    visitor.submitted()
    withdraw = "UPDATE document_revisions SET approval = '{}' WHERE document_id = 'RC-07' AND revision = 3"
    with altered(db, withdraw.format("withdrawn"), withdraw.format("approved")):
        refused(visitor.decide(), 409, "evidence_changed")


def test_nobody_decides_on_their_own_follow_up(visitor: Visitor, db: Session) -> None:
    """Alex is promoted after submitting, so only the ownership rule stands in the way."""
    visitor.submitted()
    promote = "UPDATE memberships SET role = '{}' WHERE person_id = 'cy-alex'"
    with altered(db, promote.format("supervisor"), promote.format("coordinator")):
        visitor.act_as("cy-alex")
        assert ok(visitor.get(PATH))["canDecide"] is False
        refused(visitor.decide(), 403, "own_follow_up")
        refused(visitor.decide(outcome="returned", reason="No"), 403, "own_follow_up")
        last = visitor.events()[-1]
    assert (last["action"], last["result"], last["orderId"]) == ("decide_follow_up", "refused", "WO-1042")
    assert count(db, "decisions", visitor) == 0


def test_two_decisions_at_once_leave_one(
    connected: TestClient, business: Business, db: Session, sign_in: Callable[..., Visitor]
) -> None:
    for _ in range(5):
        visitor = new_visitor(connected)
        visitor.submitted()
        barrier = Barrier(6)

        def decide(n: int, visitor: Visitor = visitor, barrier: Barrier = barrier) -> int:
            barrier.wait()
            outcome: dict[str, Any] = {"outcome": "returned", "reason": "No"} if n % 2 else {}
            return visitor.decide(**outcome).status_code

        with ThreadPoolExecutor(6) as pool:
            assert sorted(pool.map(decide, range(6))) == [200, 409, 409, 409, 409, 409]
        approved = ok(visitor.get(PATH))["state"] == "approved"
        assert (count(db, "decisions", visitor), count(db, "outbox", visitor)) == (1, int(approved))


def test_decision_and_outbox_are_saved_together_or_not_at_all(visitor: Visitor, db: Session) -> None:
    visitor.submitted()
    with altered(
        db,
        "ALTER TABLE outbox ADD CONSTRAINT broken CHECK (attempts > 5) NOT VALID",
        "ALTER TABLE outbox DROP CONSTRAINT broken",
    ):
        refused(visitor.decide(), 500, "internal_error")
    assert (count(db, "decisions", visitor), count(db, "outbox", visitor)) == (0, 0)
    assert ok(visitor.get(PATH))["state"] == "submitted"
    ok(visitor.decide())
    assert (count(db, "decisions", visitor), count(db, "outbox", visitor)) == (1, 1)


@pytest.mark.parametrize("table", ["events", "decisions", "follow_up_versions"])
def test_history_cannot_be_changed_or_deleted(visitor: Visitor, db: Session, table: str) -> None:
    visitor.submitted()
    ok(visitor.decide())
    column = {"events": "detail", "decisions": "reason", "follow_up_versions": "issue"}[table]
    for statement in (
        f"UPDATE {table} SET {column} = 'x'",
        f"DELETE FROM {table}",
        f"TRUNCATE {table} CASCADE",
    ):
        with pytest.raises(DBAPIError, match="cannot be"):
            db.execute(text(statement))
        db.rollback()


def test_history_pages_and_shows_a_coordinator_only_their_own(visitor: Visitor) -> None:
    visitor.submitted()
    ok(visitor.decide())
    refused(visitor.get("/orders/none"), 404, "not_found")
    everything = visitor.act_as("cy-sam").events()
    assert [e["sequence"] for e in everything] == list(range(1, len(everything) + 1))
    first = ok(visitor.get("/history", limit=2))
    second = ok(visitor.get("/history", limit=2, cursor=first["nextCursor"]))
    assert [e["sequence"] for e in first["items"] + second["items"]] == [1, 2, 3, 4]
    own = visitor.act_as("cy-alex").events()
    assert {e["actor"] for e in own if e["orderId"] is None} == {"Alex"}
    assert "approve_follow_up" in [e["action"] for e in own]
    assert "open_order" not in [e["action"] for e in own]
