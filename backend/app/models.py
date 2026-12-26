"""Database schema. Mirrors the entities used by the nine screens.

Rules enforced in the database, not only in the API:
- an assumption cannot be decided by the person who proposed it (maker-checker);
- at most one proposed-or-approved assumption per alert;
- at most one published and one draft version per rule;
- an action points at an assessment snapshot that exists;
- audit events cannot be updated or deleted (trigger, see the first migration).
"""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey, ForeignKeyConstraint, Index, LargeBinary,
    Integer, Numeric, String, Text, UniqueConstraint, text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

COMMODITIES = ("tungsten",)
MODES = ("live", "replay", "simulated", "sample")
LEVELS = ("low", "medium", "high")
SEVERITIES = ("low", "medium", "high", "critical")
ASSESSMENT_STATUSES = ("unassessed", "partial", "complete", "awaiting_validation")
DISPOSITIONS = ("new", "confirmed", "monitor", "dismissed")
NODE_KINDS = ("origin", "supplier", "plant", "product")
RUN_STATUSES = ("ok", "partial", "failed")
QUARANTINE_STATUSES = ("quarantined", "replay_requested", "resolved")
OPTION_TYPES = ("sourcing", "inventory", "logistics")
QUALIFICATIONS = ("qualified", "unknown", "expired")
SPEC_FITS = ("meets", "partial", "unknown")
ASSUMPTION_STATUSES = ("proposed", "approved", "rejected", "superseded")
ACTION_STATUSES = ("open", "in_progress", "review", "done")
RULE_STATUSES = ("draft", "published", "superseded")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def _check(column: str, values: tuple[str, ...], name: str) -> CheckConstraint:
    return CheckConstraint(_in(column, values), name=name)


TS = DateTime(timezone=True)


class Base(DeclarativeBase):
    pass


# ---- Reference data ----


class Country(Base):
    __tablename__ = "country"
    code: Mapped[str] = mapped_column(String(8), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)


class CountryAlias(Base):
    __tablename__ = "country_alias"
    alias: Mapped[str] = mapped_column(String(100), primary_key=True)
    country_code: Mapped[str] = mapped_column(ForeignKey("country.code"))


