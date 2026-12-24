"""C-08 export controls, C-11 sea routes, C-12 site hazards: the known questions, the switches, and a live-style poll with scripted answers. No network."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl.poll import ensure_sources, poll_product
from app.credibl.products import BY_KEY, C, SOURCE_IDS, enabled, path_allowed, plan_for
from app.credibl.read import latest_answers, question_ok
from tests.credibl_helpers import Server, build, env, ok

NOW = datetime(2026, 12, 24, tzinfo=UTC)
KEYS = ("c08", "c11", "c12")


def test_each_new_product_has_its_own_switch_off_by_default_and_a_source_row():
    s = Settings()
    assert not any(enabled(s, BY_KEY[k]) for k in KEYS)
    on = Settings(credibl_c08_enabled=True, credibl_c11_enabled=True, credibl_c12_enabled=True)
    assert all(enabled(on, BY_KEY[k]) for k in KEYS)
    assert {"src-credibl-c08_export_controls", "src-credibl-c11_sea_routes", "src-credibl-c12_site_hazard"} <= set(SOURCE_IDS)


def test_the_plans_read_the_lists_and_the_methodology_notes():
    paths = {k: [r.path for r in BY_KEY[k].plan] for k in KEYS}
    assert paths["c08"] == [f"{C}/export-controls/notices", f"{C}/export-controls/measures", f"{C}/export-controls/methodology"]
    assert paths["c11"] == [f"{C}/sea-routes/lanes", f"{C}/sea-routes/chokepoints", f"{C}/sea-routes/methodology"]
    assert paths["c12"] == [f"{C}/site-hazards", f"{C}/site-hazards/methodology"]


def test_item_questions_are_known_and_foreign_ones_are_not():
    for key, ok_paths, bad in (
        ("c08", [f"{C}/export-controls/notices/n1", f"{C}/export-controls/measures/n1/m1"], [f"{C}/sea-routes/lanes", f"{C}/site-hazards"]),
        ("c11", [f"{C}/sea-routes/lanes/CN-GB", f"{C}/sea-routes/chokepoints/dover_strait"], [f"{C}/export-controls/notices", f"{C}/entities"]),
        ("c12", [f"{C}/site-hazards/at-mittersill", f"{C}/site-hazards/methodology"], [f"{C}/sea-routes/lanes", f"{C}/sites"]),
    ):
        for p in ok_paths:
            assert path_allowed(BY_KEY[key], p, now=NOW), p
            assert question_ok(key, p, None), p
        for p in bad:
            assert not path_allowed(BY_KEY[key], p, now=NOW), p


def test_a_poll_stores_each_list_with_its_dataset_version(engine):
    docs = {
        f"{C}/site-hazards": env([{"id": "at-mittersill", "hazards": {}}], dataset_version="c12_site_hazard@2", next_cursor=""),
        f"{C}/site-hazards/methodology": env({"status": "proposed", "version": "c12.exposure.1"}, dataset_version="c12_site_hazard@2"),
    }
    server = Server(data=lambda r: ok(docs.get(r.url.path, env([]))))
    client, _ = build(server)
    with Session(engine) as s:
        ensure_sources(s)
        res = poll_product(s, client, BY_KEY["c12"])
        s.commit()
        assert res is not None and res.status == "ok" and res.stored == 2, (res.status, res.errors)
        stored = {r["path"]: r for r in latest_answers(s, "c12")}
        assert stored[f"{C}/site-hazards"]["dataset_version"] == "c12_site_hazard@2"
        assert plan_for(BY_KEY["c12"], "live", now=NOW) == BY_KEY["c12"].plan
