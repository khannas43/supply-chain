"""Health poll: public /v1/health, stored like other products, never the real network in tests."""

import json

import httpx
from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl.health_poll import live_health_configured, poll_health_live
from app.credibl.products import PRODUCTS
from tests.credibl_helpers import env


HEALTH = env({"products": [{"product": "c02_country_supply", "current": {"dataset_version": "c02_country_supply@1", "number": 1, "published_on": "2026-12-09"}, "waiting_candidate": None, "sources": [{"id": "usgs_mcs", "latest_release": "MCS2026", "latest_release_date": "2026-02-06", "stale": False, "state": "ok"}]}]}, dataset_version=None)


def test_health_is_off_by_default():
    s = Settings()
    assert s.credibl_health_enabled is False
    assert not live_health_configured(s)
    assert PRODUCTS[0].key == "health" and PRODUCTS[0].default_minutes == 1440


def test_live_health_poll_stores_the_answer_without_a_token(seeded):
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.method, str(request.url), request.headers.get("Authorization")))
        return httpx.Response(200, headers={"Content-Type": "application/json"}, content=json.dumps(HEALTH).encode())

    s = Settings(credibl_health_enabled=True, credibl_base_url="https://credibl.test")
    with Session(seeded) as session:
        n = poll_health_live(session, s, transport=httpx.MockTransport(handler))
    assert n == 1
    assert seen == [("GET", "https://credibl.test/v1/health", None)]


def test_health_poll_sends_nothing_when_disabled(seeded):
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("a request was sent")

    s = Settings(credibl_health_enabled=False, credibl_base_url="https://credibl.test")
    with Session(seeded) as session:
        assert poll_health_live(session, s, transport=httpx.MockTransport(handler)) == 0


def test_live_health_is_not_polled_again_before_its_interval(monkeypatch):
    calls = {"n": 0}

    def fake_poll(session, settings=None, transport=None):
        calls["n"] += 1
        return 0

    s = Settings(credibl_health_enabled=True, credibl_base_url="https://credibl.test", credibl_mode="off", credibl_health_minutes=1440)
    monkeypatch.setattr("app.worker.get_settings", lambda: s)
    monkeypatch.setattr("app.credibl.health_poll.poll_health_live", fake_poll)
    from app.worker import poll_credibl
    nxt = poll_credibl({})
    poll_credibl(nxt)
    assert calls["n"] == 1
