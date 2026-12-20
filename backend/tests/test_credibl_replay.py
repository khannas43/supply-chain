"""Credibl replay and mock: the same client over saved or invented answers, labelled honestly, never inventing a missing answer."""

import json

import pytest

from app.config import Settings
from app.credibl import get_client
from app.credibl.errors import ConfigError, CreditblProblem, ReplayMiss
from app.credibl.parse import parse_envelope
from app.credibl.products import BY_KEY, C, live_plan, stop_after
from datetime import UTC, datetime
from app.credibl.replay import MOCK, SAMPLES, ReplayTransport, load_live, load_mock, load_saved, load_v01


def replay(**kw):
    return get_client(Settings(credibl_mode="replay", **kw))


def mock():
    return get_client(Settings(credibl_mode="mock"))


def test_replay_serves_a_saved_answer_through_the_real_client_code():
    c = replay()
    a = c.get(f"{C}/reserves")
    assert a.status == 200 and parse_envelope(a.body).figures


def test_replay_is_labelled_sample_and_never_live():
    assert replay().mode == "sample" and mock().mode == "simulated"


def test_the_replayed_etag_is_derived_from_the_checksum_and_the_row_says_so():
    c = replay()
    a = c.get(f"{C}/reserves")
    assert a.etag == f'"sha256-{a.checksum[:32]}"' and a.date is None
    assert "ETag derived from the checksum" in c.header_note and "Date left empty" in c.header_note


def test_a_request_with_no_saved_answer_raises_replay_miss_and_nothing_is_invented():
    c = replay()
    with pytest.raises(ReplayMiss, match="No saved answer"):
        c.get(f"{C}/reserves", {"year": "1900"})
    with pytest.raises(ReplayMiss):
        c.get("/v1/commodities/unobtainium")


def test_replay_wants_a_token_like_the_real_thing():
    c = replay()
    c.tokens.invalidate()
    c.tokens._token = "wrong"  # a client holding a token the server did not issue
    c.tokens._expires = float("inf")
    a = c.get(f"{C}/reserves")  # one renewal, then it works
    assert a.status == 200
    t = ReplayTransport(*load_live())
    import httpx

    r = httpx.Client(transport=t).get("http://x/v1/commodities")
    assert r.status_code == 401 and r.json()["code"] == "unauthenticated"


def test_health_needs_no_token_in_replay():
    c = replay()
    assert c.get("/v1/health", auth=False).status == 200


def test_replay_answers_a_wrong_token_request_like_the_server_does():
    import httpx

    t = ReplayTransport(*load_live())
    assert httpx.Client(transport=t).post("http://x/oauth/token", data={"grant_type": "password"}).status_code == 400


def test_the_13_dec_answers_win_over_the_10_dec_draft_where_both_exist():
    answers, _ = load_v01()
    ten = {k: v for k, v in load_v01(SAMPLES)[0].items()}
    assert answers == ten and ("GET", "/v1/health", "") in answers
    assert b"c02_country_supply" in answers[("GET", "/v1/health", "")]  # the sandbox health, not the draft's


def test_replay_defaults_to_the_live_fixtures():
    answers, token = load_saved()
    live, live_token = load_live()
    assert answers == live and token == live_token
    assert b"replay-live-not-a-secret" in token


def test_a_missing_samples_folder_says_how_to_get_it(tmp_path):
    with pytest.raises(Exception, match="sync-credibl-backend-samples.sh"):
        get_client(Settings(credibl_mode="replay", credibl_samples_dir=str(tmp_path)))


def test_every_poll_request_of_every_supported_product_has_a_saved_answer():
    c = replay()
    for key in ("health", "c01", "c02", "c03", "c04", "c05", "c07"):
        for req in live_plan(BY_KEY[key], now=datetime.now(UTC)):
            pages = c.read(req.path, req.p, limit=req.limit, stop_after=stop_after(req, 'sample'))
            assert pages and all(p.status == 200 for p in pages), (key, req.path)


def test_mock_answers_are_invented_and_in_the_real_shape():
    c = mock()
    a = c.get(f"{C}/countries", {"year": "2025"})
    figs = parse_envelope(a.body).figures
    assert figs and {f.subject for f in figs} >= {"XA", "XB"} and c.mode == "simulated"
    assert any(f.missing and f.missing_reason == "not_available" for f in figs)  # a missing figure in the mock too


def test_mock_covers_health_and_the_c02_plan_and_misses_loudly_elsewhere():
    c = mock()
    assert c.get("/v1/health", auth=False).status == 200
    for req in BY_KEY["c02"].plan:
        assert c.read(req.path, req.p)[0].status == 200
    with pytest.raises(ReplayMiss):
        c.get(f"{C}/prices")


def test_the_mock_holds_only_invented_values():
    text = "".join(p.read_text() for p in MOCK.glob("*.json"))
    assert "MOCK2026" in text and "mock_survey" in text
    codes = {r["country"] for p in MOCK.glob("c02-countries*.json") for r in json.loads(p.read_text())["data"]}
    assert codes == {"XA", "XB"}  # private-use country codes: no real country, no real figure
