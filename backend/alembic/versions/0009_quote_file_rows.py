"""quote files keep the accepted and rejected rows

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-02 22:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("quote_file", sa.Column("media_type", sa.String(length=120), server_default="text/csv", nullable=False))
    op.add_column("quote_file", sa.Column("rows", postgresql.JSONB(astext_type=sa.Text()), nullable=True))


def downgrade() -> None:
    op.drop_column("quote_file", "rows")
    op.drop_column("quote_file", "media_type")
