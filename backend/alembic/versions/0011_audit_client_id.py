"""A client id so a retried audit write is the same event.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-03 00:30:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("audit_chain", sa.Column("client_id", sa.String(length=80), nullable=True))
    op.create_index("uq_audit_chain_client_id", "audit_chain", ["client_id"], unique=True)


def downgrade() -> None:
    op.drop_index("uq_audit_chain_client_id", table_name="audit_chain")
    op.drop_column("audit_chain", "client_id")
