"""Customers, entitlements and application users.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-03 08:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customer",
        sa.Column("id", sa.String(length=80), primary_key=True),
        sa.Column("name", sa.String(length=200), nullable=False),
    )
    op.create_table(
        "customer_commodity",
        sa.Column("customer_id", sa.String(length=80), sa.ForeignKey("customer.id"), primary_key=True),
        sa.Column("commodity", sa.String(length=40), primary_key=True),
    )
    op.create_table(
        "app_user",
        sa.Column("username", sa.String(length=40), primary_key=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("customer_id", sa.String(length=80), sa.ForeignKey("customer.id"), nullable=False),
        sa.Column("scope", postgresql.ARRAY(sa.String(length=40)), nullable=True),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("invited", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("role IN ('viewer', 'analyst', 'manager', 'steward', 'admin')", name="ck_app_user_role"),
    )
    op.create_index("ix_app_user_customer", "app_user", ["customer_id"])
    # Same rows as seed() in frontend/src/prototype/access.ts.
    op.execute("INSERT INTO customer (id, name) VALUES ('pilot', 'Pilot client')")
    op.execute("INSERT INTO customer_commodity (customer_id, commodity) VALUES ('pilot', 'tungsten')")
    op.execute("""
        INSERT INTO app_user (username, name, role, customer_id, scope, active, invited, changed_at) VALUES
        ('platform.admin', 'Platform Admin', 'admin', 'pilot', NULL, true, false, NULL),
        ('risk.analyst.a', 'Risk Analyst A', 'analyst', 'pilot', NULL, true, false, NULL),
        ('data.steward', 'Data Steward', 'steward', 'pilot', NULL, true, false, NULL),
        ('procurement.manager', 'Procurement Manager', 'manager', 'pilot', NULL, true, false, NULL),
        ('executive.viewer', 'Executive Viewer', 'viewer', 'pilot', NULL, true, false, NULL),
        ('risk.analyst.b', 'Risk Analyst B', 'analyst', 'pilot', NULL, true, false, NULL),
        ('tungsten.analyst', 'Tungsten Analyst', 'analyst', 'pilot', ARRAY['tungsten'], true, false, NULL)
    """)


def downgrade() -> None:
    op.drop_index("ix_app_user_customer", table_name="app_user")
    op.drop_table("app_user")
    op.drop_table("customer_commodity")
    op.drop_table("customer")
