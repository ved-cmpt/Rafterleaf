from collections.abc import Callable
from dataclasses import replace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from rafterleaf_api.access import hash_token
from rafterleaf_api.app import create_app
from rafterleaf_api.config import Settings
from rafterleaf_api.middleware import Buckets
from rafterleaf_api.models import SessionRow

from .conftest import BASE, SITE, Visitor, new_visitor, ok, refused

HIDDEN = "PY-ONLY"
READS = [
    "/session", "/projects", "/orders", "/orders?q=dock", "/orders/WO-1042", "/orders/WO-2001",
    "/evidence/WO-2001@v1:Orders:2", "/evidence/PO-401@v1:Deliveries:2", "/evidence/PY-01@1:p1:c1",
    "/documents/search?q=dock", "/documents/search?q=pine yard receiving", "/documents/PY-01",
    "/reports/weekly", "/follow-ups", "/follow-ups/WO-2001", "/review-queue", "/history?limit=100",
]  # fmt: skip


def test_another_projects_data_never_appears(visitor: Visitor, sign_in: Callable[..., Visitor]) -> None:
    for person in ("cy-alex", "cy-jo", "cy-sam"):
        visitor.act_as(person)
        for path in READS:
            assert HIDDEN not in visitor.get(path).text, path
    visitor.act_as("cy-alex")
    for method, path, body in [
        ("POST", "/follow-ups", {"orderId": "WO-2001"}),
        ("PATCH", "/follow-ups/WO-2001", {"expectedEdit": 1, "equipmentTag": "L-101"}),
        ("POST", "/follow-ups/WO-2001/submit", {"expectedEdit": 1}),
        ("POST", "/follow-ups/WO-2001/revise", {"expectedEdit": 1}),
    ]:
        response = visitor.call(method, path, json=body)
        refused(response, 404, "not_found")
        assert HIDDEN not in response.text
    # The marker is really there for someone who may see it, so the checks above mean something.
    assert HIDDEN in sign_in("py-rae", "PY").get("/orders/WO-2001").text


@pytest.mark.parametrize("path", [p for p in READS if "/WO-2001" in p or "/P" in p or "/PY" in p])
def test_hidden_and_missing_records_look_the_same(visitor: Visitor, path: str) -> None:
    hidden = visitor.get(path)
    missing = visitor.get(
        path.replace("WO-2001", "WO-9999").replace("PO-401", "PO-999").replace("PY-01", "ZZ-01")
    )
    assert hidden.status_code == missing.status_code == 404
    drop = {"traceId"}
    assert {k: v for k, v in hidden.json().items() if k not in drop} == {
        k: v for k, v in missing.json().items() if k not in drop
    }


def test_the_other_project_cannot_see_ours(sign_in: Callable[..., Visitor]) -> None:
    rae = sign_in("py-rae", "PY")
    assert [o["id"] for o in ok(rae.get("/orders"))["items"]] == ["WO-2001", "WO-2002"]
    refused(rae.get("/orders/WO-1042"), 404, "not_found")
    # Someone without a membership in the workspace's project gets nothing.
    refused(sign_in("py-rae", "CY").get("/orders"), 401, "session_expired")


def test_refusals_are_recorded_without_the_hidden_record(visitor: Visitor) -> None:
    refused_at = visitor.get("/orders/WO-2001")
    event = visitor.events()[-1]
    assert (event["action"], event["result"], event["orderId"]) == ("open_order", "refused", None)
    assert event["traceId"] == refused_at.json()["traceId"]
    assert "WO-2001" not in str(visitor.events())


def test_viewer_reads_but_changes_nothing(sign_in: Callable[..., Visitor]) -> None:
    kit = sign_in("cy-kit")
    for path in ("/orders", "/orders/WO-1042", "/reports/weekly", "/evidence/FN-41@v1", "/documents/RC-07"):
        ok(kit.get(path)) if path != "/projects" else None
    for path in ("/history", "/review-queue", "/follow-ups"):
        refused(kit.get(path), 403, "not_allowed")
    refused(kit.post("/follow-ups", {"orderId": "WO-1042"}), 403, "not_allowed")
    refused(kit.decide(), 403, "not_allowed")


