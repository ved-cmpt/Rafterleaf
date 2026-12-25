"""Tests run against a real PostgreSQL. Each run makes its own database and removes it afterwards."""

import os
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace
from typing import Any

import psycopg
import pytest
import uvicorn
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response
from psycopg import sql
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from business_service.app import Store
from business_service.app import create_app as create_business
from rafterleaf_api.access import hash_token
from rafterleaf_api.app import SERVER_DIR, create_app
from rafterleaf_api.config import Settings, database_url
from rafterleaf_api.models import SessionRow, Workspace
from rafterleaf_api.seed import seed

SITE = "https://site.example"
BASE = "/api/v1"


@pytest.fixture(scope="session")
def settings() -> Iterator[Settings]:
    name = f"rafterleaf_test_{os.getpid()}"
    admin = database_url()
    connection = psycopg.connect(
        host=admin.host,
        port=admin.port,
        user=admin.username,
        password=admin.password,
        dbname="postgres",
        autocommit=True,
        connect_timeout=5,
    )
    connection.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    url = admin.set(database=name)
    try:
        config = Config(SERVER_DIR / "alembic.ini")
        config.attributes["database"] = url
        command.upgrade(config, "head")
        engine = create_engine(url)
        with engine.begin() as db:
            seed(db, include_test_data=True)
        engine.dispose()
        yield Settings(
            database=url,
            allowed_origins=(SITE,),
            visitor_key=b"tests",
            retry_delays=(0.01, 0.01),
            business_timeout=1.0,
            workspaces_per_visitor_hour=100_000,
            live_workspaces=100_000,
            visitor_requests_per_minute=1_000_000,
            total_requests_per_minute=1_000_000,
        )
    finally:
        connection.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))
        connection.close()


@dataclass
class Visitor:
    """One browser with its own token."""

    client: TestClient
    token: str

    def call(self, method: str, path: str, **options: Any) -> Response:
        headers = {"Authorization": f"Bearer {self.token}", **options.pop("headers", {})}
        response: Response = self.client.request(method, BASE + path, headers=headers, **options)
        return response

    def get(self, path: str, **params: Any) -> Response:
        return self.call("GET", path, params=params or None)

    def post(self, path: str, body: Any = None) -> Response:
        return self.call("POST", path, json=body)

    def act_as(self, person: str) -> "Visitor":
        assert self.call("PUT", "/session/persona", json={"personId": person}).status_code == 200
        return self

    def submitted(self, order: str = "WO-1042", tag: str = "P-204") -> dict[str, Any]:
        """Prepare and submit a follow-up as Alex, then continue as Jo."""
        self.act_as("cy-alex")
        draft = ok(self.post("/follow-ups", {"orderId": order}), 201)
        edited = ok(
            self.call(
                "PATCH",
                f"/follow-ups/{order}",
                json={"expectedEdit": draft["edit"], "equipmentTag": tag},
            )
        )
        sent = ok(self.post(f"/follow-ups/{order}/submit", {"expectedEdit": edited["edit"]}))
        self.act_as("cy-jo")
        return sent

    def decide(
        self, version: int = 1, outcome: str = "approved", order: str = "WO-1042", **more: Any
    ) -> Response:
        return self.post(f"/follow-ups/{order}/decision", {"version": version, "outcome": outcome, **more})

    def events(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = ok(self.get("/history", limit=100))["items"]
        return items


def ok(response: Response, status: int = 200) -> dict[str, Any]:
    assert response.status_code == status, response.text
    body: dict[str, Any] = response.json()
    return body


def refused(response: Response, status: int, code: str) -> dict[str, Any]:
    assert (response.status_code, response.json()["code"]) == (status, code), response.text
    body: dict[str, Any] = response.json()
    assert set(body) == {"code", "message", "traceId", "fields"}
    assert body["traceId"] == response.headers["x-trace-id"]
    return body


@pytest.fixture(scope="session")
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture(scope="session")
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


def new_visitor(client: TestClient) -> Visitor:
    return Visitor(client, ok(client.post(f"{BASE}/demo/sessions"), 201)["token"])


@pytest.fixture
def visitor(client: TestClient) -> Visitor:
    return new_visitor(client)


@pytest.fixture
def db(app: FastAPI) -> Iterator[Session]:
    with app.state.sessions() as session:
        yield session


@pytest.fixture
def sign_in(client: TestClient, db: Session) -> Callable[..., Visitor]:
    """Sessions for people the demo never offers, such as a viewer or someone from Pine Yard."""

    def make(person: str, project: str = "CY", beside: Visitor | None = None) -> Visitor:
        token = f"test-{person}-{time.monotonic_ns()}"
        later = text("SELECT now() + interval '1 hour'")
        expires_at = db.scalar(later)
        assert expires_at is not None
        if beside:
            row = db.get_one(SessionRow, hash_token(beside.token))
            workspace_id = row.workspace_id
        else:
            workspace = Workspace(project_id=project, visitor_hash="test", expires_at=expires_at)
            db.add(workspace)
            db.flush()
            workspace_id = workspace.id
        db.add(
            SessionRow(
                token_hash=hash_token(token),
                workspace_id=workspace_id,
                person_id=person,
                expires_at=expires_at,
            )
        )
        db.commit()
        return Visitor(client, token)

    return make


@contextmanager
def serving(app: FastAPI) -> Iterator[str]:
    """Serve an app over real HTTP on a free local port."""
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error", timeout_graceful_shutdown=2)
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    while not server.started:
        assert thread.is_alive()
        time.sleep(0.01)
    try:
        yield f"http://127.0.0.1:{server.servers[0].sockets[0].getsockname()[1]}"
    finally:
        server.should_exit = True
        thread.join(5)


@dataclass
class Business:
    """The separate business service, able to lose replies after saving."""

    url: str = ""
    lose: int = 0
    delay: float = 0
    calls: int = 0
    store: Store | None = None

    def after_save(self) -> None:
        self.calls += 1
        time.sleep(self.delay)
        if self.lose > 0:
            self.lose -= 1
            raise RuntimeError("reply lost")

    def count(self) -> int:
        assert self.store
        return self.store.count()


@pytest.fixture
def business(db: Session) -> Iterator[Business]:
    # Start-up finishes waiting deliveries, so approvals left by other tests would be sent here too.
    db.execute(text("UPDATE outbox SET status = 'failed' WHERE status = 'pending'"))
    db.commit()
    state = Business()
    service = create_business(after_save=state.after_save)
    state.store = service.state.store
    with serving(service) as url:
        state.url = url
        yield state


@pytest.fixture
def connected(settings: Settings, business: Business) -> Iterator[TestClient]:
    """The API with the business service connected."""
    with TestClient(create_app(replace(settings, business_url=business.url))) as client:
        yield client
