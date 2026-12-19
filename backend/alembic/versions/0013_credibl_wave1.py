"""Credibl wave 1: the 'sample' data mode, a provider marker on sources, one source row per Credibl product, and the stores for answers and figures

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-18 12:00:00
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

OLD_MODES = ("live", "replay", "simulated")
NEW_MODES = OLD_MODES + ("sample",)
MODE_CHECKS = (("source", "ck_source_mode"), ("evidence", "ck_evidence_mode"), ("alert", "ck_alert_mode"), ("ingestion", "ck_ingestion_mode"), ("observation", "ck_observation_mode"))

# (id, name, policy hours). Every row starts disabled. C-09 and C-12 have rows only: nothing reads them yet.
SOURCES = (
    ("src-credibl-health", "Credibl platform health", 72),
    ("src-credibl-c01_commodity_reference", "Credibl C-01 Commodity reference", 504),
    ("src-credibl-c02_country_supply", "Credibl C-02 Country supply", 72),
    ("src-credibl-c03_trade_flows", "Credibl C-03 Trade flows", 72),
    ("src-credibl-c04_price_references", "Credibl C-04 Price references", 72),
    ("src-credibl-c05_registry", "Credibl C-05 Producer and asset registry", 72),
    ("src-credibl-c07_risk_scores", "Credibl C-07 Risk scores", 72),
    ("src-credibl-c09_entities", "Credibl C-09 Sanctions and entities", 72),
    ("src-credibl-c12_site_hazard", "Credibl C-12 Site hazard", 72),
)


def _in(values):
    return "mode IN (" + ", ".join(repr(v) for v in values) + ")"


def _swap_mode_checks(values) -> None:
    for table, name in MODE_CHECKS:
        op.drop_constraint(name, table, type_="check")
        op.create_check_constraint(name, table, _in(values))


def upgrade() -> None:
    _swap_mode_checks(NEW_MODES)
    op.add_column("source", sa.Column("provider", sa.String(length=40), nullable=True))

    op.create_table(
        "credibl_response",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("source_id", sa.String(length=40), sa.ForeignKey("source.id"), nullable=False),
        sa.Column("product", sa.String(length=40), nullable=False),
        sa.Column("path", sa.String(length=300), nullable=False),
        sa.Column("params", postgresql.JSONB(), server_default=sa.text("'{}'::jsonb"), nullable=False),
        sa.Column("params_key", sa.String(length=500), nullable=False),
        sa.Column("pin_kind", sa.String(length=20), nullable=True),
        sa.Column("pin_value", sa.String(length=100), nullable=True),
        sa.Column("read_id", sa.String(length=40), nullable=False),
        sa.Column("page", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("dataset_version", sa.String(length=100), nullable=True),
        sa.Column("methodology_version", sa.String(length=60), nullable=True),
        sa.Column("etag", sa.String(length=200), nullable=True),
        sa.Column("response_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("header_note", sa.Text(), nullable=True),
        sa.Column("checksum", sa.String(length=64), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=False),
        sa.Column("request_id", sa.String(length=100), nullable=True),
        sa.Column("unavailable_reason", sa.String(length=60), nullable=True),
        sa.Column("stale", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("degraded", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("mode", sa.String(length=20), nullable=False),
        sa.Column("ingestion_id", sa.String(length=40), sa.ForeignKey("ingestion.id"), nullable=False),
        sa.Column("fetched_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(_in(NEW_MODES), name="ck_credibl_response_mode"),
    )
    op.create_index("ix_credibl_response_lookup", "credibl_response", ["source_id", "path", "params_key", "fetched_at"])
    op.create_index("ix_credibl_response_dataset", "credibl_response", ["source_id", "dataset_version"])

    op.create_table(
        "credibl_figure",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("ingestion_id", sa.String(length=40), sa.ForeignKey("ingestion.id"), nullable=False),
        sa.Column("path", sa.String(length=300), nullable=False),
        sa.Column("subject", sa.String(length=100), nullable=True),
        sa.Column("field", sa.String(length=80), nullable=False),
        sa.Column("value_num", sa.Numeric(), nullable=True),
        sa.Column("value_text", sa.Text(), nullable=True),
        sa.Column("unit", sa.String(length=40), nullable=True),
        sa.Column("currency", sa.String(length=10), nullable=True),
        sa.Column("per", sa.String(length=40), nullable=True),
        sa.Column("method", sa.String(length=20), nullable=True),
        sa.Column("confidence", sa.String(length=40), nullable=True),
        sa.Column("missing_reason", sa.String(length=60), nullable=True),
        sa.Column("unavailable_reason", sa.String(length=60), nullable=True),
        sa.Column("stale", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("source_id", sa.String(length=60), nullable=True),
        sa.Column("source_release", sa.String(length=60), nullable=True),
        sa.Column("source_as_of", sa.String(length=40), nullable=True),
        sa.Column("licence", sa.String(length=40), nullable=True),
        sa.Column("display", sa.String(length=30), nullable=True),
        sa.Column("attribution", sa.Text(), nullable=True),
        sa.CheckConstraint("value_text IS NOT NULL OR missing_reason IS NOT NULL OR unavailable_reason IS NOT NULL", name="ck_credibl_figure_reason"),
        sa.CheckConstraint("value_num IS NULL OR value_text IS NOT NULL", name="ck_credibl_figure_text"),
    )
    op.create_index("ix_credibl_figure_ingestion", "credibl_figure", ["ingestion_id"])
    op.create_index("ix_credibl_figure_subject", "credibl_figure", ["subject", "field"])

    # One source row per Credibl product plus the platform health row. Disabled, with no commodity link and no run: nothing is polled
    # until a mode and the product's switch are on. The provider marker is what keeps them out of the source list while the mode is off.
    for sid, name, hours in SOURCES:
        op.execute(sa.text(
            "INSERT INTO source (id, name, mode, enabled, policy_hours, provider) VALUES (:id, :name, 'sample', false, :hours, 'credibl') ON CONFLICT (id) DO NOTHING"
        ).bindparams(id=sid, name=name, hours=hours))


def downgrade() -> None:
    op.execute("DELETE FROM source WHERE provider = 'credibl' AND id NOT IN (SELECT source_id FROM ingestion) AND id NOT IN (SELECT source_id FROM credibl_response)")
    op.drop_index("ix_credibl_figure_subject", table_name="credibl_figure")
    op.drop_index("ix_credibl_figure_ingestion", table_name="credibl_figure")
    op.drop_table("credibl_figure")
    op.drop_index("ix_credibl_response_dataset", table_name="credibl_response")
    op.drop_index("ix_credibl_response_lookup", table_name="credibl_response")
    op.drop_table("credibl_response")
    # rows collected in the new mode cannot satisfy the old constraint: they go back to the nearest old label, never to live
    for table, _ in MODE_CHECKS:
        op.execute(sa.text(f"UPDATE {table} SET mode = 'simulated' WHERE mode = 'sample'"))
    op.drop_column("source", "provider")
    _swap_mode_checks(OLD_MODES)
