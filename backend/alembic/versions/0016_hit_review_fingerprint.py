"""C-09: a decision on a list entry keeps the role of the person and a fingerprint of Credibl's hit, so it can lapse when the hit changes

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-24 12:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("hit_review", sa.Column("decided_role", sa.String(length=40), nullable=True))
    op.add_column("hit_review", sa.Column("hit_fingerprint", sa.String(length=64), nullable=True))


def downgrade() -> None:
    op.drop_column("hit_review", "hit_fingerprint")
    op.drop_column("hit_review", "decided_role")
