"""Settings from environment variables."""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path
from typing import Self

from sqlalchemy import URL

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def database_url(env: Mapping[str, str] = os.environ) -> URL:
    """Built from the standard PostgreSQL variables, so no URL ever holds a password."""
    return URL.create(
        "postgresql+psycopg",
        username=env.get("PGUSER", "postgres"),
        password=env.get("PGPASSWORD") or None,
        host=env.get("PGHOST", "127.0.0.1"),
        port=int(env.get("PGPORT", "5436")),
        database=env.get("PGDATABASE", "rafterleaf"),
        query={"sslmode": env.get("PGSSLMODE", "prefer")},
    )


@dataclass(frozen=True)
class Settings:
    database: URL = field(default_factory=database_url)
    allowed_origins: tuple[str, ...] = ("http://localhost:5173",)
    # Header set by the hosting edge with the visitor's address. Empty means use the socket address.
    client_ip_header: str = ""
    # Secret used to hash visitor addresses, so a stored hash cannot be turned back into one.
    visitor_key: bytes = b""
    business_url: str = ""
    business_timeout: float = 5.0
    retry_delays: tuple[float, ...] = (0.5, 2.0)
    pool_size: int = 5
    workspace_life: timedelta = timedelta(hours=2)
    workspaces_per_visitor_hour: int = 10
    live_workspaces: int = 200
    events_per_workspace: int = 1000
    visitor_requests_per_minute: int = 120
    total_requests_per_minute: int = 600
    body_limit: int = 32 * 1024

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> Self:
        origins = tuple(o.strip() for o in env.get("RAFTERLEAF_ALLOWED_ORIGINS", "").split(",") if o.strip())
        for origin in origins:
            if "*" in origin or origin.endswith("/") or "://" not in origin:
                raise ValueError(
                    "RAFTERLEAF_ALLOWED_ORIGINS needs exact origins, such as https://site.example"
                )
        return cls(
            database=database_url(env),
            allowed_origins=origins or cls.allowed_origins,
            client_ip_header=env.get("RAFTERLEAF_CLIENT_IP_HEADER", ""),
            visitor_key=env.get("RAFTERLEAF_VISITOR_KEY", "").encode() or os.urandom(32),
            business_url=env.get("RAFTERLEAF_BUSINESS_URL", "").rstrip("/"),
        )
