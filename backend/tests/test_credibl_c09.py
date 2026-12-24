"""C-09 connector: the known questions, the replay of the saved answers, the call budget, and the registry publications poll. No network."""

import json
from datetime import UTC, datetime

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl import get_client
from app.credibl.client import CallBudget
from app.credibl.errors import RateLimited
from app.credibl.parse import parse_envelope
from app.credibl.poll import poll_product
from app.credibl.products import BY_KEY, C, path_allowed
from app.credibl.publications import poll_publications, registry_version
from app.credibl.read import question_ok
from app.models import IngestionRun
from tests.c09_lib import PATH, Matcher, cand, result
from tests.credibl_helpers import Server, build, env, ok, problem

NOW = datetime(2026, 12, 24, tzinfo=UTC)
P = BY_KEY["c09"]


def replay():
    return get_client(Settings(credibl_mode="replay"))


# ---- the read API takes only these known questions ----
def test_only_the_entity_list_and_one_company_are_known_questions():
    assert path_allowed(P, f"{C}/entities", now=NOW)
    assert path_allowed(P, f"{C}/entities/cn-china-tungsten-hightech", now=NOW)
    for refused in (f"{C}/entity-matches", f"{C}/entities/a/b", f"{C}/entities/", f"{C}/sites", "/v1/entities"):
        assert not path_allowed(P, refused, now=NOW), refused


def test_a_question_with_an_unknown_parameter_is_refused():
    assert question_ok("c09", f"{C}/entities", "") and question_ok("c09", f"{C}/entities/cn-x", "")
    assert not question_ok("c09", f"{C}/entities/cn-x", "as_of=2020-01-01")
    assert not question_ok("c09", f"{C}/entity-matches", "")


# ---- replay serves what was saved, and nothing else ----
def test_replay_serves_the_saved_entity_answers_with_the_three_lists_and_their_dates():
    c = replay()
    a = c.get(f"{C}/entities", {"limit": 5})
    meta = a.json["meta"]
    assert meta["dataset_version"].startswith("c09_entities@")
    ids = {s["id"] for s in meta["sources"]}
    assert {"us_csl", "uk_sanctions_list", "eu_fsf"} <= ids, ids
    assert all(s.get("latest_release_date") for s in meta["sources"] if s["id"] in {"us_csl", "uk_sanctions_list", "eu_fsf"})
    assert parse_envelope(a.body) is not None  # the figure reader accepts the answer


def test_replay_answers_only_the_queries_that_were_saved_and_says_so_for_the_rest():
    c = replay()
    body = {"queries": [{"id": "a", "name": "China Minmetals Corporation", "country": "CN"}, {"id": "b", "name": "Never Saved Co", "country": "DE"}]}
    got = c.post_json(PATH, body, calls=2).json["data"]
    assert [r["id"] for r in got] == ["a", "b"]
    assert got[0]["query_screening"]["status"] == "no_match", "a saved query keeps its saved result"
    assert got[1]["query_screening"]["status"] == "not_screened" and got[1]["query_screening"]["not_screened_reason"] == "replay_no_saved_answer"
    assert got[1]["candidates"] == [], "nothing is invented for a query that was not saved"


def test_replay_refuses_a_query_without_an_id():
    from app.credibl.errors import CreditblProblem

    with pytest.raises(CreditblProblem) as e:
        replay().post_json(PATH, {"queries": [{"name": "x"}]})
    assert e.value.status == 400


def test_the_poll_stores_the_entity_lists_and_names_the_one_possible_match(engine):
    with Session(engine) as s:
        from app.credibl.poll import ensure_sources

        ensure_sources(s)
        res = poll_product(s, replay(), P)
        s.commit()
        assert res is not None and res.status in ("ok", "partial") and res.stored >= 1, (res.status, res.errors)
        from app.credibl.read import latest_answers

        rows = [e for env_ in latest_answers(s, "c09") for e in (env_["data"] if isinstance(env_["data"], list) else [env_["data"]])]
        possible = {e["entity_id"] for e in rows if e["screening"]["status"] == "possible_match"}
        assert possible == {"cn-cmoc-group"}, possible


# ---- the call budget: each query counts as one call ----
def test_a_batch_spends_one_call_per_query_and_over_the_limit_nothing_is_spent():
    t = [0.0]
    b = CallBudget(limit=600, window=60.0, clock=lambda: t[0])
    b.spend(100); b.spend(100); b.spend(100); b.spend(100); b.spend(100)
    assert b.used() == 500
    with pytest.raises(RateLimited):
        b.spend(101)
    assert b.used() == 500, "a refused batch spends nothing"
    b.spend(100)
    t[0] = 61.0
    assert b.used() == 0, "the window moves on"


def test_post_json_spends_calls_equal_to_the_queries_and_sends_no_name_to_the_log(caplog):
    from app.credibl import client as client_mod

    client_mod.BUDGET = CallBudget()
    queries = [{"id": f"q{i}", "name": f"Secret Supplier {i}"} for i in range(40)]
    server = Server(data=Matcher({q["id"]: result(q["id"], {"name": q["name"]}, []) for q in queries}))
    c, _ = build(server)
    with caplog.at_level("DEBUG"):
        c.post_json(PATH, {"queries": queries}, calls=len(queries))
    assert client_mod.BUDGET.used() == 40
    assert "Secret Supplier" not in caplog.text


# ---- registry publications ----
PUBS = [
    {"commodity": "tungsten", "dataset_version": "c05_registry@2", "number": 2, "product": "c05_registry", "revoked_on": None, "status": "current"},
    {"commodity": "tungsten", "dataset_version": "c05_registry@1", "number": 1, "product": "c05_registry", "revoked_on": None, "status": "replaced"},
]


def test_registry_version_is_the_newest_published_number():
    assert registry_version(PUBS) == 2 and registry_version([]) is None
    assert registry_version([{"number": 3, "revoked_on": "2026-12-20"}, {"number": 2, "revoked_on": None}]) == 2


@pytest.mark.parametrize("status,code", [(403, "forbidden"), (404, "not_found")])
def test_publications_not_available_is_a_quiet_note_on_the_c05_row_not_an_error(engine, status, code):
    server = Server(data=lambda r: problem(status, code))
    c, _ = build(server)
    with Session(engine) as s:
        from app.credibl.poll import ensure_sources

        ensure_sources(s)
        assert poll_publications(s, c) == "not_available"
        s.commit()
        from app.models import Source

        src = s.get(Source, BY_KEY["c05"].source_id)
        run = s.scalars(select(IngestionRun).where(IngestionRun.source_id == src.id)).all()[-1]
        assert run.status == "ok" and "not available" in run.note and src.last_error is None


def test_publications_are_read_once_with_the_product_parameter(engine):
    seen = []

    def data(r: httpx.Request):
        seen.append((r.url.path, dict(r.url.params)))
        return ok(env(PUBS, dataset_version=None))

    c, _ = build(Server(data=data))
    with Session(engine) as s:
        from app.credibl.poll import ensure_sources

        ensure_sources(s)
        assert poll_publications(s, c) == "stored"
        s.commit()
    assert seen == [(f"{C}/publications", {"product": "c05_registry"})]
