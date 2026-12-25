"""A stand-in for the business system that receives approved follow-ups.

It is a separate app with its own storage. It keeps one follow-up for each key, whatever happens.
Run it with: uvicorn business_service.app:app --port 8030
"""

import os
import sqlite3
from collections.abc import Callable
from typing import Annotated

from fastapi import FastAPI, HTTPException, Path, Response
from pydantic import BaseModel, ConfigDict, Field

Key = Annotated[str, Path(pattern=r"^followup-[0-9a-f-]{36}$")]
Line = Annotated[str, Field(min_length=1, max_length=1000)]


class NewFollowUp(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recordId: Line
    orderId: Line
    poNumber: Line
    equipmentTag: Line
    request: Line


class Saved(BaseModel):
    reference: str


class Store:
    def __init__(self, path: str) -> None:
        self.path = path
        # One connection for each call, except in memory, where one has to be shared.
        self.shared = sqlite3.connect(path, check_same_thread=False) if path == ":memory:" else None
        with self.connect() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS follow_ups"
                " (id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, body TEXT NOT NULL)"
            )

    def connect(self) -> sqlite3.Connection:
        return self.shared or sqlite3.connect(self.path, timeout=5)

    def find(self, key: str) -> tuple[str, str] | None:
        with self.connect() as db:
            row = db.execute("SELECT id, body FROM follow_ups WHERE key = ?", (key,)).fetchone()
        return (f"BS-{row[0]:05d}", row[1]) if row else None

    def save(self, key: str, body: str) -> bool:
        with self.connect() as db:
            added = db.execute(
                "INSERT INTO follow_ups (key, body) VALUES (?, ?) ON CONFLICT (key) DO NOTHING", (key, body)
            )
            return added.rowcount == 1

    def count(self) -> int:
        with self.connect() as db:
            return int(db.execute("SELECT count(*) FROM follow_ups").fetchone()[0])


def create_app(path: str = ":memory:", after_save: Callable[[], None] | None = None) -> FastAPI:
    """`after_save` lets a test lose the reply once the follow-up is safely stored."""
    app = FastAPI(title="Rafterleaf test business service", docs_url=None, redoc_url=None)
    store = Store(path)
    app.state.store = store

    @app.get("/follow-ups/{key}")
    def look_up(key: Key) -> Saved:
        found = store.find(key)
        if found is None:
            raise HTTPException(404, "No follow-up has this key.")
        return Saved(reference=found[0])

    @app.put("/follow-ups/{key}", status_code=201)
    def receive(key: Key, body: NewFollowUp, response: Response) -> Saved:
        content = body.model_dump_json()
        added = store.save(key, content)
        found = store.find(key)
        if found is None or found[1] != content:
            raise HTTPException(409, "This key already has a different follow-up.")
        if after_save:
            after_save()
        response.status_code = 201 if added else 200
        return Saved(reference=found[0])

    return app


app = create_app(os.environ.get("BUSINESS_DB", ":memory:"))
