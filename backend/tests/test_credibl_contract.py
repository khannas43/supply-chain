"""Credibl contract: every saved answer matches the draft OpenAPI response schema, parses with our parser, and adds no unnamed field.

The draft's schemas do not forbid extra fields, so a second check lists fields the schema does not name; the committed baseline holds those
accepted today (all in C-05 and C-07 samples), and anything else fails. When Credibl sends the new collection (the products at version 2),
the same tests compare its shapes against the same draft until a newer OpenAPI file is saved.
"""

import copy
import json

import pytest

from app.credibl.errors import FigureError
from app.credibl.parse import parse_envelope
from tests import credibl_contract_lib as lib

DOC = None


def doc():
    global DOC
    DOC = DOC or lib.openapi()
    return DOC


CASES = [(coll, label, m, path, query, body) for coll in ("postman-10dec.json", "postman-13dec.json") for label, m, path, query, body in lib.saved_answers(coll)]
IDS = [f"{c.split('-')[1].split('.')[0]}:{l}" for c, l, *_ in CASES]


def op_schema(method, path):
    template, op = lib.operation_for(doc(), method, path)
    assert op is not None, f"{method} {path} is not in the draft API file"
    schema = lib.response_schema(doc(), op)
    assert schema is not None, f"{template} has no 200 JSON response in the draft"
    return template, schema


def test_the_saved_answers_are_present_and_numerous():
    assert len(CASES) >= 85


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_a_saved_answer_matches_the_draft_response_schema(case):
    _, label, method, path, _, body = case
    _, schema = op_schema(method, path)
    assert lib.schema_errors(doc(), schema, json.loads(body)) == [], label


ENVELOPES = [(c, i) for c, i in zip(CASES, IDS) if c[2] == "GET"]  # the token answer is not an envelope


@pytest.mark.parametrize("case", [c for c, _ in ENVELOPES], ids=[i for _, i in ENVELOPES])
def test_a_saved_answer_is_accepted_by_our_parser(case):
    parsed = parse_envelope(case[5])
    assert "dataset_version" in parsed.meta and isinstance(parsed.figures, list)


def test_the_fields_the_draft_does_not_name_are_exactly_the_accepted_baseline():
    seen: dict[str, set] = {}
    for _, label, method, path, _, body in CASES:
        template, schema = op_schema(method, path)
        extra = lib.unknown_fields(doc(), schema, json.loads(body))
        if extra:
            seen.setdefault(f"{method} {template}", set()).update(extra)
    assert {k: sorted(v) for k, v in seen.items()} == lib.baseline(), "an answer carries a field the draft does not name (or one the baseline lists is gone)"


def _first(method_path_part):
    return next(c for c in CASES if method_path_part in c[3] and c[0] == "postman-10dec.json")


def test_the_checker_catches_a_deleted_missing_reason():
    case = next(c for c in CASES if '"missing_reason"' in c[5])
    body = json.loads(case[5])

    def strip(o):
        if isinstance(o, dict):
            o.pop("missing_reason", None)
            for v in o.values():
                strip(v)
        elif isinstance(o, list):
            for v in o:
                strip(v)

    strip(body)
    with pytest.raises(FigureError, match="must say why"):
        parse_envelope(body)  # the parser refuses a missing figure with no reason


def test_the_checker_catches_a_json_number_where_text_is_required():
    case = _first("/reserves")
    body = json.loads(case[5])
    row = body["data"][0]
    row["reserves"]["value"] = 123
    _, schema = op_schema(case[2], case[3])
    assert lib.schema_errors(doc(), schema, body)
    parsed = parse_envelope(body)
    assert any(str(f.value_num) == "123" for f in parsed.figures)


def test_the_checker_catches_an_unknown_field():
    case = _first("/reserves")
    body = copy.deepcopy(json.loads(case[5]))
    body["data"][0]["surprise"] = "x"
    template, schema = op_schema(case[2], case[3])
    assert "/data/[]/surprise" in lib.unknown_fields(doc(), schema, body)
    assert "/data/[]/surprise" not in lib.baseline().get(f"{case[2]} {template}", [])


def test_the_checker_catches_a_missing_required_field():
    case = _first("/reserves")
    body = json.loads(case[5])
    del body["meta"]["dataset_version"]
    _, schema = op_schema(case[2], case[3])
    assert any("dataset_version" in e for e in lib.schema_errors(doc(), schema, body))
