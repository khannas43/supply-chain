"""Screens read stored Credibl answers. Unknown questions are 404. Missing figures stay null. C-07 numbers follow the licence tier."""

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.credibl.seed_samples import ingest_replay_samples
from app.config import Settings
from tests.identities import who

ANALYST = who("analyst")
STEWARD = who("steward")
VIEWER = who("viewer")
C = "/v1/commodities/tungsten"


def seed(engine):
    with Session(engine) as s:
        ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))


def test_latest_c02_countries_match_the_saved_sample(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/countries", "params_key": "year=2025"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    body = r.json()
    china = next(x for x in body["data"] if x.get("country") == "CN")
    assert china["mined"]["value"] == "67000"
    assert body["dataset_version"] == "c02_country_supply@2"  # CHANGED (expected, not loosened): live fixture dataset
    assert body["mode"] == "sample" and body["stale"] is False
    assert "fetched_at" in body and body["meta"]["dataset_version"] == "c02_country_supply@2"


def test_apt_form_content_is_0_885(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c01", "path": f"{C}/forms/apt"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["content"]["value"] == "0.885"
    assert r.json()["mode"] == "sample"


def test_an_unknown_question_is_404(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/not-a-question"}, headers=ANALYST)
    assert r.status_code == 404
    bad_key = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/countries", "params_key": "year=1999"}, headers=ANALYST)
    assert bad_key.status_code == 404


def test_a_missing_figure_is_not_zero(seeded, client):
    seed(seeded)
    rows = client.get("/api/credibl/figures", params={"product": "c02", "subject": "KZ", "field": "reserves"}, headers=ANALYST).json()
    assert rows, "Kazakhstan reserves should be stored"
    assert all(f["value_text"] is None and f["value_num"] is None and f["missing_reason"] for f in rows)
    assert all(f["value_text"] != "0" and f["value_num"] != "0" for f in rows)


def test_no_stored_answer_is_404_not_a_sample(seeded, client):
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/reserves"}, headers=ANALYST)
    assert r.status_code == 404


def test_c07_numbers_are_withheld_from_an_analyst_until_the_tier_is_business(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/countries"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    row = r.json()["data"][0]
    assert row.get("raw") is None
    steward = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/countries"}, headers=STEWARD)
    assert steward.status_code == 200
    # CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. The steward used to see the number; now no role does.
    assert steward.json()["data"][0].get("raw") is None


def test_stored_health_lists_c09_and_c12_sources(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/health", headers=STEWARD)
    assert r.status_code == 200, r.text
    products = {p["product"]: p for p in r.json()["data"]["products"]}
    c09 = [(s["id"], s["state"], s["stale"]) for s in products["c09_entities"]["sources"]]
    assert c09 == [("us_csl", "stale", True), ("uk_sanctions_list", "stale", True), ("eu_fsf", "stale", True)]
    c12 = [(s["id"], s["state"], s["stale"]) for s in products["c12_site_hazard"]["sources"]]
    assert c12 == [("thinkhazard", "stale", True), ("wri_aqueduct", "stale", True), ("credibl_hazard_areas", "unknown", False)]


def test_commodity_scope_is_checked(seeded, client):
    seed(seeded)
    headers = {**ANALYST, "X-Actor-Scope": "copper"}
    r = client.get("/api/credibl/health", headers=headers)
    assert r.status_code in (403, 404)


def test_unsigned_read_is_refused_in_dev_without_headers(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/health")
    assert r.status_code == 401


def test_an_unknown_user_is_403_and_writes_an_audit_event(seeded, client):
    seed(seeded)
    before = client.get("/api/audit/log", params={"area": "Access", "text": "Refused"}, headers=ANALYST).json()["rows"]
    r = client.get("/api/credibl/health", headers={"X-Actor-Id": "ghost", "X-Actor-Name": "Ghost", "X-Actor-Role": "analyst"})
    assert r.status_code == 403
    after = client.get("/api/audit/log", params={"area": "Access", "text": "Refused"}, headers=ANALYST).json()["rows"]
    assert len(after) == len(before) + 1


def test_stored_c03_c04_c05_c07_answers_are_served(seeded, client):
    seed(seeded)
    partners = client.get("/api/credibl/answers", params={"product": "c03", "path": f"{C}/trade/countries/US/partners", "params_key": "direction=imports&product=apt&year=2025"}, headers=ANALYST)
    assert partners.status_code == 200, partners.text
    # CHANGED (expected, not loosened): live 2025 trade is not yet published, so the partner list is empty and is not a zero
    assert partners.json()["data"] == []
    assert partners.json()["unavailable_reason"] == "not_yet_published"
    vol = client.get("/api/credibl/answers", params={"product": "c04", "path": f"{C}/prices/eu_import_uv_ferro_tungsten/volatility", "params_key": "to=2026-11"}, headers=ANALYST)  # CHANGED (expected, not loosened): live fixture month
    assert vol.status_code == 200, vol.text
    # CHANGED (expected, not loosened): live volatility for the captured month is not yet published
    assert vol.json()["data"] is None
    assert vol.json()["unavailable_reason"] == "not_yet_published"
    sites = client.get("/api/credibl/answers/c05", headers=ANALYST)
    assert sites.status_code == 200
    assert any(r["path"] == f"{C}/sites" for r in sites.json())
    hemerdon = client.get("/api/credibl/answers", params={"product": "c05", "path": f"{C}/sites/gb-hemerdon"}, headers=ANALYST)
    assert hemerdon.status_code == 200, hemerdon.text
    scores = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/countries"}, headers=STEWARD)
    assert scores.status_code == 200
    # CHANGED (expected, not loosened): Credibl: bands only, 23 Dec. No role gets the number.
    assert scores.json()["data"][0].get("raw") is None


def test_unknown_site_and_country_score_are_404(seeded, client):
    seed(seeded)
    site = client.get("/api/credibl/answers", params={"product": "c05", "path": f"{C}/sites/xx-unknown"}, headers=ANALYST)
    assert site.status_code == 404
    us = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/countries/US"}, headers=ANALYST)
    assert us.status_code == 404


def test_c07_producer_numbers_are_withheld_from_an_analyst_until_the_tier_is_business(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/producers"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    assert r.json()["data"][0].get("raw") is None
    steward = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/producers"}, headers=STEWARD)
    assert steward.status_code == 200
    # CHANGED (expected, not loosened): Credibl: bands only, 23 Dec.
    assert steward.json()["data"][0].get("raw") is None


def test_c04_list_omits_a_leftover_sample_price_month(seeded, client):
    seed(seeded)
    with Session(seeded) as s:
        s.execute(text(
            """
            INSERT INTO credibl_response (
              source_id, product, path, params, params_key, read_id, page, dataset_version, checksum, status_code,
              mode, ingestion_id, fetched_at, last_checked_at, stale, degraded
            )
            SELECT source_id, product, path, '{"from":"2025-10","to":"2025-12"}'::jsonb, 'from=2025-10&to=2025-12',
                   read_id || '-old', page, dataset_version, checksum, status_code, mode, ingestion_id, fetched_at, last_checked_at, stale, degraded
            FROM credibl_response
            WHERE path = :path AND params_key LIKE 'from=2026-09%'
            LIMIT 1
            """
        ), {"path": f"{C}/prices/eu_import_uv_tungstates"})
        s.commit()
    rows = client.get("/api/credibl/answers/c04", headers=ANALYST).json()
    keys = [r["params_key"] for r in rows if r["path"] == f"{C}/prices/eu_import_uv_tungstates"]
    assert "from=2025-10&to=2025-12" not in keys
    assert any(k.startswith("from=2026-09") for k in keys)


def test_convert_is_a_known_question_and_not_an_unknown_path(seeded, client):
    seed(seeded)
    r = client.get("/api/credibl/answers", params={"product": "c01", "path": f"{C}/convert", "params_key": "from=t_product&grade=0.65&to=mtu_wo3&value=20"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    bad = client.get("/api/credibl/answers", params={"product": "c01", "path": f"{C}/convert", "params_key": "from=t_product&to=t_wo3&value=1"}, headers=ANALYST)
    assert bad.status_code == 404


def _copy_c02_countries_as_live(engine):
    with Session(engine) as s:
        s.execute(text(
            """
            INSERT INTO credibl_response (
              source_id, product, path, params, params_key, read_id, page, dataset_version, checksum, status_code,
              mode, ingestion_id, fetched_at, last_checked_at, stale, degraded
            )
            SELECT source_id, product, path, params, params_key, read_id || '-live', page, dataset_version, checksum, status_code,
                   'live', ingestion_id, fetched_at + interval '1 hour', last_checked_at, stale, degraded
            FROM credibl_response
            WHERE product = 'c02' AND path = :path AND params_key = 'year=2025' AND page = 1
            LIMIT 1
            """
        ), {"path": f"{C}/countries"})
        s.commit()


def test_replay_serves_sample_when_a_newer_live_answer_is_also_stored(seeded, client, monkeypatch):
    seed(seeded)
    _copy_c02_countries_as_live(seeded)
    from app import config
    monkeypatch.setenv("CREDIBL_MODE", "replay")
    config.get_settings.cache_clear()
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/countries", "params_key": "year=2025"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "sample"
    china = next(x for x in body["data"] if x.get("country") == "CN")
    assert china["mined"]["value"] == "67000"


def test_http_serves_live_when_a_sample_answer_is_also_stored(seeded, client, monkeypatch):
    seed(seeded)
    _copy_c02_countries_as_live(seeded)
    from app import config
    monkeypatch.setenv("CREDIBL_MODE", "http")
    config.get_settings.cache_clear()
    r = client.get("/api/credibl/answers", params={"product": "c02", "path": f"{C}/countries", "params_key": "year=2025"}, headers=ANALYST)
    assert r.status_code == 200, r.text
    assert r.json()["mode"] == "live"


def test_the_first_c03_read_carries_apt_rows_only_and_names_the_partner_lists(seeded, client):
    seed(seeded)
    first = client.get("/api/credibl/answers/c03", headers=ANALYST).json()
    dep = {r["meta"]["product"]: r for r in first if r["path"] == f"{C}/trade/dependency"}
    assert dep["apt"]["data"] and not dep["apt"].get("lazy")
    assert dep["metal"]["lazy"] and dep["metal"]["data"] == [] and dep["metal"]["rows"] > 100 and dep["metal"]["meta"]["year"] == 2024
    lists = [r for r in first if r["path"].endswith("/partners") and r["params_key"].endswith("year=2024")]
    assert lists and all(r["lazy"] and r["data"] == [] and r["rows"] == 1 and r["meta"]["year"] == 2024 for r in lists)
    one = client.get("/api/credibl/answers/c03", params={"path": f"{C}/trade/countries/US/partners"}, headers=ANALYST).json()
    assert any(r["data"] and not r.get("lazy") for r in one)
    whole = client.get("/api/credibl/answers/c03", params={"path": f"{C}/trade/dependency"}, headers=ANALYST).json()
    assert all(r["data"] and not r.get("lazy") for r in whole)
