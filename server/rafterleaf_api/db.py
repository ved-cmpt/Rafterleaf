"""Database connections, kept few and short-lived so a small free database can sleep."""

from sqlalchemy import Connection, Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from .config import Settings


def make_engine(settings: Settings) -> Engine:
    engine = create_engine(
        settings.database,
        pool_size=settings.pool_size,
        max_overflow=0,
        pool_timeout=5,
        pool_recycle=240,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 10, "prepare_threshold": None, "application_name": "rafterleaf-api"},
    )

    @event.listens_for(engine, "begin")
    def limit_waiting(connection: Connection) -> None:
        connection.exec_driver_sql("SET LOCAL statement_timeout = '5s'; SET LOCAL lock_timeout = '3s'")

    return engine


def make_sessions(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(engine, expire_on_commit=False)
