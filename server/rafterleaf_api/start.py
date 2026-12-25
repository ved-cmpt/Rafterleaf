"""Container start: migrate, load the sample records, then serve with one worker."""

import logging
import os

import uvicorn
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError

from .app import SERVER_DIR, create_app
from .config import Settings
from .seed import seed

log = logging.getLogger("rafterleaf")


def prepare_database(settings: Settings) -> None:
    config = Config(SERVER_DIR / "alembic.ini")
    config.attributes["database"] = settings.database
    command.upgrade(config, "head")
    engine = create_engine(settings.database, connect_args={"connect_timeout": 10, "prepare_threshold": None})
    with engine.begin() as db:
        seed(db)
    engine.dispose()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    settings = Settings.from_env()
    try:
        prepare_database(settings)
    except OperationalError:
        # Serve anyway: routes answer 503 until the database is back, and the website uses its own demo.
        log.error("the database is not reachable, starting without it")
    uvicorn.run(
        create_app(settings),
        host=os.environ.get("RAFTERLEAF_HOST", "0.0.0.0"),  # noqa: S104
        port=int(os.environ.get("PORT", "8020")),
        workers=1,
        access_log=False,
        log_config=None,
        server_header=False,
        proxy_headers=False,
        limit_concurrency=60,
        timeout_graceful_shutdown=20,
    )


if __name__ == "__main__":
    main()
