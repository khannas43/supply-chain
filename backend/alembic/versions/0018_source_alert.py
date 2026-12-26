"""In-app alerts on Source health (D-02): a Credibl source turned stale, or a product degraded.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-25 09:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "source_alert",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("source_id", sa.String(40), sa.ForeignKey("source.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("detail", sa.Text, nullable=False),
        sa.Column("raised_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cleared_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("kind IN ('stale', 'degraded')", name="ck_source_alert_kind"),
    )
    op.create_index("ux_source_alert_open", "source_alert", ["source_id", "kind"], unique=True, postgresql_where=sa.text("cleared_at IS NULL"))


def downgrade() -> None:
    op.drop_index("ux_source_alert_open", table_name="source_alert")
    op.drop_table("source_alert")
