"""Puts the service together."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Thread

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import FastAPI, Request
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from starlette.middleware.cors import CORSMiddleware

from . import errors, routes
from .config import Settings
from .db import make_engine, make_sessions
from .delivery import Courier
from .middleware import Gatekeeper
from .models import Project
from .schemas import ErrorOut, HealthOut

SERVER_DIR = Path(__file__).resolve().parents[1]


def newest_migration() -> str | None:
    return ScriptDirectory.from_config(Config(SERVER_DIR / "alembic.ini")).get_current_head()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = make_engine(settings)
    sessions = make_sessions(engine)
    courier = Courier(sessions, settings)
    head = newest_migration()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Beside the start-up, so a sleeping database never delays the first answer.
        Thread(target=courier.resume, daemon=True).start()
        yield
        engine.dispose()

    app = FastAPI(
        title="Rafterleaf API",
        version="0.1.0",
        description="Fictional work orders, their source records and supervisor review.",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessions = sessions
    app.state.courier = courier
    errors.install(app)
    app.include_router(routes.router)

    @app.get("/health/live", tags=["Health"])
    def live() -> HealthOut:
        """The process is running. Never touches the database, so checks do not keep it awake."""
        return HealthOut()

    @app.get("/health/ready", tags=["Health"], responses={503: {"model": ErrorOut}})
    def ready(request: Request) -> HealthOut:
        """The database answers, is on the newest migration and has the sample records."""
        try:
            with sessions() as db:
                version = db.scalar(text("SELECT version_num FROM alembic_version"))
                loaded = db.get(Project, "CY") is not None
        except DBAPIError:
            raise errors.unavailable() from None
        if version != head or not loaded:
            raise errors.ApiError(503, "not_ready", "The database is not set up yet.", retry_after=30)
        return HealthOut()

    app.add_middleware(Gatekeeper, settings=settings)
    # Added last so it is outermost and every error carries its headers too.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Trace-Id", "Retry-After"],
        allow_credentials=False,
        max_age=600,
    )
    logging.getLogger("rafterleaf").setLevel(logging.INFO)
    return app
