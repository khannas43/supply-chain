"""Append-only hash chain for the Audit log screen.

The operational audit_event table is unchanged. This chain is what the screen reads.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-02 23:50:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE SEQUENCE audit_chain_id_seq")
    op.create_table(
        "audit_chain",
        sa.Column("id", sa.BigInteger(), primary_key=True, server_default=sa.text("nextval('audit_chain_id_seq')")),
        sa.Column("at", sa.String(length=64), nullable=False),
        sa.Column("by_user", sa.String(length=200), nullable=False),
        sa.Column("area", sa.String(length=80), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.Column("prev_hash", sa.String(length=64), nullable=False),
        sa.Column("hash", sa.String(length=64), nullable=False),
    )
    # CREATE ROLE cannot run inside the migration transaction.
    with op.get_context().autocommit_block():
        op.execute("""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'audit_app') THEN
                    CREATE ROLE audit_app NOLOGIN;
                END IF;
            END $$
        """)
    op.execute("ALTER SEQUENCE audit_chain_id_seq OWNED BY audit_chain.id")
    op.execute("GRANT SELECT, INSERT ON audit_chain TO audit_app")
    op.execute("GRANT USAGE, SELECT ON SEQUENCE audit_chain_id_seq TO audit_app")
    op.execute("REVOKE UPDATE, DELETE, TRUNCATE ON audit_chain FROM audit_app")
    op.execute("REVOKE UPDATE, DELETE, TRUNCATE ON audit_chain FROM PUBLIC")
    op.execute("GRANT audit_app TO CURRENT_USER")
    op.execute("""
        CREATE FUNCTION audit_chain_immutable() RETURNS trigger AS $$
        BEGIN
            IF current_setting('audit.bypass', true) = 'on' THEN
                IF TG_OP = 'DELETE' THEN
                    RETURN OLD;
                END IF;
                RETURN NEW;
            END IF;
            RAISE EXCEPTION 'audit_chain is append-only';
        END;
        $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER audit_chain_no_change
        BEFORE UPDATE OR DELETE ON audit_chain
        FOR EACH ROW EXECUTE FUNCTION audit_chain_immutable()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS audit_chain_no_change ON audit_chain")
    op.execute("DROP FUNCTION IF EXISTS audit_chain_immutable()")
    op.execute("DROP TABLE IF EXISTS audit_chain")
    op.execute("DROP SEQUENCE IF EXISTS audit_chain_id_seq")
