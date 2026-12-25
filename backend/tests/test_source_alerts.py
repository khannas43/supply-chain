"""D-02: in-app alerts on Source health for the Data Steward and the Platform Admin when a Credibl source turns stale or a product degrades."""

from datetime import timedelta

import pytest
from sqlalchemy.orm import Session

from app import clock, source_alerts
from app.models import AuditEvent, Source, SourceAlert
from tests.identities import who


def add_source(session, sid="src-credibl-test-feed", hours=24, age_hours=1.0, enabled=True, provider="credibl"):
    now = clock.now()
    session.add(Source(id=sid, name="Credibl C-05 Registry", mode="sample", enabled=enabled, policy_hours=hours, provider=provider,
                       last_attempt=now, last_usable=now - timedelta(hours=age_hours)))
    session.flush()


def opened(session):
    return sorted((a.source_id, a.kind) for a in session.query(SourceAlert).filter(SourceAlert.cleared_at.is_(None)))


def test_a_fresh_source_raises_nothing(seeded):
    with Session(seeded) as s:
        add_source(s, age_hours=1)
        assert source_alerts.sync(s) == {"raised": [], "cleared": []}
        assert opened(s) == []


def test_a_source_that_turns_stale_raises_one_alert_and_clears_when_fresh(seeded):
    with Session(seeded) as s:
        add_source(s, hours=24, age_hours=30)
        assert source_alerts.sync(s)["raised"] == ["src-credibl-test-feed:stale"]
        assert source_alerts.sync(s) == {"raised": [], "cleared": []}, "the same condition does not raise a second alert"
        assert opened(s) == [("src-credibl-test-feed", "stale")]
        s.get(Source, "src-credibl-test-feed").last_usable = clock.now()
        assert source_alerts.sync(s)["cleared"] == ["src-credibl-test-feed:stale"]
        assert opened(s) == []
        s.get(Source, "src-credibl-test-feed").last_usable = clock.now() - timedelta(hours=40)
        assert source_alerts.sync(s)["raised"] == ["src-credibl-test-feed:stale"], "when it returns, a new alert opens"
        assert s.query(SourceAlert).count() == 2
        assert s.query(AuditEvent).filter(AuditEvent.event == "source.alert.raised").count() == 2


def test_a_product_that_degrades_raises_a_degraded_alert(seeded, monkeypatch):
    monkeypatch.setattr(source_alerts, "_newest_flags", lambda session, sid: (False, True))
    with Session(seeded) as s:
        add_source(s, age_hours=1)
        assert source_alerts.sync(s)["raised"] == ["src-credibl-test-feed:degraded"]


def test_a_paused_source_and_a_source_that_is_not_credibl_raise_nothing(seeded):
    with Session(seeded) as s:
        add_source(s, age_hours=99, enabled=False)
        add_source(s, sid="src-own-feed", age_hours=99, provider=None)
        assert source_alerts.sync(s) == {"raised": [], "cleared": []}


def test_only_the_steward_and_the_admin_can_read_the_alerts(client, seeded):
    with Session(seeded) as s:
        add_source(s, hours=24, age_hours=30)
        s.commit()
    for role in ("steward", "admin"):
        r = client.get("/api/source-alerts", headers=who(role))
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["audience"] == "Data Steward and Platform Admin"
        assert [(a["sourceId"], a["kind"]) for a in body["open"]] == [("src-credibl-test-feed", "stale")]
    for role in ("viewer", "analyst", "manager"):
        assert client.get("/api/source-alerts", headers=who(role)).status_code == 403
