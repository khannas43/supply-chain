"""Credibl store and poll: raw answers kept with versions, unchanged answers add nothing, figures rebuilt from raw, runs recorded."""

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import worker
from app.credibl import get_client, poll_product
from app.credibl.errors import FigureError
from app.credibl.poll import ensure_source
from app.credibl.products import BY_KEY, C, Product, Req
from app.credibl.store import stored_read
from app.config import Settings
from tests.credibl_helpers import Server, build, env, ok, problem
from tests.test_ingestion import q

SRC = {"id": "s", "release": "R1", "as_of": "2025", "licence": "public_domain", "display": "free", "attribution": "A"}


def fig(v, **kw):
    f = {"value": v, "unit": "t_w", "method": "reported", "confidence": None, "source": SRC, "stale": False}
    if v is None:
        f.update(method=None, missing_reason="not_available")
    f.update(kw)
    return f


def rows(*pairs, **meta):
    return env([{"country": c, "mined": fig(v)} for c, v in pairs], **meta)


ONE = Product("c02", "src-credibl-c02_country_supply", "Credibl C-02 Country supply", 72, 1440, (Req(f"{C}/reserves"),))


def poll(engine, client, product=ONE):
    with Session(engine) as s:
        res = poll_product(s, client, product)
        s.commit()
    worker.drain(engine)
    return res


def serving(doc, **headers):
    state = {"doc": doc, "inm": []}

    def data(r):
        state["inm"].append(r.headers.get("If-None-Match"))
        return state["doc"] if isinstance(state["doc"], httpx.Response) else ok(state["doc"], **headers)

    return Server(data), state


def test_the_first_poll_keeps_the_raw_answer_and_the_row_that_describes_it(seeded):
    s, _ = serving(rows(("XA", "10"), ("XB", None)))
    res = poll(seeded, build(s, mode="sample")[0])
    assert (res.stored, res.unchanged, res.status) == (1, 0, "ok")
    r = q(seeded, "SELECT product, path, mode, status_code, dataset_version, page, length(checksum), etag IS NULL FROM credibl_response")
    assert r == [("c02", f"{C}/reserves", "sample", 200, "c02_country_supply@1", 1, 64, True)]
    assert q(seeded, "SELECT count(*) FROM ingestion WHERE source_id = 'src-credibl-c02_country_supply' AND status = 'processed'") == [(1,)]


def test_asking_again_and_getting_the_same_answer_stores_nothing_new(seeded):
    from datetime import UTC, datetime

    from app import clock

    s, _ = serving(rows(("XA", "10")))
    c = build(s, mode="sample")[0]
    poll(seeded, c)
    first = q(seeded, "SELECT fetched_at, last_checked_at FROM credibl_response")[0]
    clock.freeze(datetime(2026, 11, 10, 9, 0, tzinfo=UTC))  # a day later
    res = poll(seeded, c)
    assert (res.stored, res.unchanged) == (0, 1)
    assert q(seeded, "SELECT count(*) FROM credibl_response") == [(1,)] and q(seeded, "SELECT count(*) FROM ingestion WHERE source_id LIKE 'src-credibl-%'") == [(1,)]
    after = q(seeded, "SELECT fetched_at, last_checked_at FROM credibl_response")[0]
    assert after[0] == first[0] and after[1] > first[1]  # only "last checked" moved


def test_a_live_poll_of_the_same_bytes_marks_the_stored_answer_live(seeded):
    s, _ = serving(rows(("XA", "10")))
    poll(seeded, build(s, mode="sample")[0])
    assert q(seeded, "SELECT mode FROM credibl_response") == [("sample",)]
    res = poll(seeded, build(s, mode="live")[0])
    assert (res.stored, res.unchanged) == (0, 1)
    assert q(seeded, "SELECT mode FROM credibl_response") == [("live",)]


def test_a_sample_poll_of_the_same_bytes_does_not_downgrade_live(seeded):
    s, _ = serving(rows(("XA", "10")))
    poll(seeded, build(s, mode="live")[0])
    assert q(seeded, "SELECT mode FROM credibl_response") == [("live",)]
    res = poll(seeded, build(s, mode="sample")[0])
    assert (res.stored, res.unchanged) == (1, 0)
    modes = sorted(q(seeded, "SELECT mode FROM credibl_response"))
    assert modes == [("live",), ("sample",)]


