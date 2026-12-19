"""What the Credibl rows do to the screens: nothing while the connector is off; and the old external-data rows still read."""

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy.orm import Session

from app import config
from app.collect import collect
from app.credibl import SOURCE_IDS
from app.models import Observation
from tests.test_ingestion import ANALYST, q


def test_credibl_source_rows_are_absent_while_the_mode_is_off_and_present_when_replay_is_on(client, monkeypatch):
    def ids():
        config.get_settings.cache_clear()
        return {s["id"] for s in client.get("/api/sources", headers=ANALYST).json()}

    off = ids()
    assert off.isdisjoint(SOURCE_IDS) and off == {"src-policy", "src-logistics", "src-price", "src-import"}
    monkeypatch.setenv("CREDIBL_MODE", "replay")
    on = ids()
    assert set(SOURCE_IDS) <= on and on - set(SOURCE_IDS) == off
    shown = {s["id"]: s for s in client.get("/api/sources", headers=ANALYST).json()}["src-credibl-c02_country_supply"]
    assert shown["mode"] == "sample" and shown["state"] == "paused"


def test_values_stored_by_the_earlier_connector_are_still_listed_with_their_provenance(seeded, client):
    """The earlier connector's rows (an assumed shape) stay readable: the endpoint and the Observation columns are unchanged."""
    with Session(seeded) as s:
        got = collect(s, "src-policy", b'{"legacy": true}', mode="simulated")
        s.add(Observation(
            id="OBS-LEGACY-1", ingestion_id=got.ingestion_id, source_id="src-policy", record_id="r1", record_sha256="0" * 64, commodity="tungsten",
            kind="policy", event_type="export_control_score", country="China", value=Decimal("68"), headline="Export control score",
            published_at=datetime(2026, 11, 1, tzinfo=UTC), confidence_pct=80, mode="simulated", mapping_version="credibl v1 (assumed shape)",
            ingested_at=datetime(2026, 11, 2, tzinfo=UTC), outcome="no_rule_match", origin_source="Example source", licence_class="public_notice",
            attribution_text="Example", staleness_flag="fresh", completeness_flag="complete",
        ))
        s.commit()
    rows = client.get("/api/external-data", headers=ANALYST).json()
    assert len(rows) == 1
    assert (rows[0]["indicator"], rows[0]["licenceClass"], rows[0]["staleness"], rows[0]["value"], rows[0]["mode"]) == ("export_control_score", "public_notice", "fresh", 68.0, "simulated")
    assert q(seeded, "SELECT count(*) FROM observation WHERE licence_class IS NOT NULL") == [(1,)]
