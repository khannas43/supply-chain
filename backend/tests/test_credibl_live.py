"""Live fixtures: parsers accept the 20 Dec shape; adapters keep screen ids and never turn a null into 0."""

import json
from decimal import Decimal
from pathlib import Path

from app.credibl.adapt import INDICATOR_LABEL, LICENCE_NOT_STATED, adapt_envelope
from app.credibl.parse import parse_envelope
from app.credibl.replay import SAMPLES, load_live

LIVE = SAMPLES / "live"


def _answers():
    answers, _ = load_live(LIVE)
    return answers


def _body(suffix: str, query: str = ""):
    answers = _answers()
    return next(b for k, b in answers.items() if k[1].endswith(suffix) and k[2] == query)


def test_every_live_fixture_is_accepted_by_our_parser():
    for key, body in _answers().items():
        parsed = parse_envelope(body)
        assert "dataset_version" in parsed.meta, key


def test_a_null_unit_or_missing_reason_on_a_present_value_is_kept_null():
    parsed = parse_envelope(_body("/scores/countries"))
    assert any(f.unit is None for f in parsed.figures)
    assert any(f.value_text is not None and f.missing_reason is None for f in parsed.figures)


def test_c07_live_ids_map_to_the_ids_the_screens_already_use():
    adapted = adapt_envelope("c07", json.loads(_body("/scores/countries")))
    ids = {ing["indicator"] for row in adapted["data"] for ing in row["ingredients"]}
    assert "mine_share" not in ids and "feedstock_reliance" not in ids
    assert {"mine_production_share", "feedstock_import_reliance"} <= ids
    names = {ing["name"] for row in adapted["data"] for ing in row["ingredients"]}
    assert set(INDICATOR_LABEL.values()) <= names
    row = adapted["data"][0]
    assert row.get("computed_at")
    assert all(isinstance(m, dict) and "indicator" in m for m in row["coverage"]["missing"])
    tax = next(
        ing["taxonomy"]["register"][0]
        for ing in row["ingredients"]
        if ing.get("taxonomy") and ing["taxonomy"].get("register")
    )
    assert "code" in tax and "name" in tax


def test_a_null_c07_missing_reason_is_not_shown_as_a_figure():
    adapted = adapt_envelope("c07", json.loads(_body("/scores/countries")))
    saw_null = False
    for row in adapted["data"]:
        for ing in row["ingredients"]:
            val = ing.get("value") or {}
            if val.get("value") is None:
                saw_null = True
                assert val.get("missing_reason") or row.get("missing_reason") or adapted["meta"].get("unavailable_reason")
                assert val.get("value") != 0 and val.get("value") != "0"
            if val.get("missing_reason"):
                assert val.get("value") is None
                assert val.get("value") != 0 and val.get("value") != "0"
    assert saw_null


def test_a_null_c04_licence_is_licence_not_stated_and_not_open():
    adapted = adapt_envelope("c04", json.loads(_body("/prices")))
    licences = [row.get("licence") for row in adapted["data"]]
    assert LICENCE_NOT_STATED in licences
    assert None not in licences
    assert all(lic != "public" and lic != "open" for lic in licences if lic == LICENCE_NOT_STATED)
    for row in adapted["data"]:
        assert row.get("currency") and row.get("per")


def test_c05_release_comes_from_source_latest_release():
    adapted = adapt_envelope("c05", json.loads(_body("/sites")))
    assert adapted["meta"].get("release")


def test_unpublished_c03_partners_get_a_null_total_not_zero():
    adapted = adapt_envelope("c03", json.loads(_body("/trade/countries/US/partners", "direction=imports&product=apt&year=2025")))
    total = adapted["meta"]["total"]["tungsten_t"]
    assert total["value"] is None
    assert total["missing_reason"]
    assert total["value"] != 0 and total["value"] != "0"
    assert adapted["data"] == []


def test_live_c07_history_is_the_months_object_the_screen_reads():
    adapted = adapt_envelope("c07", json.loads(_body("/scores/history", "subject=country:CN")))
    data = adapted["data"]
    assert isinstance(data, dict)
    assert isinstance(data.get("months"), list) and len(data["months"]) == 12
    assert data["months"][0]["month"] == "2026-11"
    assert data["months"][-1]["month"] == "2025-12"
    assert data["methodology_version"]


def test_live_c07_methodology_is_the_country_record_the_screen_reads():
    adapted = adapt_envelope("c07", json.loads(_body("/scores/methodology")))
    data = adapted["data"]
    assert isinstance(data, dict)
    assert data.get("version") == "c07.country.1"
    assert data.get("status") == "proposed"


def test_a_json_number_on_a_live_shaped_figure_parses_as_a_decimal():
    body = json.loads(_body("/reserves"))
    fig = body["data"][0]["reserves"]
    if isinstance(fig.get("value"), str) and fig["value"].isdigit():
        fig["value"] = int(fig["value"])
    parsed = parse_envelope(body)
    assert any(isinstance(f.value_num, Decimal) for f in parsed.figures)


def test_the_live_shape_is_the_parser_contract():
    contract = json.loads((Path(__file__).parent / "fixtures" / "credibl_live_contract.json").read_text())
    scores = json.loads(_body("/scores/countries"))
    ids = {ing["indicator"] for row in scores["data"] for ing in row["ingredients"]}
    assert set(contract["c07_indicators_live"]) <= ids
    adapted = adapt_envelope("c07", scores)
    mapped = {ing["indicator"] for row in adapted["data"] for ing in row["ingredients"]}
    assert set(contract["c07_indicators_screens"]) <= mapped
    prices = json.loads(_body("/prices"))
    for row in prices["data"]:
        for field in contract["c04_series_fields"]:
            assert field in row
    sites = json.loads(_body("/sites"))
    assert any(isinstance(s, dict) and s.get("latest_release") for s in sites["meta"].get("sources") or [])
    assert scores["meta"].get("month")


def test_replay_and_parse_do_not_open_a_network_socket(monkeypatch):
    import socket

    def blocked(*_a, **_k):
        raise AssertionError("a Credibl test reached the network")

    monkeypatch.setattr(socket, "create_connection", blocked)
    monkeypatch.setattr(socket.socket, "connect", blocked)
    answers, _ = load_live()
    for body in list(answers.values())[:5]:
        parse_envelope(body)