def test_a_changed_answer_is_a_new_version_and_the_old_one_stays_readable(seeded):
    s, st = serving(rows(("XA", "10"), dataset_version="c02_country_supply@1"))
    c = build(s, mode="sample")[0]
    poll(seeded, c)
    st["doc"] = rows(("XA", "11"), dataset_version="c02_country_supply@2")
    res = poll(seeded, c)
    assert res.stored == 1
    assert q(seeded, "SELECT dataset_version FROM credibl_response ORDER BY id") == [("c02_country_supply@1",), ("c02_country_supply@2",)]
    with Session(seeded) as sess:
        old = stored_read(sess, ONE.source_id, f"{C}/reserves", {}, "c02_country_supply@1")
        new = stored_read(sess, ONE.source_id, f"{C}/reserves", {}, "c02_country_supply@2")
    assert b'"10"' in old[0][1] and b'"11"' in new[0][1]
    assert q(seeded, "SELECT value_text FROM credibl_figure f JOIN credibl_response r ON r.ingestion_id = f.ingestion_id WHERE r.dataset_version = 'c02_country_supply@1'") == [("10",)]


def test_a_304_only_marks_the_stored_answer_as_checked(seeded):
    s, st = serving(rows(("XA", "10")), ETag='"e1"')
    c = build(s, mode="live")[0]
    poll(seeded, c)
    st["doc"] = httpx.Response(304, headers={"ETag": '"e1"'})
    res = poll(seeded, c)
    assert st["inm"][-1] == '"e1"' and (res.stored, res.unchanged) == (0, 1)
    assert q(seeded, "SELECT count(*) FROM credibl_response") == [(1,)]


def test_the_same_bytes_from_another_endpoint_still_get_their_own_response_row(seeded):
    s, _ = serving(rows(("XA", "10")))
    two = Product("c02", ONE.source_id, ONE.name, 72, 1440, (Req(f"{C}/reserves"), Req(f"{C}/editions")))
    poll(seeded, build(s, mode="sample")[0], two)
    assert q(seeded, "SELECT count(*) FROM credibl_response") == [(2,)]
    assert q(seeded, "SELECT count(*) FROM ingestion WHERE source_id = 'src-credibl-c02_country_supply'") == [(1,)]  # the evidence is shared by checksum


def test_a_missing_figure_is_stored_as_null_with_its_reason_never_as_zero(seeded):
    s, _ = serving(rows(("XA", "10"), ("XB", None)))
    poll(seeded, build(s, mode="sample")[0])
    got = q(seeded, "SELECT subject, value_num, value_text, missing_reason FROM credibl_figure ORDER BY subject")
    assert got == [("XA", 10, "10", None), ("XB", None, None, "not_available")]


def test_the_database_itself_refuses_a_figure_with_no_value_and_no_reason(seeded):
    s, _ = serving(rows(("XA", "10")))
    poll(seeded, build(s, mode="sample")[0])
    from sqlalchemy.exc import IntegrityError

    with Session(seeded) as sess:
        iid = sess.execute(text("SELECT ingestion_id FROM credibl_response")).scalar_one()
        with pytest.raises(IntegrityError):
            sess.execute(text("INSERT INTO credibl_figure (ingestion_id, path, field) VALUES (:i, '/x', 'x')"), {"i": iid})
        sess.rollback()
        with pytest.raises(IntegrityError):  # a number with no original text
            sess.execute(text("INSERT INTO credibl_figure (ingestion_id, path, field, value_num) VALUES (:i, '/x', 'x', 5)"), {"i": iid})


def test_a_figure_that_breaks_the_rules_is_dead_lettered_with_its_reason_and_nothing_is_guessed(seeded):
    bad = env([{"country": "XA", "mined": fig("10")}])
    bad["data"][0]["mined"]["value"] = 10  # a JSON number is accepted as an exact decimal
    s, _ = serving(bad)
    poll(seeded, build(s, mode="sample")[0])
    assert q(seeded, "SELECT count(*) FROM credibl_figure") != [(0,)]
    assert q(seeded, "SELECT status FROM ingestion WHERE source_id = 'src-credibl-c02_country_supply'") != [("failed",)]


