"""C-09: a person's decision on a list entry Credibl scored as a possible match for one of its companies

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-24 15:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "hit_review",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("entity_id", sa.String(length=120), nullable=False),
        sa.Column("designation_key", sa.String(length=200), nullable=False),
        sa.Column("list_id", sa.String(length=60), nullable=True),
        sa.Column("state", sa.String(length=30), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("decided_by", sa.String(length=200), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("dataset_version", sa.String(length=100), nullable=True),
        sa.CheckConstraint("state IN ('confirmed_by_person', 'rejected')", name="ck_hit_review_state"),
        sa.UniqueConstraint("entity_id", "designation_key", name="uq_hit_review_pair"),
    )


def downgrade() -> None:
    op.drop_table("hit_review")
