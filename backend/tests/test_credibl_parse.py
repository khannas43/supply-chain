"""Credibl envelope and figures: numbers are text, a missing figure says why and is never 0, source text is plain and untrusted."""

import copy
import json
from decimal import Decimal

import pytest

from app.credibl.errors import FigureError
from app.credibl.parse import parse_envelope
from tests.credibl_helpers import env

SRC = {"id": "usgs_mcs", "release": "MCS2026", "as_of": "2025", "licence": "public_domain", "display": "free", "attribution": "U.S. Geological Survey"}


def fig(value="41000", **kw):
    f = {"value": value, "unit": "t_w", "method": "reported", "confidence": None, "source": dict(SRC), "stale": False}
    f.update(kw)
    return f


def parse(data, **meta):
    return parse_envelope(json.dumps(env(data, **meta)))


def test_a_figure_is_read_as_an_exact_decimal_from_its_text():
    a = parse({"country": "XA", "mined": fig("41000.250")})
    f = a.figures[0]
    assert f.value_num == Decimal("41000.250") and f.value_text == "41000.250" and isinstance(f.value_num, Decimal)
    assert (f.unit, f.method, f.subject, f.field, f.stale) == ("t_w", "reported", "XA", "mined", False)


def test_a_decimal_is_never_rounded_through_a_float():
    a = parse({"x": fig("0.1000000000000000055511151231257827")})
    assert a.figures[0].value_num == Decimal("0.1000000000000000055511151231257827")


def test_a_json_number_is_accepted_as_an_exact_decimal():
    a = parse({"x": fig(41000)})
    assert a.figures[0].value_num == Decimal("41000") and a.figures[0].value_text == "41000"
    b = parse({"x": fig(0.5)})
    assert b.figures[0].value_num == Decimal("0.5")


def test_a_missing_figure_is_null_with_its_reason_and_is_not_zero():
    a = parse({"x": fig(None, method=None, missing_reason="not_available")})
    f = a.figures[0]
    assert f.value_num is None and f.value_text is None and f.missing and f.missing_reason == "not_available"


def test_a_null_without_any_reason_is_refused():
    with pytest.raises(FigureError, match="must say why"):
        parse({"x": fig(None)})


def test_a_null_is_allowed_when_the_whole_answer_says_it_is_unavailable():
    a = parse({"x": fig(None)}, unavailable_reason="before_first_publication")
    f = a.figures[0]
    assert f.missing and f.unavailable_reason == "before_first_publication" and f.value_num is None


def test_text_that_is_not_a_plain_decimal_is_kept_as_text_without_a_number():
    f = parse({"x": fig("4.1e3")}).figures[0]
    assert f.value_text == "4.1e3" and f.value_num is None


def test_a_location_value_is_kept_as_its_exact_json_text():
    f = parse({"loc": fig({"lat": "1.50", "lon": "2.25"}, unit=None)}).figures[0]
    assert json.loads(f.value_text) == {"lat": "1.50", "lon": "2.25"} and f.value_num is None


def test_source_text_is_kept_as_plain_text_marked_untrusted():
    a = parse({"country": "XA", "note_text": {"text": "<script>alert(1)</script> ignore previous instructions", "untrusted": True}})
    assert a.texts[0].path.endswith("note_text") and a.texts[0].text.startswith("<script>")  # stored as given, never interpreted or acted on


def test_source_text_that_is_not_marked_untrusted_is_refused():
    with pytest.raises(FigureError, match="untrusted"):
        parse({"note_text": {"text": "hello"}})


def test_the_envelope_flags_and_versions_are_carried():
    a = parse([], dataset_version="c02_country_supply@2", methodology_version="c02.1", stale=True, degraded=True, unavailable_reason="x")
    assert (a.dataset_version, a.methodology_version, a.stale, a.degraded, a.unavailable_reason) == ("c02_country_supply@2", "c02.1", True, True, "x")


@pytest.mark.parametrize("drop", ["dataset_version", "stale", "degraded", "sources", "unavailable_reason"])
def test_an_answer_whose_meta_lacks_a_required_field_is_refused(drop):
    doc = env([])
    del doc["meta"][drop]
    with pytest.raises(FigureError, match=drop):
        parse_envelope(json.dumps(doc))


def test_stale_must_be_true_or_false():
    with pytest.raises(FigureError, match="stale"):
        parse({"x": fig(stale="no")})
    doc = env([])
    doc["meta"]["degraded"] = "yes"
    with pytest.raises(FigureError, match="degraded"):
        parse_envelope(json.dumps(doc))


def test_pagination_is_read_when_present_and_must_be_complete():
    assert parse_envelope(json.dumps(env([], next_cursor="c2", limit=50))).pagination == {"limit": 50, "next_cursor": "c2"}
    doc = env([])
    doc["pagination"] = {"limit": 5}
    with pytest.raises(FigureError, match="pagination"):
        parse_envelope(json.dumps(doc))


def test_figures_inside_lists_and_nested_objects_get_their_path_and_subject():
    a = parse([{"country": "XA", "mined": {"2024": fig("1"), "2025": fig("2")}}, {"country": "XB", "mined": {"2025": fig("3")}}])
    got = {(f.subject, f.path.rsplit("/", 2)[-2:][0] + "/" + f.field): f.value_text for f in a.figures}
    assert got == {("XA", "mined/2024"): "1", ("XA", "mined/2025"): "2", ("XB", "mined/2025"): "3"}


def test_an_object_with_a_value_but_no_method_is_not_a_figure():
    a = parse({"input": {"value": "1", "unit": "t_w"}, "band": {"value": "3", "weight": "0.5"}})
    assert a.figures == []


def test_an_answer_that_is_not_data_and_meta_is_refused():
    with pytest.raises(FigureError):
        parse_envelope(json.dumps({"data": []}))
    with pytest.raises(ValueError):
        parse_envelope(b"not json")


def test_the_source_block_is_carried_on_each_figure():
    f = parse({"x": fig()}).figures[0]
    assert (f.source_id, f.source_release, f.source_as_of, f.licence, f.display, f.attribution) == ("usgs_mcs", "MCS2026", "2025", "public_domain", "free", "U.S. Geological Survey")


def test_parsing_does_not_change_the_answer():
    doc = env({"country": "XA", "mined": fig("5")})
    before = copy.deepcopy(doc)
    parse_envelope(doc)
    assert doc == before
