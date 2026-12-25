import json
from dataclasses import replace

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from business_service.app import create_app as create_business
from rafterleaf_api import openapi
from rafterleaf_api.app import SERVER_DIR, create_app
from rafterleaf_api.config import Settings, database_url
from rafterleaf_api.start import prepare_database

from .conftest import BASE, SITE, Visitor, new_visitor, ok, refused


@pytest.fixture
def offline(settings: Settings) -> TestClient:
    """The API with a database that is not there."""
    return TestClient(create_app(replace(settings, database=settings.database.set(port=9))))


def test_health(client: TestClient) -> None:
    ok(client.get("/health/live"))
    ok(client.get("/health/ready"))


def test_without_a_database_only_live_answers(offline: TestClient) -> None:
    ok(offline.get("/health/live"))
    refused(offline.get("/health/ready"), 503, "unavailable")
    down = offline.post(f"{BASE}/demo/sessions", headers={"Origin": SITE})
    refused(down, 503, "unavailable")
    assert (down.headers["retry-after"], down.headers["access-control-allow-origin"]) == ("5", SITE)
    refused(Visitor(offline, "any").get("/orders"), 503, "unavailable")


def test_ready_notices_an_old_database(settings: Settings, client: TestClient) -> None:
    app = create_app(settings)
    with app.state.engine.begin() as db:
        db.execute(text("UPDATE alembic_version SET version_num = '0001'"))
    try:
        refused(client.get("/health/ready"), 503, "not_ready")
    finally:
        with app.state.engine.begin() as db:
            db.execute(text("UPDATE alembic_version SET version_num = '0002'"))
        app.state.engine.dispose()


def test_bodies_that_are_too_large(visitor: Visitor) -> None:
    refused(visitor.post("/follow-ups", {"orderId": "x" * 40_000}), 413, "too_large")

    def pieces() -> object:
        for _ in range(50):
            yield b"x" * 1000

    refused(visitor.call("POST", "/follow-ups", content=pieces()), 413, "too_large")


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"{",
        b"[]",
        b"null",
        b'{"orderId": 5}',
        b'{"orderId": "a\\u0000b"}',
        b'{"orderId": "\\ud800"}',
        b"\xff",
    ],
)
def test_bad_bodies_are_refused_without_repeating_them(visitor: Visitor, body: bytes) -> None:
    headers = {"Content-Type": "application/json"}
    refused(visitor.call("POST", "/follow-ups", content=body, headers=headers), 422, "invalid_request")


@pytest.mark.parametrize(
    "path", ["/orders?q=%00", "/orders/%00", "/evidence/%00@v1", "/orders?status=x", "/orders?limit=0"]
)
def test_bad_values_are_refused(visitor: Visitor, path: str) -> None:
    refused(visitor.get(path), 422, "invalid_request")


def test_unknown_routes_and_methods(client: TestClient) -> None:
    refused(client.get("/nothing"), 404, "not_found")
    refused(client.put(f"{BASE}/orders"), 405, "method_not_allowed")


def test_an_unexpected_error_hides_its_cause(settings: Settings) -> None:
    app = create_app(settings)

    @app.get("/broken")
    def broken() -> None:
        raise RuntimeError("secret detail")

    reply = TestClient(app).get("/broken", headers={"Origin": SITE})
    refused(reply, 500, "internal_error")
    assert "secret" not in reply.text
    assert reply.headers["access-control-allow-origin"] == SITE


def test_the_log_leaves_out_ids_and_tokens(visitor: Visitor, caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level("INFO", logger="rafterleaf"):
        visitor.get("/orders/WO-2001")
    entry = json.loads(caplog.messages[-1])
    assert (entry["route"], entry["status"]) == (f"{BASE}/orders/{{order_id}}", 404)
    assert "2001" not in caplog.text
    assert visitor.token not in caplog.text


def test_openapi_file_is_current() -> None:
    message = "Run: python -m rafterleaf_api.openapi"
    assert openapi.FILE.read_text("utf-8") == openapi.render(), message


def test_migrations_match_the_models_and_can_be_undone(settings: Settings) -> None:
    config = Config(SERVER_DIR / "alembic.ini")
    config.attributes["database"] = settings.database
    command.check(config)
    spare = f"{settings.database.database}_spare"
    admin = create_app(settings).state.engine
    with admin.connect().execution_options(isolation_level="AUTOCOMMIT") as db:
        db.exec_driver_sql(f"CREATE DATABASE {spare}")
        try:
            config.attributes["database"] = settings.database.set(database=spare)
            command.upgrade(config, "head")
            command.downgrade(config, "base")
            # The container start does the same steps, and may run on every wake-up.
            again = replace(settings, database=settings.database.set(database=spare))
            prepare_database(again)
            prepare_database(again)
            with TestClient(create_app(again)) as client:
                ok(client.get("/health/ready"))
                assert "Pine" not in new_visitor(client).get("/orders").text
        finally:
            db.exec_driver_sql(f"DROP DATABASE {spare} WITH (FORCE)")
    admin.dispose()


def test_database_settings_come_from_separate_variables() -> None:
    word = "p@ss/word"
    url = database_url({"PGHOST": "db.example", "PGPASSWORD": word, "PGSSLMODE": "require"})
    assert (url.host, url.password, url.query["sslmode"]) == ("db.example", word, "require")
    assert word not in str(url)


def test_the_business_service_keeps_one_follow_up_for_each_key() -> None:
    client = TestClient(create_business())
    path = "/follow-ups/followup-00000000-0000-0000-0000-000000000001"
    body = dict.fromkeys(("recordId", "orderId", "poNumber", "equipmentTag", "request"), "x")
    assert client.get(path).status_code == 404
    first, second = client.put(path, json=body), client.put(path, json=body)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json() == second.json() == client.get(path).json()
    assert client.put(path, json={**body, "request": "y"}).status_code == 409
