"""Replay keeps the saved-sample plan; http uses latest year, rolling months, and every page."""

from datetime import UTC, datetime

from app.credibl.products import BY_KEY, C, live_plan, plan_for, rolling_months, stop_after
from app.credibl.replay import load_mock, load_saved
from app.config import Settings
from app.credibl import get_client

NOW = datetime(2026, 11, 9, 9, 0, tzinfo=UTC)


def test_replay_keeps_the_fixed_sample_plan():
    p = BY_KEY["c02"]
    assert plan_for(p, "sample", now=NOW) == p.plan
    assert plan_for(p, "simulated", now=NOW) == p.plan
    years = [dict(r.params).get("year") for r in p.plan if r.path.endswith("/countries")]
    assert years == ["2025", "2021"]


def test_http_uses_the_live_plan_with_latest_year_and_no_page_cap():
    p = BY_KEY["c02"]
    live = plan_for(p, "live", now=NOW)
    years = [dict(r.params).get("year") for r in live if r.path.endswith("/countries")]
    assert "2025" in years
    assert all(r.pages is None for r in live)
    prod = next(r for r in live if r.path.endswith("/production"))
    assert dict(prod.params) == {"from": "2021", "to": "2025"}


def test_c04_live_plan_uses_rolling_complete_months():
    frm, to = rolling_months(NOW)
    assert (frm, to) == ("2026-08", "2026-10")
    live = live_plan(BY_KEY["c04"], now=NOW)
    ferro = next(r for r in live if r.path.endswith("/eu_import_uv_ferro_tungsten"))
    assert dict(ferro.params) == {"from": "2026-08", "to": "2026-10"}


def test_c03_live_plan_follows_every_page():
    live = live_plan(BY_KEY["c03"], now=NOW)
    dep = next(r for r in live if r.path.endswith("/trade/dependency"))
    assert dep.pages is None
    replay = next(r for r in BY_KEY["c03"].plan if r.path.endswith("/trade/dependency"))
    assert replay.pages == 1
    assert stop_after(replay, "sample") == 1 and stop_after(dep, "live") is None


def test_the_live_c02_plan_has_a_saved_replay_answer_when_the_year_is_2025():
    c = get_client(Settings(credibl_mode="replay"))
    for req in live_plan(BY_KEY["c02"], now=NOW):
        pages = c.read(req.path, req.p, limit=req.limit, stop_after=stop_after(req, "sample"))
        assert pages and pages[0].status == 200, req.path


def test_the_live_c02_plan_matches_the_mock_at_year_2025():
    c = get_client(Settings(credibl_mode="mock"))
    for req in live_plan(BY_KEY["c02"], now=NOW):
        assert c.read(req.path, req.p)[0].status == 200, (req.path, req.p)


def test_c01_replay_plan_includes_the_apt_form():
    assert any(r.path == f"{C}/forms/apt" for r in BY_KEY["c01"].plan)
    c = get_client(Settings(credibl_mode="replay"))
    assert c.get(f"{C}/forms/apt").status == 200
    load_saved()
    load_mock()


def test_item5_paths_are_on_the_replay_and_live_plans():
    """Built to draft v0.1, check on first live call: convert, one country, site detail, producer and country scores."""
    replay_c01 = {r.path for r in BY_KEY["c01"].plan}
    live_c01 = {r.path for r in live_plan(BY_KEY["c01"], now=NOW)}
    assert f"{C}/convert" in replay_c01 and f"{C}/convert" in live_c01
    assert f"{C}/countries/CN" in {r.path for r in BY_KEY["c02"].plan}
    assert f"{C}/countries/CN" in {r.path for r in live_plan(BY_KEY["c02"], now=NOW)}
    for site in ("gb-hemerdon", "kr-sangdong", "cn-shizhuyuan", "vn-nui-phao-refinery"):
        assert f"{C}/sites/{site}" in {r.path for r in BY_KEY["c05"].plan}
    for site in ("gb-hemerdon", "cn-xinglukeng"):
        assert f"{C}/scores/producers/{site}" in {r.path for r in BY_KEY["c07"].plan}
    for cc in ("CN", "RU", "KR"):
        assert f"{C}/scores/countries/{cc}" in {r.path for r in BY_KEY["c07"].plan}


def test_item5_replay_paths_have_saved_answers():
    c = get_client(Settings(credibl_mode="replay"))
    for key in ("c01", "c02", "c05", "c07"):
        for req in BY_KEY[key].plan:
            pages = c.read(req.path, req.p, limit=req.limit, stop_after=stop_after(req, "sample"))
            assert pages and pages[0].status == 200, (key, req.path, req.p)
