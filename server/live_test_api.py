"""The real API on a fresh database, for the website's live-mode browser tests: python live_test_api.py

Needs the PostgreSQL server the other tests use. The database is made again on every start.
"""

import os
from dataclasses import replace

import psycopg
import uvicorn
from psycopg import sql
from pydantic import BaseModel
from sqlalchemy import text

from rafterleaf_api.app import create_app
from rafterleaf_api.config import Settings
from rafterleaf_api.start import prepare_database

NAME = "rafterleaf_live_test"


class NewDate(BaseModel):
    po_number: str
    expected: str


def main() -> None:
    settings = Settings.from_env()
    admin = settings.database
    with psycopg.connect(
        host=admin.host,
        port=admin.port,
        user=admin.username,
        password=admin.password,
        dbname="postgres",
        autocommit=True,
        connect_timeout=5,
    ) as connection:
        name = sql.Identifier(NAME)
        connection.execute(sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(name))
        connection.execute(sql.SQL("CREATE DATABASE {}").format(name))
    settings = replace(
        settings,
        database=admin.set(database=NAME),
        # The tests are one visitor with many workspaces.
        workspaces_per_visitor_hour=1000,
        visitor_requests_per_minute=10_000,
        total_requests_per_minute=10_000,
    )
    prepare_database(settings)
    app = create_app(settings)

    @app.post("/test/expected-date", status_code=204)
    def move_date(change: NewDate) -> None:
        """Only here, never in the real service: edits a source record behind a visitor's back."""
        with app.state.sessions.begin() as db:
            db.execute(
                text("UPDATE deliveries SET expected = :expected WHERE po_number = :po_number"),
                change.model_dump(),
            )

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8020")), log_level="warning")


if __name__ == "__main__":
    main()
