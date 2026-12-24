"""D-04: a full poll of every enabled product finishes inside its interval, within the supplier's limit of 600 calls a minute.

Two measurements, both recorded by this test (run it with -s to see the table):
1. the calls a full poll really makes (every request sent, counted at the request layer; the shared call budget only meters POST batches, so it is not what is counted), in replay (the saved answers; each list stops after the pages that were saved);
2. the worst case for a live poll: every request in each product's live plan reads the largest number of pages the client allows (MAX_PAGES).
Each is turned into time at the supplier's limit (calls / 600 a minute) and, with a pessimistic one second for every call made one after another, into the time the
worker would be busy. Each time has to be well inside the product's interval. No network is used."""

import time
from datetime import UTC, datetime

import pytest
from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl import client as client_mod, get_client
from app.credibl.client import MAX_PAGES, CallBudget
from app.credibl.poll import poll_due
from app.credibl.products import PRODUCTS, minutes, plan_for

NOW = datetime(2026, 11, 9, 9, 0, tzinfo=UTC)
LIMIT_PER_MINUTE = 600
SECONDS_PER_CALL = 1.0  # a pessimistic latency for a call made after another call


def all_on() -> Settings:
    return Settings(credibl_mode="replay", **{f"credibl_{p.key}_enabled": True for p in PRODUCTS})


def test_a_full_replay_poll_of_every_enabled_product_fits_in_one_minute_of_budget_and_inside_every_interval(seeded, monkeypatch):
    s = all_on()
    client = get_client(s)
    sent: list[str] = []
    real_send = client.req.send

    def counting_send(method, url, **kw):
        if "/oauth/token" not in url:
            sent.append(url)
        return real_send(method, url, **kw)

    monkeypatch.setattr(client.req, "send", counting_send)
    started = time.perf_counter()
    spent: dict[str, int] = {}
    with Session(seeded) as session:
        for p in PRODUCTS:
            before = len(sent)
            from app.credibl.poll import poll_product
            res = poll_product(session, client, p)
            session.commit()
            assert res is not None and res.status in ("ok", "partial"), (p.key, res and res.errors)
            spent[p.key] = len(sent) - before
    wall = time.perf_counter() - started
    total = len(sent)
    print(f"\nreplay full poll: {total} calls in {wall:.1f} s of this machine's time")
    for p in PRODUCTS:
        n = spent[p.key]
        busy = n * SECONDS_PER_CALL
        print(f"  {p.key:6} {n:3d} calls  {n / LIMIT_PER_MINUTE * 60:5.1f} s at the 600-a-minute limit  {busy:5.0f} s at {SECONDS_PER_CALL:.0f} s a call  interval {minutes(s, p)} min")
        assert n > 0
        assert busy < minutes(s, p) * 60 / 10, f"{p.key}: the poll must take well under a tenth of its interval"
    assert total <= LIMIT_PER_MINUTE, "every product in one pass stays inside one minute of the limit"


def test_the_live_worst_case_also_finishes_inside_every_interval():
    s = all_on()
    worst_total = 0
    print()
    for p in PRODUCTS:
        reqs = plan_for(p, "live", now=NOW)
        calls = len(reqs) * MAX_PAGES  # every request reads the most pages the client allows (the real lists are far shorter)
        worst_total += calls
        minutes_at_limit = calls / LIMIT_PER_MINUTE
        busy_min = calls * SECONDS_PER_CALL / 60
        print(f"  {p.key:6} {len(reqs):2d} requests, worst case {calls:4d} calls  {minutes_at_limit:4.1f} min at the limit  {busy_min:5.1f} min at {SECONDS_PER_CALL:.0f} s a call  interval {minutes(s, p)} min")
        assert busy_min < minutes(s, p) / 4, f"{p.key}: even the worst case must stay inside a quarter of its interval"
    print(f"  every product, worst case: {worst_total} calls = {worst_total / LIMIT_PER_MINUTE:.1f} min at the limit")
    assert worst_total / LIMIT_PER_MINUTE < min(minutes(s, p) for p in PRODUCTS), "the whole worst-case pass is shorter than the shortest interval"


def test_a_pass_that_would_pass_the_limit_is_refused_not_sent():
    budget = CallBudget(clock=lambda: 0.0)
    budget.spend(LIMIT_PER_MINUTE)
    with pytest.raises(Exception) as e:
        budget.spend(1)
    assert "limit of 600" in str(e.value)