class CommodityForm(Base):
    __tablename__ = "commodity_form"
    __table_args__ = (UniqueConstraint("commodity", "form"), _check("commodity", COMMODITIES, "ck_commodity_form_commodity"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    commodity: Mapped[str] = mapped_column(String(20))
    form: Mapped[str] = mapped_column(String(100))
    note: Mapped[str] = mapped_column(Text, server_default=text("''"))


class UnitConversion(Base):
    """Dated conversion factors. New rows are added; old rows are never overwritten."""

    __tablename__ = "unit_conversion"
    __table_args__ = (
        UniqueConstraint("from_unit", "to_unit", "effective_from"),
        CheckConstraint("factor > 0", name="ck_unit_conversion_factor"),
    )
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    from_unit: Mapped[str] = mapped_column(String(60))
    to_unit: Mapped[str] = mapped_column(String(60))
    factor: Mapped[Decimal] = mapped_column(Numeric(18, 8))
    effective_from: Mapped[date] = mapped_column(Date)
    source: Mapped[str] = mapped_column(String(200))


# ---- Sources and pipeline ----


class Source(Base):
    __tablename__ = "source"
    __table_args__ = (_check("mode", MODES, "ck_source_mode"), CheckConstraint("policy_hours > 0", name="ck_source_policy"))
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    mode: Mapped[str] = mapped_column(String(20))
    enabled: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    last_attempt: Mapped[datetime | None] = mapped_column(TS)
    last_usable: Mapped[datetime | None] = mapped_column(TS)
    policy_hours: Mapped[int] = mapped_column(Integer)
    last_error: Mapped[str | None] = mapped_column(Text)
    # Who supplies the data, when it is an external provider ("credibl"). Null for our own feeds. A marker, never a name match.
    provider: Mapped[str | None] = mapped_column(String(40))


class SourceCommodity(Base):
    __tablename__ = "source_commodity"
    __table_args__ = (_check("commodity", COMMODITIES, "ck_source_commodity_commodity"),)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id", ondelete="CASCADE"), primary_key=True)
    commodity: Mapped[str] = mapped_column(String(20), primary_key=True)


class IngestionRun(Base):
    __tablename__ = "ingestion_run"
    __table_args__ = (
        _check("status", RUN_STATUSES, "ck_ingestion_run_status"),
        CheckConstraint("accepted >= 0 AND duplicate >= 0 AND quarantined >= 0", name="ck_ingestion_run_counts"),
        Index("ix_ingestion_run_source_started", "source_id", "started_at"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    started_at: Mapped[datetime] = mapped_column(TS)
    status: Mapped[str] = mapped_column(String(20))
    accepted: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    duplicate: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    quarantined: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    note: Mapped[str] = mapped_column(Text, server_default=text("''"))


class Evidence(Base):
    """Pointer to the preserved original payload. The bytes live in object or file storage."""

    __tablename__ = "evidence"
    __table_args__ = (_check("mode", MODES, "ck_evidence_mode"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    source: Mapped[str] = mapped_column(String(200))
    object_key: Mapped[str] = mapped_column(String(500), unique=True)
    sha256: Mapped[str] = mapped_column(String(64))
    published_at: Mapped[datetime] = mapped_column(TS)
    ingested_at: Mapped[datetime] = mapped_column(TS)
    mode: Mapped[str] = mapped_column(String(20))
    scenario_run: Mapped[str | None] = mapped_column(String(100))


class QuarantineItem(Base):
    __tablename__ = "quarantine_item"
    __table_args__ = (_check("status", QUARANTINE_STATUSES, "ck_quarantine_status"), Index("ix_quarantine_status", "status"))
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    run_id: Mapped[str] = mapped_column(String(60))  # an ingestion run or an import
    received_at: Mapped[datetime] = mapped_column(TS)
    reason: Mapped[str] = mapped_column(Text)
    source_row: Mapped[str] = mapped_column(String(200))
    object_key: Mapped[str] = mapped_column(String(500))
    field: Mapped[str] = mapped_column(String(100), server_default=text("''"))
    bad_value: Mapped[str] = mapped_column(Text, server_default=text("''"))
    status: Mapped[str] = mapped_column(String(30), server_default=text("'quarantined'"))
    correction: Mapped[str | None] = mapped_column(Text)
    ingestion_id: Mapped[str | None] = mapped_column(ForeignKey("ingestion.id"))
    record_json: Mapped[str | None] = mapped_column(Text)  # the record as received, so a replay can correct and reprocess it


class DeadLetter(Base):
    __tablename__ = "dead_letter"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    received_at: Mapped[datetime] = mapped_column(TS)
    reason: Mapped[str] = mapped_column(Text)
    object_key: Mapped[str] = mapped_column(String(500))
    attempts: Mapped[int] = mapped_column(Integer)


class ImportRecord(Base):
    """A committed file import. The same file for the same dataset can only be committed once."""

    __tablename__ = "import_record"
    __table_args__ = (UniqueConstraint("dataset", "checksum"), UniqueConstraint("dataset", "version"))
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    dataset: Mapped[str] = mapped_column(String(40))
    version: Mapped[int] = mapped_column(Integer)
    rows: Mapped[int] = mapped_column(Integer)
    rejected: Mapped[int] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(64))
    committed_by: Mapped[str] = mapped_column(String(200))
    committed_at: Mapped[datetime] = mapped_column(TS)
    applied: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))  # rows written to business tables
    content: Mapped[str | None] = mapped_column(Text)  # original file, kept until object storage is in place


# ---- Risk rules ----


class Rule(Base):
    __tablename__ = "rule"
    __table_args__ = (_check("commodity", COMMODITIES, "ck_rule_commodity"),)
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    commodity: Mapped[str] = mapped_column(String(20))


class RuleVersion(Base):
    __tablename__ = "rule_version"
    __table_args__ = (
        _check("status", RULE_STATUSES, "ck_rule_version_status"),
        Index("uq_rule_one_published", "rule_id", unique=True, postgresql_where=text("status = 'published'")),
        Index("uq_rule_one_draft", "rule_id", unique=True, postgresql_where=text("status = 'draft'")),
    )
    rule_id: Mapped[str] = mapped_column(ForeignKey("rule.id"), primary_key=True)
    v: Mapped[str] = mapped_column(String(20), primary_key=True)
    status: Mapped[str] = mapped_column(String(20))
    thresholds: Mapped[list] = mapped_column(JSONB)
    created_by: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(TS)
    published_by: Mapped[str | None] = mapped_column(String(200))
    published_at: Mapped[datetime | None] = mapped_column(TS)


# ---- Supplier network ----


class Node(Base):
    __tablename__ = "node"
    __table_args__ = (
        _check("commodity", COMMODITIES, "ck_node_commodity"),
        _check("kind", NODE_KINDS, "ck_node_kind"),
        Index("ix_node_commodity", "commodity"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    commodity: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20))
    tier: Mapped[str | None] = mapped_column(String(20))
    country: Mapped[str] = mapped_column(String(100))
    site: Mapped[str | None] = mapped_column(String(200))


class SupplyEdge(Base):
    """Directed link from an upstream node to a downstream node. Confidence and dates live on the link."""

    __tablename__ = "supply_edge"
    __table_args__ = (
        _check("confidence", LEVELS, "ck_supply_edge_confidence"),
        CheckConstraint("from_node <> to_node", name="ck_supply_edge_not_self"),
        CheckConstraint("effective_to IS NULL OR effective_to >= effective_from", name="ck_supply_edge_dates"),
        UniqueConstraint("from_node", "to_node", "material", "effective_from", name="uq_supply_edge_identity"),
        Index("ix_supply_edge_from", "from_node"),
        Index("ix_supply_edge_to", "to_node"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    from_node: Mapped[str] = mapped_column(ForeignKey("node.id"))
    to_node: Mapped[str] = mapped_column(ForeignKey("node.id"))
    material: Mapped[str] = mapped_column(String(200))
    source: Mapped[str] = mapped_column(String(200))
    confidence: Mapped[str] = mapped_column(String(20))
    effective_from: Mapped[date] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date)
    uncertain: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    note: Mapped[str | None] = mapped_column(Text)


# ---- Alerts, assessments, responses ----


class Alert(Base):
    __tablename__ = "alert"
    __table_args__ = (
        _check("commodity", COMMODITIES, "ck_alert_commodity"),
        _check("severity", SEVERITIES, "ck_alert_severity"),
        _check("confidence", LEVELS, "ck_alert_confidence"),
        _check("mode", MODES, "ck_alert_mode"),
        _check("assessment_status", ASSESSMENT_STATUSES, "ck_alert_assessment_status"),
        _check("disposition", DISPOSITIONS, "ck_alert_disposition"),
        ForeignKeyConstraint(["rule_id", "rule_v"], ["rule_version.rule_id", "rule_version.v"]),
        Index("ix_alert_commodity_observed", "commodity", "observed_at"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    commodity: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(300))
    summary: Mapped[str] = mapped_column(Text)
    location: Mapped[str] = mapped_column(String(200))
    severity: Mapped[str] = mapped_column(String(20))  # kept separate from confidence
    confidence: Mapped[str] = mapped_column(String(20))
    observed_at: Mapped[datetime] = mapped_column(TS)
    mode: Mapped[str] = mapped_column(String(20))
    scenario_run: Mapped[str | None] = mapped_column(String(100))
    assessment_status: Mapped[str] = mapped_column(String(30))
    disposition: Mapped[str] = mapped_column(String(20), server_default=text("'new'"))
    rule_id: Mapped[str] = mapped_column(String(20))
    rule_v: Mapped[str] = mapped_column(String(20))
    rule_inputs: Mapped[list] = mapped_column(JSONB)
    evidence_id: Mapped[str] = mapped_column(ForeignKey("evidence.id"))


class AlertExposedNode(Base):
    """Nodes matched to an alert. A match is a candidate exposure, not proof of interruption."""

    __tablename__ = "alert_exposed_node"
    alert_id: Mapped[str] = mapped_column(ForeignKey("alert.id", ondelete="CASCADE"), primary_key=True)
    node_id: Mapped[str] = mapped_column(ForeignKey("node.id"), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, server_default=text("0"))


class ResponseOption(Base):
    __tablename__ = "response_option"
    __table_args__ = (
        _check("type", OPTION_TYPES, "ck_response_option_type"),
        _check("qualification", QUALIFICATIONS, "ck_response_option_qualification"),
        _check("spec_fit", SPEC_FITS, "ck_response_option_spec_fit"),
        CheckConstraint("lead_time_days >= 0", name="ck_response_option_lead"),
        CheckConstraint("unit_price IS NULL OR unit_price >= 0", name="ck_response_option_price"),
        Index("ix_response_option_alert", "alert_id"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    alert_id: Mapped[str] = mapped_column(ForeignKey("alert.id"))
    type: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(200))
    qualification: Mapped[str] = mapped_column(String(20))
    spec_fit: Mapped[str] = mapped_column(String(20))
    capacity: Mapped[str] = mapped_column(String(200))
    unit_price: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    quantity_available: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    lead_time_days: Mapped[int] = mapped_column(Integer)
    quote_valid_until: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str] = mapped_column(Text, server_default=text("''"))


class OptionShortlist(Base):
    """Options an analyst or manager has shortlisted. Shared, not per user."""

    __tablename__ = "option_shortlist"
    option_id: Mapped[str] = mapped_column(ForeignKey("response_option.id", ondelete="CASCADE"), primary_key=True)
    shortlisted_by_id: Mapped[str] = mapped_column(String(100))
    shortlisted_by_name: Mapped[str] = mapped_column(String(200))
    shortlisted_at: Mapped[datetime] = mapped_column(TS)


class Assumption(Base):
    __tablename__ = "assumption"
    __table_args__ = (
        _check("status", ASSUMPTION_STATUSES, "ck_assumption_status"),
        CheckConstraint("affected_share_pct >= 0 AND affected_share_pct <= 100", name="ck_assumption_share"),
        CheckConstraint("decided_by_id IS NULL OR decided_by_id <> proposed_by_id", name="ck_assumption_maker_checker"),
        Index("uq_assumption_one_active", "alert_id", unique=True, postgresql_where=text("status IN ('proposed', 'approved')")),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    alert_id: Mapped[str] = mapped_column(ForeignKey("alert.id"))
    affected_share_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    basis: Mapped[str] = mapped_column(Text)
    proposed_by_id: Mapped[str] = mapped_column(String(100))
    proposed_by_name: Mapped[str] = mapped_column(String(200))
    proposed_at: Mapped[datetime] = mapped_column(TS)
    status: Mapped[str] = mapped_column(String(20))
    decided_by_id: Mapped[str | None] = mapped_column(String(100))
    decided_by_name: Mapped[str | None] = mapped_column(String(200))
    decided_at: Mapped[datetime | None] = mapped_column(TS)
    decision_note: Mapped[str | None] = mapped_column(Text)


class Assessment(Base):
    """One immutable snapshot per version. A new approval creates a new row; old rows are never rewritten."""

    __tablename__ = "assessment"
    __table_args__ = (CheckConstraint("version >= 1", name="ck_assessment_version"),)
    alert_id: Mapped[str] = mapped_column(ForeignKey("alert.id"), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(TS)
    note: Mapped[str] = mapped_column(Text)
    calc_version: Mapped[str] = mapped_column(String(40))
    assumption_id: Mapped[str | None] = mapped_column(ForeignKey("assumption.id"))
    exposed_value: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    exposed_unit: Mapped[str] = mapped_column(String(40))
    exposed_horizon: Mapped[str] = mapped_column(String(40))
    reference_option_id: Mapped[str] = mapped_column(ForeignKey("response_option.id"))
    inputs: Mapped[dict] = mapped_column(JSONB)  # input snapshot: stock, demand, prices, units, dates
    paths: Mapped[list] = mapped_column(JSONB)  # exposure paths and their classification
    missing: Mapped[list] = mapped_column(JSONB)  # inputs that were not available


class Action(Base):
    __tablename__ = "action"
    __table_args__ = (
        _check("commodity", COMMODITIES, "ck_action_commodity"),
        _check("status", ACTION_STATUSES, "ck_action_status"),
        _check("assumption_status", ASSUMPTION_STATUSES + ("none",), "ck_action_assumption_status"),
        ForeignKeyConstraint(["alert_id", "assessment_version"], ["assessment.alert_id", "assessment.version"]),
        Index("ix_action_commodity_status", "commodity", "status"),
        Index("ix_action_owner", "owner_id"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    alert_id: Mapped[str] = mapped_column(String(40))
    commodity: Mapped[str] = mapped_column(String(20))
    option_id: Mapped[str] = mapped_column(ForeignKey("response_option.id"))
    owner_id: Mapped[str] = mapped_column(String(100))
    owner_name: Mapped[str] = mapped_column(String(200))
    target_date: Mapped[date] = mapped_column(Date)
    rationale: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), server_default=text("'open'"))
    created_at: Mapped[datetime] = mapped_column(TS)
    created_by: Mapped[str] = mapped_column(String(200))
    assessment_version: Mapped[int] = mapped_column(Integer)  # the snapshot the decision was made on
    assumption_status: Mapped[str] = mapped_column(String(20))


class ActionStatusHistory(Base):
    __tablename__ = "action_status_history"
    __table_args__ = (
        _check("to_status", ACTION_STATUSES, "ck_action_history_to"),
        CheckConstraint(f"from_status IS NULL OR {_in('from_status', ACTION_STATUSES)}", name="ck_action_history_from"),
        Index("ix_action_history_action", "action_id", "at"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    action_id: Mapped[str] = mapped_column(ForeignKey("action.id", ondelete="CASCADE"))
    at: Mapped[datetime] = mapped_column(TS)
    actor: Mapped[str] = mapped_column(String(200))
    from_status: Mapped[str | None] = mapped_column(String(20))
    to_status: Mapped[str] = mapped_column(String(20))
    note: Mapped[str] = mapped_column(Text, server_default=text("''"))


class AuditEvent(Base):
    """Append-only. A trigger rejects UPDATE and DELETE."""

    __tablename__ = "audit_event"
    __table_args__ = (Index("ix_audit_ref", "ref"), Index("ix_audit_at", "at"))
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(TS)
    actor: Mapped[str] = mapped_column(String(200))
    event: Mapped[str] = mapped_column(String(100))
    ref: Mapped[str] = mapped_column(String(100))
    detail: Mapped[str] = mapped_column(Text, server_default=text("''"))


class AuditChain(Base):
    """The Audit log screen. Append-only: a trigger rejects UPDATE and DELETE, and the app role has neither privilege.

    This is separate from audit_event, which is the operational log the rest of the API already writes.
    """

    __tablename__ = "audit_chain"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    at: Mapped[str] = mapped_column(String(64))
    by_user: Mapped[str] = mapped_column(String(200))
    area: Mapped[str] = mapped_column(String(80))
    action: Mapped[str] = mapped_column(Text)
    detail: Mapped[str] = mapped_column(Text)
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))
    client_id: Mapped[str | None] = mapped_column(String(80), unique=True)


# ---- Simulator ----


class SimRun(Base):
    """A simulator run. At most one run can be running or paused at a time."""

    __tablename__ = "sim_run"
    __table_args__ = (
        _check("status", ("running", "paused", "ended"), "ck_sim_run_status"),
        CheckConstraint("offset_hours >= 0 AND emitted >= 0", name="ck_sim_run_counts"),
        CheckConstraint("(status = 'ended') = (active_slot IS NULL)", name="ck_sim_run_slot"),
        UniqueConstraint("active_slot", name="uq_sim_one_active_run"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    scenario_id: Mapped[str] = mapped_column(String(40))
    seed: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20))
    active_slot: Mapped[int | None] = mapped_column(Integer)  # 1 while running or paused, NULL once ended
    offset_hours: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    emitted: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    started_at: Mapped[datetime] = mapped_column(TS)
    started_by: Mapped[str] = mapped_column(String(200))
    ended_at: Mapped[datetime | None] = mapped_column(TS)


class SimLog(Base):
    __tablename__ = "sim_log"
    __table_args__ = (Index("ix_sim_log_run", "run_id", "id"),)
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("sim_run.id", ondelete="CASCADE"))
    at: Mapped[datetime] = mapped_column(TS)  # virtual time
    text: Mapped[str] = mapped_column(Text)


# ---- Ingestion ----


class Ingestion(Base):
    """One collected payload. The same bytes from the same source are collected only once."""

    __tablename__ = "ingestion"
    __table_args__ = (
        UniqueConstraint("source_id", "sha256", name="uq_ingestion_source_sha"),
        _check("status", ("received", "processed", "failed"), "ck_ingestion_status"),
        _check("mode", MODES, "ck_ingestion_mode"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    received_at: Mapped[datetime] = mapped_column(TS)
    evidence_id: Mapped[str] = mapped_column(ForeignKey("evidence.id"))
    object_key: Mapped[str] = mapped_column(String(500))
    sha256: Mapped[str] = mapped_column(String(64))
    mode: Mapped[str] = mapped_column(String(20))
    scenario_run: Mapped[str | None] = mapped_column(String(100))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'received'"))
    records: Mapped[int | None] = mapped_column(Integer)
    mapping_version: Mapped[str | None] = mapped_column(String(60))
    error: Mapped[str | None] = mapped_column(Text)


class Outbox(Base):
    """Messages written in the same transaction as the change that caused them. The worker consumes them."""

    __tablename__ = "outbox"
    __table_args__ = (
        _check("status", ("pending", "done", "dead"), "ck_outbox_status"),
        Index("ix_outbox_ready", "status", "available_at"),
        UniqueConstraint("topic", "key", name="uq_outbox_topic_key"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    topic: Mapped[str] = mapped_column(String(60))
    key: Mapped[str] = mapped_column(String(100))  # idempotency key: one message per ingestion or replay
    payload: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(TS)
    available_at: Mapped[datetime] = mapped_column(TS)
    attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'pending'"))
    last_error: Mapped[str | None] = mapped_column(Text)
    processed_at: Mapped[datetime | None] = mapped_column(TS)


class Observation(Base):
    """A validated, normalised record from a source. Raw evidence stays in storage."""

    __tablename__ = "observation"
    __table_args__ = (
        UniqueConstraint("source_id", "record_id", name="uq_observation_source_record"),
        _check("commodity", COMMODITIES, "ck_observation_commodity"),
        _check("mode", MODES, "ck_observation_mode"),
        _check("outcome", ("alert_raised", "merged", "no_rule_match", "below_threshold", "late"), "ck_observation_outcome"),
        CheckConstraint("confidence_pct >= 0 AND confidence_pct <= 100", name="ck_observation_confidence"),
        CheckConstraint("staleness_flag IS NULL OR staleness_flag IN ('fresh', 'stale', 'unknown')", name="ck_observation_staleness"),
        CheckConstraint("completeness_flag IS NULL OR completeness_flag IN ('complete', 'partial', 'estimated', 'absent')", name="ck_observation_completeness"),
        Index("ix_observation_lookup", "source_id", "country", "kind", "published_at"),
    )
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    ingestion_id: Mapped[str] = mapped_column(ForeignKey("ingestion.id"))
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    record_id: Mapped[str] = mapped_column(String(100))
    record_sha256: Mapped[str] = mapped_column(String(64))
    commodity: Mapped[str] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(20))  # policy, logistics, price
    event_type: Mapped[str] = mapped_column(String(60))
    country: Mapped[str] = mapped_column(String(100))
    value: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))  # delay days, price change %
    headline: Mapped[str] = mapped_column(Text)
    published_at: Mapped[datetime] = mapped_column(TS)
    confidence_pct: Mapped[int] = mapped_column(Integer)
    mode: Mapped[str] = mapped_column(String(20))
    scenario_run: Mapped[str | None] = mapped_column(String(100))
    mapping_version: Mapped[str] = mapped_column(String(60))
    ingested_at: Mapped[datetime] = mapped_column(TS)
    outcome: Mapped[str] = mapped_column(String(30))
    alert_id: Mapped[str | None] = mapped_column(ForeignKey("alert.id"))
    # Provenance from external data providers (Credibl). Null for records that carry none.
    origin_source: Mapped[str | None] = mapped_column(String(200))  # the upstream source Credibl names (USGS, PortWatch, ...)
    licence_class: Mapped[str | None] = mapped_column(String(40))
    attribution_text: Mapped[str | None] = mapped_column(Text)
    source_refreshed_at: Mapped[datetime | None] = mapped_column(TS)
    staleness_flag: Mapped[str | None] = mapped_column(String(20))
    completeness_flag: Mapped[str | None] = mapped_column(String(20))


# ---- Credibl (the data supplier): every answer kept with what answered it, and the figures read from it ----


class CreditblResponse(Base):
    """One answer (one page of one read) from Credibl: what was asked, which version answered, and where the original bytes are."""

    __tablename__ = "credibl_response"
    __table_args__ = (
        _check("mode", MODES, "ck_credibl_response_mode"),
        Index("ix_credibl_response_lookup", "source_id", "path", "params_key", "fetched_at"),
        Index("ix_credibl_response_dataset", "source_id", "dataset_version"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id"))
    product: Mapped[str] = mapped_column(String(40))
    path: Mapped[str] = mapped_column(String(300))
    params: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    params_key: Mapped[str] = mapped_column(String(500))  # the parameters in a fixed order, so the same question always has the same key
    pin_kind: Mapped[str | None] = mapped_column(String(20))  # version, dataset_version, release or as_of when the read was pinned
    pin_value: Mapped[str | None] = mapped_column(String(100))
    read_id: Mapped[str] = mapped_column(String(40))  # the pages of one read share it
    page: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    dataset_version: Mapped[str | None] = mapped_column(String(100))
    methodology_version: Mapped[str | None] = mapped_column(String(60))
    etag: Mapped[str | None] = mapped_column(String(200))
    response_date: Mapped[datetime | None] = mapped_column(TS)  # the HTTP Date header, or empty when the answer carried none
    header_note: Mapped[str | None] = mapped_column(Text)  # says so when ETag or Date is not the supplier's own (saved answers carry no headers)
    checksum: Mapped[str] = mapped_column(String(64))
    status_code: Mapped[int] = mapped_column(Integer)
    request_id: Mapped[str | None] = mapped_column(String(100))
    unavailable_reason: Mapped[str | None] = mapped_column(String(60))
    stale: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    degraded: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    mode: Mapped[str] = mapped_column(String(20))
    ingestion_id: Mapped[str] = mapped_column(ForeignKey("ingestion.id"))
    fetched_at: Mapped[datetime] = mapped_column(TS)
    last_checked_at: Mapped[datetime] = mapped_column(TS)


class CreditblFigure(Base):
    """One figure read from an answer. A missing figure has no value and says why; it is never 0."""

    __tablename__ = "credibl_figure"
    __table_args__ = (
        CheckConstraint("value_text IS NOT NULL OR missing_reason IS NOT NULL OR unavailable_reason IS NOT NULL", name="ck_credibl_figure_reason"),
        CheckConstraint("value_num IS NULL OR value_text IS NOT NULL", name="ck_credibl_figure_text"),
        Index("ix_credibl_figure_ingestion", "ingestion_id"),
        Index("ix_credibl_figure_subject", "subject", "field"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    ingestion_id: Mapped[str] = mapped_column(ForeignKey("ingestion.id"))
    path: Mapped[str] = mapped_column(String(300))  # where in the answer the figure sits, for example /data/0/mined
    subject: Mapped[str | None] = mapped_column(String(100))  # the country, site, series or form the figure belongs to
    field: Mapped[str] = mapped_column(String(80))
    value_num: Mapped[Decimal | None] = mapped_column(Numeric)  # exact: no rounding, no float
    value_text: Mapped[str | None] = mapped_column(Text)  # the text as sent ("0.000" keeps its scale); null only when the figure is missing
    unit: Mapped[str | None] = mapped_column(String(40))
    currency: Mapped[str | None] = mapped_column(String(10))
    per: Mapped[str | None] = mapped_column(String(40))
    method: Mapped[str | None] = mapped_column(String(20))
    confidence: Mapped[str | None] = mapped_column(String(40))
    missing_reason: Mapped[str | None] = mapped_column(String(60))
    unavailable_reason: Mapped[str | None] = mapped_column(String(60))  # the answer's own reason, when the whole answer is empty
    stale: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    source_id: Mapped[str | None] = mapped_column(String(60))
    source_release: Mapped[str | None] = mapped_column(String(60))
    source_as_of: Mapped[str | None] = mapped_column(String(40))
    licence: Mapped[str | None] = mapped_column(String(40))
    display: Mapped[str | None] = mapped_column(String(30))
    attribution: Mapped[str | None] = mapped_column(Text)


# ---- People ----


class Person(Base):
    """People who can be named as action owners. Filled when someone signs in; demo rows come from the seed."""

    __tablename__ = "person"
    __table_args__ = (_check("source", ("login", "demo"), "ck_person_source"),)
    id: Mapped[str] = mapped_column(String(100), primary_key=True)  # the token subject, or a demo id
    name: Mapped[str] = mapped_column(String(200))
    roles: Mapped[list] = mapped_column(JSONB)
    source: Mapped[str] = mapped_column(String(10))
    last_seen: Mapped[datetime | None] = mapped_column(TS)


# ---- Sprint 1: what the prototype kept in the browser now lives here ----


class AppDoc(Base):
    """A shared settings document (scoring settings, quotes, readiness). One row per key; ``version`` guards against overwriting."""

    __tablename__ = "app_doc"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSONB)
    version: Mapped[int] = mapped_column(Integer, server_default=text("1"))
    updated_at: Mapped[datetime] = mapped_column(TS)
    updated_by: Mapped[str] = mapped_column(String(200))


class UserDoc(Base):
    """A document that belongs to one user: their requirement, selected suppliers, weightings and scenario."""

    __tablename__ = "user_doc"
    user_id: Mapped[str] = mapped_column(String(100), primary_key=True)
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(TS)


class QuoteFile(Base):
    """The original quote file exactly as uploaded, with its checksum. Append-only: a trigger rejects UPDATE and DELETE."""

    __tablename__ = "quote_file"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    file_name: Mapped[str] = mapped_column(String(300))
    sha256: Mapped[str] = mapped_column(String(64))
    size_bytes: Mapped[int] = mapped_column(Integer)
    content: Mapped[bytes] = mapped_column(LargeBinary)
    mapping_version: Mapped[str] = mapped_column(String(60))
    accepted: Mapped[int] = mapped_column(Integer)
    rejected: Mapped[int] = mapped_column(Integer)
    uploaded_by: Mapped[str] = mapped_column(String(200))
    uploaded_at: Mapped[datetime] = mapped_column(TS)
    media_type: Mapped[str] = mapped_column(String(120), default="text/csv", server_default=text("'text/csv'"))
    rows: Mapped[list | None] = mapped_column(JSONB, nullable=True)


class DecisionState(Base):
    """The one decision in progress: recommendation, rationale and second-person review. Shared, so a different user can review it."""

    __tablename__ = "decision_state"
    __table_args__ = (CheckConstraint("id = 1", name="ck_decision_state_single"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    draft: Mapped[dict] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(TS)


class IssuedPack(Base):
    """An issued decision pack. Append-only: a trigger rejects UPDATE and DELETE, so an issued version never changes."""

    __tablename__ = "issued_pack"
    version: Mapped[int] = mapped_column(Integer, primary_key=True)
    issued_at: Mapped[datetime] = mapped_column(TS)
    issued_by: Mapped[str] = mapped_column(String(200))
    reviewed_by: Mapped[str] = mapped_column(String(200))
    data: Mapped[dict] = mapped_column(JSONB)


# ---- Access: customers, entitlements and users (PF-04). Separate from person (action owners). ----


ACCESS_ROLES = ("viewer", "analyst", "manager", "steward", "admin")


class Customer(Base):
    """A tenant. Entitled commodities live on customer_commodity, not on this row."""

    __tablename__ = "customer"
    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))


class CustomerCommodity(Base):
    __tablename__ = "customer_commodity"
    customer_id: Mapped[str] = mapped_column(ForeignKey("customer.id"), primary_key=True)
    commodity: Mapped[str] = mapped_column(String(40), primary_key=True)


class AppUser(Base):
    """A user of the application: role and commodity scope inside their customer's entitlement.

    scope NULL means every commodity the customer is entitled to. This is not the person table,
    which only names action owners from sign-in.
    """

    __tablename__ = "app_user"
    __table_args__ = (
        _check("role", ACCESS_ROLES, "ck_app_user_role"),
        Index("ix_app_user_customer", "customer_id"),
    )
    username: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(20))
    customer_id: Mapped[str] = mapped_column(ForeignKey("customer.id"))
    scope: Mapped[list[str] | None] = mapped_column(ARRAY(String(40)), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    invited: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    changed_at: Mapped[datetime | None] = mapped_column(TS)


class SupplierMatch(Base):
    """A Credibl C-09 candidate for one of our suppliers, and what was decided about it. Sanctions stay a flag: nothing here removes a supplier."""

    __tablename__ = "supplier_match"
    __table_args__ = (
        CheckConstraint("state IN ('confirmed_identifier', 'needs_review', 'confirmed_by_person', 'rejected')", name="ck_supplier_match_state"),
        UniqueConstraint("supplier_id", "entity_id", name="uq_supplier_match_pair"),
        Index("ix_supplier_match_state", "state"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    supplier_id: Mapped[str] = mapped_column(String(60))
    entity_id: Mapped[str] = mapped_column(String(120))
    entity_name: Mapped[str] = mapped_column(String(300))
    entity_country: Mapped[str | None] = mapped_column(String(10))
    state: Mapped[str] = mapped_column(String(30))
    basis: Mapped[str | None] = mapped_column(String(40))
    score: Mapped[str | None] = mapped_column(String(10))
    screening: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))  # the candidate's own screening block, as Credibl gave it
    dataset_version: Mapped[str | None] = mapped_column(String(100))
    checked_by: Mapped[str] = mapped_column(String(200))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    decided_by: Mapped[str | None] = mapped_column(String(200))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reason: Mapped[str | None] = mapped_column(Text)


class SupplierScreening(Base):
    """The screening of the name and identifiers we sent for a supplier (Credibl's query_screening). It updates on each check."""

    __tablename__ = "supplier_screening"
    supplier_id: Mapped[str] = mapped_column(String(60), primary_key=True)
    screening: Mapped[dict] = mapped_column(JSONB)
    dataset_version: Mapped[str | None] = mapped_column(String(100))
    checked_by: Mapped[str] = mapped_column(String(200))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class HitReview(Base):
    """A person's decision on a list entry Credibl scored as a possible match for one of its companies (a name at 0.85 or more).

    Confirm: this company is the listed party. Reject: it is not. The company stays in every list either way (a flag, never a removal).
    """

    __tablename__ = "hit_review"
    __table_args__ = (
        CheckConstraint("state IN ('confirmed_by_person', 'rejected')", name="ck_hit_review_state"),
        UniqueConstraint("entity_id", "designation_key", name="uq_hit_review_pair"),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    entity_id: Mapped[str] = mapped_column(String(120))
    designation_key: Mapped[str] = mapped_column(String(200))
    list_id: Mapped[str | None] = mapped_column(String(60))
    state: Mapped[str] = mapped_column(String(30))
    reason: Mapped[str] = mapped_column(Text)
    decided_by: Mapped[str] = mapped_column(String(200))
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    dataset_version: Mapped[str | None] = mapped_column(String(100))
    decided_role: Mapped[str | None] = mapped_column(String(40))
    hit_fingerprint: Mapped[str | None] = mapped_column(String(64))  # of every list entry Credibl gave for the company when the person decided


class SourceAlert(Base):
    """An in-app alert on Source health: a Credibl source turned stale, or a product degraded. For the Data Steward and the Platform Admin.
    One open alert per source and kind; it clears when the condition ends and a new one opens if it returns."""

    __tablename__ = "source_alert"
    __table_args__ = (
        CheckConstraint("kind IN ('stale', 'degraded')", name="ck_source_alert_kind"),
        Index("ux_source_alert_open", "source_id", "kind", unique=True, postgresql_where=text("cleared_at IS NULL")),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source_id: Mapped[str] = mapped_column(ForeignKey("source.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(20))
    detail: Mapped[str] = mapped_column(Text)
    raised_at: Mapped[datetime] = mapped_column(TS)
    cleared_at: Mapped[datetime | None] = mapped_column(TS)
