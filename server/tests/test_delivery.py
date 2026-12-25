import time
from dataclasses import replace
from typing import Any

from fastapi.testclient import TestClient

from rafterleaf_api.app import create_app
from rafterleaf_api.config import Settings

from .conftest import Business, Visitor, new_visitor, ok, refused

PATH = "/follow-ups/WO-1042"


def delivered(visitor: Visitor) -> dict[str, Any]:
    for _ in range(300):
        status: dict[str, Any] = ok(visitor.get(PATH))["delivery"]
        if status["status"] != "pending":
            return status
        time.sleep(0.02)
    raise AssertionError("still pending")


def test_a_lost_reply_does_not_make_a_second_follow_up(connected: TestClient, business: Business) -> None:
    visitor = new_visitor(connected)
    visitor.submitted()
    business.lose = 1
    ok(visitor.decide())
    status = delivered(visitor)
    assert (status["status"], status["attempts"], status["reference"]) == ("delivered", 2, "BS-00001")
    # It was sent once. The second try looked it up instead of sending again.
    assert (business.count(), business.calls) == (1, 1)
    steps = [(e["result"], e["detail"]) for e in visitor.events() if e["action"] == "deliver_follow_up"]
    assert steps == [
        ("failed", "Try 1: refused with 500"),
        ("accepted", "Try 2: found the saved follow-up, nothing was sent again"),
    ]


def test_a_timeout_after_saving_is_also_found(connected: TestClient, business: Business) -> None:
    visitor = new_visitor(connected)
    visitor.submitted()
    business.delay = 1.5  # longer than the API waits
    ok(visitor.decide())
    status = delivered(visitor)
    assert (status["status"], status["attempts"]) == ("delivered", 2)
    assert (business.count(), business.calls) == (1, 1)


def test_three_tries_then_a_person_can_retry(
    visitor: Visitor, settings: Settings, business: Business
) -> None:
    # Nothing listens on this port, so every try fails.
    down = Visitor(
        TestClient(create_app(replace(settings, business_url="http://127.0.0.1:9", business_timeout=0.2))),
        visitor.token,
    )
    down.submitted()
    refused(down.post(f"{PATH}/delivery/retry"), 409, "nothing_to_retry")
    ok(down.decide())
    status = delivered(down)
    assert (status["status"], status["attempts"]) == ("failed", 3)

    up = Visitor(TestClient(create_app(replace(settings, business_url=business.url))), visitor.token)
    refused(up.act_as("cy-alex").post(f"{PATH}/delivery/retry"), 403, "not_allowed")
    up.act_as("cy-jo")
    ok(up.post(f"{PATH}/delivery/retry"))
    status = delivered(up)
    assert (status["status"], status["attempts"], business.count()) == ("delivered", 4, 1)
    refused(up.post(f"{PATH}/delivery/retry"), 409, "nothing_to_retry")


def test_start_up_finishes_a_waiting_delivery(
    visitor: Visitor, settings: Settings, business: Business
) -> None:
    visitor.submitted()
    ok(visitor.decide())
    with TestClient(create_app(replace(settings, business_url=business.url))) as restarted:
        status = delivered(Visitor(restarted, visitor.token))
    assert status["status"] == "delivered"