@pytest.mark.parametrize("person", ["cy-jo", "cy-sam"])
def test_only_the_coordinator_prepares(visitor: Visitor, person: str) -> None:
    visitor.act_as(person)
    refused(visitor.post("/follow-ups", {"orderId": "WO-1042"}), 403, "not_allowed")


@pytest.mark.parametrize("person", ["cy-alex", "cy-sam"])
def test_only_the_supervisor_decides(visitor: Visitor, person: str) -> None:
    visitor.submitted()
    refused(visitor.act_as(person).decide(), 403, "not_allowed")
    assert ok(visitor.get("/follow-ups/WO-1042"))["state"] == "submitted"


def test_claims_from_the_browser_are_ignored(visitor: Visitor) -> None:
    visitor.submitted()
    visitor.act_as("cy-alex")
    lies = {"X-Role": "supervisor", "X-Project": "PY", "X-Person-Id": "cy-jo"}
    body = {"version": 1, "outcome": "approved"}
    path = "/follow-ups/WO-1042/decision?role=supervisor&project=PY"
    refused(visitor.call("POST", path, json=body, headers=lies), 403, "not_allowed")
    refused(visitor.decide(role="supervisor"), 422, "invalid_request")


def test_the_role_is_looked_up_on_every_request(visitor: Visitor, db: Session) -> None:
    ok(visitor.get("/history"))
    db.execute(text("UPDATE memberships SET role = 'viewer' WHERE person_id = 'cy-alex'"))
    db.commit()
    try:
        refused(visitor.get("/history"), 403, "not_allowed")
    finally:
        db.execute(text("UPDATE memberships SET role = 'coordinator' WHERE person_id = 'cy-alex'"))
        db.commit()


def test_visitors_never_see_each_others_changes(client: TestClient) -> None:
    one, two = new_visitor(client), new_visitor(client)
    one.submitted()
    assert ok(two.get("/follow-ups"))["items"] == []
    refused(two.get("/follow-ups/WO-1042"), 404, "not_found")
    assert [e["action"] for e in two.events()] == ["start_demo", "open_follow_up"]
    ok(two.post("/follow-ups", {"orderId": "WO-1042"}), 201)


@pytest.mark.parametrize("person", ["py-rae", "cy-kit", "nobody"])
def test_only_demo_people_are_offered(visitor: Visitor, person: str) -> None:
    assert [p["name"] for p in ok(visitor.get("/session"))["personas"]] == ["Alex", "Jo", "Sam"]
    refused(visitor.call("PUT", "/session/persona", json={"personId": person}), 404, "not_found")


def test_a_token_is_needed_and_stored_only_as_a_hash(
    visitor: Visitor, client: TestClient, db: Session
) -> None:
    refused(client.get(f"{BASE}/orders"), 401, "sign_in_needed")
    refused(Visitor(client, "made-up").get("/orders"), 401, "session_expired")
    stored = db.scalars(text("SELECT token_hash FROM sessions")).all()
    assert hash_token(visitor.token) in stored
    assert visitor.token not in stored


def test_an_expired_or_ended_session_stops_working(visitor: Visitor, client: TestClient, db: Session) -> None:
    other = new_visitor(client)
    assert visitor.call("DELETE", "/session").status_code == 204
    refused(visitor.get("/orders"), 401, "session_expired")
    row = db.get_one(SessionRow, hash_token(other.token))
    db.execute(text("UPDATE workspaces SET expires_at = now() WHERE id = :id"), {"id": row.workspace_id})
    db.commit()
    refused(other.get("/orders"), 401, "session_expired")


def test_expired_workspaces_are_deleted_with_their_history(client: TestClient, db: Session) -> None:
    old = new_visitor(client)
    old.submitted()
    ok(old.decide())
    workspace = db.get_one(SessionRow, hash_token(old.token)).workspace_id
    db.execute(
        text(
            "UPDATE workspaces SET created_at = now() - interval '3 hours',"
            " expires_at = now() - interval '1 hour' WHERE id = :id"
        ),
        {"id": workspace},
    )
    db.commit()
    new_visitor(client)
    for table, column in (("workspaces", "id"), ("events", "workspace_id"), ("follow_ups", "workspace_id")):
        assert db.scalar(text(f"SELECT count(*) FROM {table} WHERE {column} = :id"), {"id": workspace}) == 0


