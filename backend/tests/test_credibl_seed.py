"""Saved replay answers are ingested as sample, never in http mode, never over a live answer."""

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl.seed_samples import ingest_replay_samples, should_seed
from tests.test_ingestion import q


def test_seed_runs_for_replay_mock_and_dev_off_but_never_http():
    assert should_seed(Settings(credibl_mode="replay", auth_mode="keycloak"))
    assert should_seed(Settings(credibl_mode="mock", auth_mode="keycloak"))
    assert should_seed(Settings(credibl_mode="off", auth_mode="dev"))
    assert not should_seed(Settings(credibl_mode="off", auth_mode="keycloak"))
    assert not should_seed(Settings(credibl_mode="http", auth_mode="dev", credibl_base_url="https://x", credibl_client_id="i", credibl_client_secret="s"))


def test_ingested_answers_are_labelled_sample(seeded):
    with Session(seeded) as s:
        n = ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))
    assert n > 0
    modes = {r[0] for r in q(seeded, "SELECT DISTINCT mode FROM credibl_response")}
    assert modes == {"sample"}
    assert q(seeded, "SELECT count(*) FROM credibl_figure")[0][0] > 0


def test_http_mode_does_not_ingest_samples(seeded):
    with Session(seeded) as s:
        n = ingest_replay_samples(s, Settings(credibl_mode="http", credibl_base_url="https://x", credibl_client_id="i", credibl_client_secret="s"))
    assert n == 0
    assert q(seeded, "SELECT count(*) FROM credibl_response") == [(0,)]


def test_seed_does_not_overwrite_a_live_answer(seeded):
    with Session(seeded) as s:
        ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))
        s.execute(text("UPDATE credibl_response SET mode = 'live' WHERE product = 'c02'"))
        s.commit()
        before = q(seeded, "SELECT count(*) FROM credibl_response WHERE product = 'c02'")[0][0]
        ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))
    after = q(seeded, "SELECT count(*) FROM credibl_response WHERE product = 'c02' AND mode = 'live'")[0][0]
    assert after == before
