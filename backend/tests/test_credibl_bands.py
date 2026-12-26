"""Credibl asked for bands only (23 Dec): no role gets a C-07 number unless C07_SHOW_NUMBERS is on. The data label follows CREDIBL_ENVIRONMENT."""

import pytest
from sqlalchemy.orm import Session

from app import config
from app.config import Settings
from app.credibl.seed_samples import ingest_replay_samples
from tests.identities import who

C = "/v1/commodities/tungsten"
ROLES = ["viewer", "analyst", "manager", "steward", "admin"]


@pytest.fixture
def seeded_c07(seeded):
    with Session(seeded) as s:
        ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))
    return seeded


def _get(client, role, path):
    r = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/{path}"}, headers=who(role))
    assert r.status_code == 200, r.text
    return r.json()


def _numbers(doc):
    """Every raw score and ingredient value left in a C-07 answer."""
    found = []
    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "raw" and v is not None:
                    found.append(("raw", v))
                elif k == "value" and isinstance(v, dict) and v.get("unit") == "score" and v.get("value") is not None:
                    found.append(("value", v["value"]))
                else:
                    walk(v)
        elif isinstance(o, list):
            for x in o:
                walk(x)
    walk(doc)
    return found


@pytest.mark.parametrize("role", ROLES)
@pytest.mark.parametrize("path", ["countries", "producers"])
def test_every_role_gets_bands_and_no_numbers(seeded_c07, client, role, path):
    body = _get(client, role, path)
    assert _numbers(body["data"]) == []
    assert any(r.get("band") is not None for r in body["data"])  # the band stays


def test_numbers_come_back_only_when_the_setting_is_on(seeded_c07, client, monkeypatch):
    monkeypatch.setenv("C07_SHOW_NUMBERS", "true")
    config.get_settings.cache_clear()
    body = _get(client, "analyst", "countries")
    assert _numbers(body["data"]) != []
    assert body["meta"]["c07_numbers"] is True


def test_the_setting_is_off_by_default(seeded_c07, client):
    assert Settings().c07_show_numbers is False
    assert _get(client, "analyst", "countries")["meta"]["c07_numbers"] is False


def test_a_null_band_keeps_its_state_and_is_not_zero(seeded_c07, client):
    body = _get(client, "analyst", "countries")
    for r in body["data"]:
        if r.get("band") is None:
            assert r.get("state") != "ok"
        assert r.get("band") != 0


@pytest.mark.parametrize("mode,env", [("http", "sandbox"), ("http", "production"), ("replay", "sandbox")])
def test_the_answer_meta_carries_the_environment(seeded_c07, client, monkeypatch, mode, env):
    from tests.test_credibl_read_api import _copy_c02_countries_as_live
    _copy_c02_countries_as_live(seeded_c07)  # http serves a stored live answer, replay serves the sample
    monkeypatch.setenv("CREDIBL_MODE", mode)
    monkeypatch.setenv("CREDIBL_ENVIRONMENT", env)
    config.get_settings.cache_clear()
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/countries", "params_key": "year=2025"}, headers=who("analyst"))
    assert r.status_code == 200, r.text
    assert r.json()["meta"]["environment"] == env
    assert r.json()["mode"] == ("live" if mode == "http" else "sample")


def test_environment_defaults_to_sandbox_and_a_bad_value_never_means_production():
    assert Settings().credibl_environment == "sandbox"
    assert Settings(credibl_environment="prod").credibl_environment == "sandbox"
    assert Settings(credibl_environment="Production").credibl_environment == "production"