def limited(settings: Settings, **changes: Any) -> TestClient:
    return TestClient(create_app(replace(settings, client_ip_header="X-Edge-Ip", **changes)))


def test_workspace_limits(settings: Settings) -> None:
    client = limited(settings, workspaces_per_visitor_hour=2)
    me, other = {"X-Edge-Ip": "203.0.113.1"}, {"X-Edge-Ip": "203.0.113.2"}
    for _ in range(2):
        token = ok(client.post(f"{BASE}/demo/sessions", headers=me), 201)["token"]
        Visitor(client, token).call("DELETE", "/session")
    # Ending a session does not reset the count, and a forwarded header does not change who is asking.
    again = client.post(f"{BASE}/demo/sessions", headers={**me, "X-Forwarded-For": "203.0.113.9"})
    refused(again, 429, "too_many_workspaces")
    assert again.headers["retry-after"]
    ok(client.post(f"{BASE}/demo/sessions", headers=other), 201)
    refused(limited(settings, live_workspaces=0).post(f"{BASE}/demo/sessions"), 503, "demo_busy")


def test_request_limits_per_visitor_and_in_total(settings: Settings) -> None:
    client = limited(settings, visitor_requests_per_minute=3)

    def statuses(address: str, count: int) -> list[int]:
        headers = {"X-Edge-Ip": address, "Origin": SITE}
        return [client.get(f"{BASE}/orders", headers=headers).status_code for _ in range(count)]

    assert statuses("203.0.113.1", 4) == [401, 401, 401, 429]
    assert statuses("203.0.113.2", 1) == [401]
    limited_reply = client.get(f"{BASE}/orders", headers={"X-Edge-Ip": "203.0.113.1", "Origin": SITE})
    refused(limited_reply, 429, "too_many_requests")
    assert limited_reply.headers["access-control-allow-origin"] == SITE
    assert client.get("/health/live", headers={"X-Edge-Ip": "203.0.113.1"}).status_code == 200
    client = limited(settings, total_requests_per_minute=2)
    assert [statuses(f"203.0.113.{n}", 1)[0] for n in range(3)] == [401, 401, 429]


def test_buckets_refill_and_stay_bounded() -> None:
    now = 0.0
    buckets = Buckets(60, clock=lambda: now)
    assert [buckets.take("a") for _ in range(61)] == [0] * 60 + [1]
    now = 1.0
    assert (buckets.take("a"), buckets.take("a")) == (0, 1)
    for n in range(6000):
        buckets.take(str(n))
    assert len(buckets.levels) == 5000


def test_a_workspace_cannot_grow_without_end(settings: Settings) -> None:
    visitor = new_visitor(limited(settings, events_per_workspace=3))
    refused(visitor.get("/orders/none"), 404, "not_found")
    refused(visitor.get("/orders/none"), 404, "not_found")
    refused(visitor.get("/orders/none"), 429, "workspace_full")
    ok(visitor.get("/orders"))


def test_only_listed_websites_may_read_answers(client: TestClient) -> None:
    def preflight(origin: str) -> Any:
        headers = {
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        }
        return client.options(f"{BASE}/follow-ups", headers=headers)

    allowed = preflight(SITE)
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == SITE
    assert "access-control-allow-credentials" not in allowed.headers
    for origin in ("https://evil.example", f"{SITE}.evil.example", "http://site.example", "null"):
        assert "access-control-allow-origin" not in preflight(origin).headers


@pytest.mark.parametrize("origins", ["*", "https://*.example.com", "https://site.example/", "site.example"])
def test_loose_origin_settings_are_refused(origins: str) -> None:
    with pytest.raises(ValueError, match="exact origins"):
        Settings.from_env({"RAFTERLEAF_ALLOWED_ORIGINS": origins})
