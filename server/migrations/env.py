from alembic import context
from sqlalchemy import create_engine, pool, text

from rafterleaf_api.config import database_url
from rafterleaf_api.models import Base

# Two copies starting together must not migrate at the same time.
LOCK = 771042

engine = create_engine(
    context.config.attributes.get("database") or database_url(),
    poolclass=pool.NullPool,
    connect_args={"connect_timeout": 10, "prepare_threshold": None},
)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        connection.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": LOCK})
        context.run_migrations()
