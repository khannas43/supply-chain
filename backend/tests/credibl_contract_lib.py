"""Contract helpers: the draft OpenAPI file, the saved answers, a schema check and a walker that reports fields the draft does not name.

The draft schemas do not forbid extra fields, so a plain schema check cannot see a field that was added. The walker lists every field in an
answer that its schema does not name; the committed baseline holds the ones accepted today, and any other fails the test.
"""

import json
import re
from pathlib import Path

from jsonschema import Draft202012Validator

SAMPLES = Path(__file__).resolve().parents[1] / "seed" / "credibl-samples"
BASELINE = Path(__file__).parent / "fixtures" / "credibl_drift_baseline.json"
MISSING = "The saved Credibl answers are missing. Run scripts/sync-credibl-backend-samples.sh from the repository root."


def openapi() -> dict:
    f = SAMPLES / "openapi.json"
    assert f.exists(), MISSING
    return json.loads(f.read_text())


def _flat(items):
    for i in items:
        if "item" in i:
            yield from _flat(i["item"])
        else:
            yield i


def saved_answers(name: str):
    """(label, method, path, query, body) for every saved 200 answer in a collection."""
    f = SAMPLES / name
    assert f.exists(), MISSING
    for item in _flat(json.loads(f.read_text())["item"]):
        req = item["request"]
        raw = req["url"]["raw"] if isinstance(req["url"], dict) else req["url"]
        m = re.match(r"\{\{base_url\}\}([^?]*)\??(.*)", raw)
        path, query = (m.group(1), m.group(2)) if m else (raw, "")
        for r in item.get("response", []):
            if r.get("code") == 200 and r.get("body"):
                yield (f"{req['method']} {path}" + (f"?{query}" if query else ""), req["method"], path, query, r["body"])
                break


def _template_regex(t: str) -> re.Pattern:
    return re.compile("^" + re.sub(r"\{[^/]+\}", "[^/]+", t) + "$")


def operation_for(doc: dict, method: str, path: str):
    """(template, operation) whose template matches the concrete path; literal templates win over parameterised ones."""
    hits = [(t, p[method.lower()]) for t, p in doc["paths"].items() if method.lower() in p and _template_regex(t).match(path)]
    hits.sort(key=lambda h: h[0].count("{"))
    return hits[0] if hits else (None, None)


def response_schema(doc: dict, op: dict, status: str = "200") -> dict | None:
    r = op.get("responses", {}).get(status)
    if not r:
        return None
    return r.get("content", {}).get("application/json", {}).get("schema")


def with_components(doc: dict, schema: dict) -> dict:
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema, "components": doc["components"]}


def schema_errors(doc: dict, schema: dict, body) -> list[str]:
    v = Draft202012Validator(with_components(doc, schema))
    return sorted(f"{'/'.join(str(p) for p in e.absolute_path)}: {e.message[:140]}" for e in v.iter_errors(body))


def _deref(doc: dict, s):
    seen = 0
    while isinstance(s, dict) and "$ref" in s and seen < 20:
        node = doc
        for part in s["$ref"].lstrip("#/").split("/"):
            node = node[part]
        s, seen = node, seen + 1
    return s


def unknown_fields(doc: dict, schema, body, where: str = "") -> list[str]:
    """Fields in body that the schema does not name (and does not allow through additionalProperties). Union of oneOf/anyOf/allOf branches."""
    out: list[str] = []
    schema = _deref(doc, schema)
    if not isinstance(schema, dict):
        return out
    branches = [schema]
    for k in ("allOf", "oneOf", "anyOf"):
        if k in schema:
            branches += [_deref(doc, b) for b in schema[k]]
    if isinstance(body, dict):
        props, extra = {}, False
        for b in branches:
            props.update(b.get("properties", {}))
            if b.get("additionalProperties"):
                extra = True
                if isinstance(b["additionalProperties"], dict):
                    props.setdefault("*", b["additionalProperties"])
        for k, v in body.items():
            if k in props:
                out += unknown_fields(doc, props[k], v, f"{where}/{k}")
            elif "*" in props:
                out += unknown_fields(doc, props["*"], v, f"{where}/*")
            elif not extra:
                out.append(f"{where}/{k}")
    elif isinstance(body, list):
        items = next((b["items"] for b in branches if "items" in b), None)
        if items is not None:
            for i, v in enumerate(body[:50]):
                out += unknown_fields(doc, items, v, f"{where}/[]")
    return sorted(set(out))


def baseline() -> dict:
    return json.loads(BASELINE.read_text()) if BASELINE.exists() else {}
