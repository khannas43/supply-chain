"""Credibl settings: off by default, no request without a secret, products off until switched on, the right cadence."""

import pytest

from app.config import Settings
from app.credibl import PRODUCTS, SOURCE_IDS, get_client
from app.credibl.errors import ConfigError
from app.credibl.products import BY_KEY, C, enabled, minutes


def test_everything_is_off_by_default():
    s = Settings()
    assert s.credibl_mode == "off" and get_client(s) is None
    assert not any(enabled(s, p) for p in PRODUCTS)


def test_the_default_cadence_is_daily_and_weekly_for_reference_data():
    s = Settings()
    assert {p.key: minutes(s, p) for p in PRODUCTS} == {"health": 1440, "c01": 10080, "c02": 1440, "c03": 1440, "c04": 1440, "c05": 1440, "c07": 1440, "c09": 1440, "c08": 1440, "c11": 1440, "c12": 1440}


def test_each_product_has_its_own_switch_and_interval():
    s = Settings(credibl_c02_enabled=True, credibl_c02_minutes=60)
    assert enabled(s, BY_KEY["c02"]) and minutes(s, BY_KEY["c02"]) == 60 and not enabled(s, BY_KEY["c03"])


# CHANGED (expected, not loosened): C-12 was a source row only and could never be polled (23 Dec). It is read now (24 Dec), with C-08 and C-11, each behind its own switch that is off by default.
def test_c12_is_read_with_its_own_switch_off_by_default():
    assert not enabled(Settings(), BY_KEY["c12"])
    s = Settings(credibl_c12_enabled=True)
    assert enabled(s, BY_KEY["c12"]) and [r.path for r in BY_KEY["c12"].plan] == [f"{C}/site-hazards", f"{C}/site-hazards/methodology"]


def test_c09_is_read_with_its_own_switch_and_reads_only_the_entity_list():
    assert not enabled(Settings(), BY_KEY["c09"])
    s = Settings(credibl_c09_enabled=True, credibl_c09_minutes=60)
    assert enabled(s, BY_KEY["c09"]) and minutes(s, BY_KEY["c09"]) == 60
    assert [r.path for r in BY_KEY["c09"].plan] == [f"{C}/entities"]


# CHANGED (expected, not loosened): two more products have a source row (C-08, C-11), so eleven ids, not nine.
def test_the_eleven_source_ids_use_the_health_product_ids():
    assert len(SOURCE_IDS) == 11 and len(set(SOURCE_IDS)) == 11
    assert set(SOURCE_IDS) == {"src-credibl-" + k for k in (
        "health", "c01_commodity_reference", "c02_country_supply", "c03_trade_flows", "c04_price_references", "c05_registry", "c07_risk_scores", "c08_export_controls", "c09_entities", "c11_sea_routes", "c12_site_hazard")}


@pytest.mark.parametrize("missing", ["credibl_base_url", "credibl_client_id", "credibl_client_secret"])
def test_http_mode_without_its_address_or_secret_refuses_before_any_request(monkeypatch, missing):
    import httpx

    def no_client(*a, **k):
        raise AssertionError("a client was built, so a request could have been sent")

    monkeypatch.setattr(httpx, "Client", no_client)
    full = dict(credibl_mode="http", credibl_base_url="https://credibl.test", credibl_client_id="id", credibl_client_secret="a-secret")
    full[missing] = ""
    with pytest.raises(ConfigError, match=missing.upper()):
        get_client(Settings(**full))


def test_http_mode_with_everything_builds_a_live_client_and_sends_nothing():
    s = Settings(credibl_mode="http", credibl_base_url="https://credibl.test/", credibl_client_id="id", credibl_client_secret="a-secret-value")
    c = get_client(s)
    assert c.mode == "live" and c.base == "https://credibl.test" and c.tokens.url == "https://credibl.test/oauth/token"


def test_an_unknown_mode_is_refused():
    with pytest.raises(ConfigError, match="CREDIBL_MODE"):
        get_client(Settings(credibl_mode="sandbox"))