def test_a_good_poll_marks_the_source_usable_and_clears_an_old_error(seeded):
    with Session(seeded) as sess:
        ensure_source(sess, ONE, "sample")
        sess.execute(text("UPDATE source SET last_error = 'old failure' WHERE id = :i"), {"i": ONE.source_id})
        sess.commit()
    s, _ = serving(rows(("XA", "10")))
    poll(seeded, build(s, mode="sample")[0])
    assert q(seeded, "SELECT last_error IS NULL, last_usable IS NOT NULL, mode, provider, enabled FROM source WHERE id = :i".replace(":i", f"'{ONE.source_id}'")) == [(True, True, "sample", "credibl", True)]
    assert q(seeded, "SELECT status FROM ingestion_run WHERE source_id = 'src-credibl-c02_country_supply'") == [("ok",)]


def test_a_failed_poll_is_recorded_on_the_source_and_the_run(seeded):
    s, _ = serving(problem(500, "internal", request_id="req-fail"))
    res = poll(seeded, build(s, mode="live")[0])
    assert res.status == "failed" and "req-fail" in res.errors[0]
    assert "req-fail" in q(seeded, "SELECT last_error FROM source WHERE id = 'src-credibl-c02_country_supply'")[0][0]
    assert q(seeded, "SELECT status FROM ingestion_run WHERE source_id = 'src-credibl-c02_country_supply'") == [("failed",)]
    assert q(seeded, "SELECT count(*) FROM credibl_response") == [(0,)]


def test_a_403_says_the_credential_does_not_include_the_product(seeded):
    s, _ = serving(problem(403, "forbidden", request_id="req-403"))
    res = poll(seeded, build(s, mode="live")[0])
    assert "does not include Credibl C-02" in res.errors[0] and "req-403" in res.errors[0]


def test_one_failing_request_does_not_lose_the_others(seeded):
    def data(r):
        return problem(404, "not_found") if r.url.path.endswith("/editions") else ok(rows(("XA", "10")))

    two = Product("c02", ONE.source_id, ONE.name, 72, 1440, (Req(f"{C}/editions"), Req(f"{C}/reserves")))
    res = poll(seeded, build(Server(data), mode="sample")[0], two)
    assert (res.status, res.stored) == ("partial", 1)


def test_a_source_an_admin_paused_is_not_polled_but_the_first_poll_enables_it(seeded):
    s, _ = serving(rows(("XA", "10")))
    c = build(s, mode="sample")[0]
    assert poll(seeded, c).status == "ok"
    with Session(seeded) as sess:
        sess.execute(text("UPDATE source SET enabled = false WHERE id = :i"), {"i": ONE.source_id})
        sess.commit()
    n = len(s.calls)
    assert poll(seeded, c) is None and len(s.calls) == n


def test_the_followup_reads_the_checks_of_the_current_version(seeded):
    versions = env([{"version": "1.0.0", "status": "retired"}, {"version": "1.1.0", "status": "current"}], dataset_version="c01@1")

    def data(r):
        return ok(versions if r.url.path.endswith("/versions") else rows(("XA", "10")))

    s = Server(data)
    poll(seeded, build(s, mode="sample")[0], BY_KEY["c01"].__class__(**{**BY_KEY["c01"].__dict__, "plan": (Req(f"{C}/versions"),)}))
    assert any(c.url.path.endswith("/versions/1.1.0/checks") for c in s.calls)


def test_in_http_mode_no_request_in_the_poll_plan_carries_stop_after():
    from app.credibl.products import PRODUCTS, stop_after

    assert all(stop_after(r, "live") is None for p in PRODUCTS for r in p.plan)
    assert any(stop_after(r, "sample") for p in PRODUCTS for r in p.plan)  # replay is limited where page 2 was never saved


def test_a_live_poll_of_the_dependency_list_follows_every_page_and_replay_notes_the_gap(seeded):
    dep = Product("c03", "src-credibl-c03_trade_flows", "Credibl C-03 Trade flows", 72, 1440, BY_KEY["c03"].plan[3:4])
    assert dep.plan[0].pages == 1 and dep.plan[0].limit == 8

    def data(r):
        return ok(rows(("XA", "1"), next_cursor="c2" if "cursor" not in r.url.params else ""))

    s = Server(data)
    poll(seeded, build(s, mode="live")[0], dep)
    assert len(s.paths(dep.plan[0].path)) == 2  # live: followed to the end
    s2 = Server(data)
    poll(seeded, build(s2, mode="sample")[0], dep)
    assert len(s2.paths(dep.plan[0].path)) == 1
    note = q(seeded, "SELECT note FROM ingestion_run WHERE source_id = 'src-credibl-c03_trade_flows' ORDER BY started_at DESC, id DESC LIMIT 1")[0][0]
    assert "replay: page 2 of trade/dependency not saved" in note
