#!/usr/bin/env python3
"""First live Credibl call: one page of each delivered product, contract checks, a short difference report.

Reads CREDIBL_MODE, CREDIBL_BASE_URL, CREDIBL_CLIENT_ID and CREDIBL_CLIENT_SECRET from the environment.
If http mode is missing any of those, it raises ConfigError and sends nothing. Never prints the secret.

  CREDIBL_MODE=http python3 scripts/credibl-first-live.py
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "backend" / "tests"))

from app.config import Settings  # noqa: E402
from app.credibl.errors import ConfigError, CreditblError  # noqa: E402
from app.credibl.factory import get_client  # noqa: E402
from app.credibl.first_live import refuse_if_unready  # noqa: E402
from app.credibl.products import BY_KEY, live_plan  # noqa: E402
import credibl_contract_lib as lib  # noqa: E402

PRODUCTS = ("health", "c01", "c02", "c03", "c04", "c05", "c07")


def _settings() -> Settings:
    return Settings()


def _check(method: str, path: str, body: dict) -> dict:
    doc = lib.openapi()
    template, op = lib.operation_for(doc, method, path)
    if op is None:
        return {"path": path, "error": "path is not in draft v0.1"}
    schema = lib.response_schema(doc, op)
    schema_errs = lib.schema_errors(doc, schema, body) if schema else ["no 200 JSON schema"]
    extra = lib.unknown_fields(doc, schema, body) if schema else []
    accepted = set(lib.baseline().get(f"{method} {template}", []))
    added = [f for f in extra if f not in accepted]
    missing = [e for e in schema_errs if "is a required property" in e or "required" in e.lower()]
    types = [e for e in schema_errs if e not in missing]
    return {
        "path": path,
        "template": template,
        "fields_added": added,
        "fields_missing": missing,
        "type_changes": types,
        "schema_errors": schema_errs,
    }


def main() -> int:
    s = _settings()
    try:
        refuse_if_unready(s)
        client = get_client(s)
    except ConfigError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    if client is None:
        print("no Credibl client; no request was sent", file=sys.stderr)
        return 2

    now = datetime.now(UTC)
    rows = []
    health_req = live_plan(BY_KEY["health"], now=now)[0]
    try:
        health = client.get(health_req.path, health_req.p, auth=False)
        rows.append({"product": "health", **_check("GET", health_req.path, health.json)})
    except CreditblError as exc:
        rows.append({"product": "health", "path": health_req.path, "error": str(exc)})

    for key in PRODUCTS:
        if key == "health":
            continue
        product = BY_KEY[key]
        req = live_plan(product, now=now)[0]
        try:
            pages = client.read(req.path, req.p, limit=req.limit, stop_after=1)
            body = pages[0].json if pages else {}
            rows.append({"product": key, **_check("GET", req.path, body if isinstance(body, dict) else {})})
        except CreditblError as exc:
            rows.append({"product": key, "path": req.path, "error": str(exc)})

    # Extra draft v0.1 paths: built to draft v0.1, check on first live call. Screens do not switch to these in this slice.
    extras = [
        ("c01", next(r for r in live_plan(BY_KEY["c01"], now=now) if r.path.endswith("/convert"))),
        ("c02", next(r for r in live_plan(BY_KEY["c02"], now=now) if r.path.endswith("/countries/CN"))),
    ]
    for key, req in extras:
        try:
            pages = client.read(req.path, req.p, limit=req.limit, stop_after=1)
            body = pages[0].json if pages else {}
            rows.append({"product": key, **_check("GET", req.path, body if isinstance(body, dict) else {})})
        except CreditblError as exc:
            rows.append({"product": key, "path": req.path, "error": str(exc)})

    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    out = ROOT / "docs" / "agent-reports" / f"{stamp}-credibl-first-live.md"
    lines = [
        f"# Credibl first live call ({stamp})",
        "",
        "One page of each delivered product, checked against draft v0.1. The secret is not in this report.",
        "",
        "| Product | Path | Fields added | Fields missing | Type changes | Notes |",
        "|---|---|---|---|---|---|",
    ]
    failed = False
    for r in rows:
        if r.get("error"):
            failed = True
            lines.append(f"| {r['product']} | {r.get('path', '')} |  |  |  | {r['error']} |")
            continue
        added, missing, types = r.get("fields_added") or [], r.get("fields_missing") or [], r.get("type_changes") or []
        if added or missing or types or r.get("schema_errors"):
            failed = True
        lines.append(
            f"| {r['product']} | {r['path']} | {', '.join(added) or 'none'} | {', '.join(missing) or 'none'} | {', '.join(types) or 'none'} | |"
        )
    lines += ["", "Raw:", "```json", json.dumps(rows, indent=2), "```", ""]
    out.write_text("\n".join(lines))
    print(out)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
