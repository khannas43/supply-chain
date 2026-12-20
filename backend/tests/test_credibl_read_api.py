"""Screens read stored Credibl answers. Unknown questions are 404. Missing figures stay null. C-07 numbers follow the licence tier."""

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
    assert body["dataset_version"] == "c02_country_supply@1"
    assert body["mode"] == "sample" and body["stale"] is False
    assert "fetched_at" in body and body["meta"]["dataset_version"] == "c02_country_supply@1"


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
    assert steward.json()["data"][0].get("raw") not in (None, "")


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
