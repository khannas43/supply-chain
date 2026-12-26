"""Credibl C-08 (export controls) and C-11 (sea routes): one source row each. C-12 (site hazard) already has its row (0013).

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-24 15:00:00
"""
import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

SOURCES = (
    ("src-credibl-c08_export_controls", "Credibl C-08 Export controls", 72),
    ("src-credibl-c11_sea_routes", "Credibl C-11 Sea routes", 72),
)


def upgrade() -> None:
    for sid, name, hours in SOURCES:
        op.execute(sa.text(
            "INSERT INTO source (id, name, mode, enabled, policy_hours, provider) VALUES (:id, :name, 'sample', false, :hours, 'credibl') ON CONFLICT (id) DO NOTHING"
        ).bindparams(id=sid, name=name, hours=hours))


def downgrade() -> None:
    for sid, _name, _hours in SOURCES:
        op.execute(sa.text("DELETE FROM source WHERE id = :id AND NOT EXISTS (SELECT 1 FROM credibl_response WHERE source_id = :id)").bindparams(id=sid))
