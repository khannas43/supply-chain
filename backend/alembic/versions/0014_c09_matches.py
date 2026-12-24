"""C-09: supplier matches (with the decision on each) and the screening of the name we sent for a supplier

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-24 11:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "supplier_match",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("supplier_id", sa.String(length=60), nullable=False),
        sa.Column("entity_id", sa.String(length=120), nullable=False),
        sa.Column("entity_name", sa.String(length=300), nullable=False),
        sa.Column("entity_country", sa.String(length=10), nullable=True),
        sa.Column("state", sa.String(length=30), nullable=False),
        sa.Column("basis", sa.String(length=40), nullable=True),
        sa.Column("score", sa.String(length=10), nullable=True),
        sa.Column("screening", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False),
        sa.Column("dataset_version", sa.String(length=100), nullable=True),
        sa.Column("checked_by", sa.String(length=200), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_by", sa.String(length=200), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.CheckConstraint("state IN ('confirmed_identifier', 'needs_review', 'confirmed_by_person', 'rejected')", name="ck_supplier_match_state"),
        sa.UniqueConstraint("supplier_id", "entity_id", name="uq_supplier_match_pair"),
    )
    op.create_index("ix_supplier_match_state", "supplier_match", ["state"])
    op.create_table(
        "supplier_screening",
        sa.Column("supplier_id", sa.String(length=60), primary_key=True),
        sa.Column("screening", postgresql.JSONB(), nullable=False),
        sa.Column("dataset_version", sa.String(length=100), nullable=True),
        sa.Column("checked_by", sa.String(length=200), nullable=False),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("supplier_screening")
    op.drop_index("ix_supplier_match_state", table_name="supplier_match")
    op.drop_table("supplier_match")
