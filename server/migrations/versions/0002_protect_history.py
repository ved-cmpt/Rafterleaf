"""refuse changes to history, submitted versions and decisions"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

# Rows can only disappear with the workspace or follow-up that owns them.
PROTECTED = {
    "events": ("workspaces", "id", "workspace_id"),
    "follow_up_versions": ("follow_ups", "id", "follow_up_id"),
    "decisions": ("follow_ups", "id", "follow_up_id"),
}


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION '% rows cannot be changed', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
        END $$
    """)
    for table, (parent, key, column) in PROTECTED.items():
        op.execute(f"""
            CREATE FUNCTION {table}_refuse_delete() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF EXISTS (SELECT 1 FROM {parent} WHERE {key} = OLD.{column}) THEN
                    RAISE EXCEPTION '{table} rows cannot be deleted' USING ERRCODE = 'restrict_violation';
                END IF;
                RETURN OLD;
            END $$
        """)
        op.execute(
            f"CREATE TRIGGER {table}_no_update BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION refuse_change()"
        )
        op.execute(
            f"CREATE TRIGGER {table}_no_truncate BEFORE TRUNCATE ON {table} "
            "FOR EACH STATEMENT EXECUTE FUNCTION refuse_change()"
        )
        op.execute(
            f"CREATE TRIGGER {table}_no_delete BEFORE DELETE ON {table} "
            f"FOR EACH ROW EXECUTE FUNCTION {table}_refuse_delete()"
        )


def downgrade() -> None:
    for table in PROTECTED:
        for name in ("update", "truncate", "delete"):
            op.execute(f"DROP TRIGGER {table}_no_{name} ON {table}")
        op.execute(f"DROP FUNCTION {table}_refuse_delete()")
    op.execute("DROP FUNCTION refuse_change()")
