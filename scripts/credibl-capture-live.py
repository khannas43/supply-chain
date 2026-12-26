#!/usr/bin/env python3
"""Capture live Credibl answers once, as fixtures. Never prints a body, a token or the secret.

Reads CREDIBL_MODE, CREDIBL_BASE_URL, CREDIBL_CLIENT_ID and CREDIBL_CLIENT_SECRET from the environment.
Refuses before any request when http mode or a credential is missing.

  CREDIBL_MODE=http python3 scripts/credibl-capture-live.py            # everything the first seven products read
  CREDIBL_MODE=http python3 scripts/credibl-capture-live.py c08 c11 c12  # only these products, added to the saved set (nothing is deleted)

Item answers (one notice, one measure, one lane, one site) are read from the ids in the lists, so replay has them too.
CAPTURE_OUT overrides the output folder (used when the capture runs inside the worker container).
"""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.config import Settings  # noqa: E402
from app.credibl.errors import ConfigError, CreditblError, CreditblProblem  # noqa: E402
from app.credibl.factory import get_client  # noqa: E402
from app.credibl.first_live import refuse_if_unready  # noqa: E402
from app.credibl.products import BY_KEY, live_plan  # noqa: E402

import os  # noqa: E402

OUT = Path(os.environ.get("CAPTURE_OUT") or ROOT / "docs" / "Credibl-20Dec-live")
PRODUCTS = ("health", "c01", "c02", "c03", "c04", "c05", "c07")
ADDED = ("c08", "c11", "c12")  # read one at a time by name; a plain run does not touch them
DUMMY_TOKEN = {"access_token": "replay-live-not-a-secret", "token_type": "Bearer", "expires_in": 3600}


def _settings() -> Settings:
    return Settings()


def _query(params: dict) -> str:
    return "&".join(f"{k}={v}" for k, v in sorted((str(k), str(v)) for k, v in params.items() if v is not None and k != "cursor"))


def _save(index: list, n: int, method: str, path: str, query: str, body: bytes) -> int:
    name = f"{n:03d}.json"
    (OUT / name).write_bytes(body)
    index.append({"method": method, "path": path, "query": query, "file": name})
    print(f"{method} {path}" + (f"?{query}" if query else ""))
    return n + 1


SEGMENTS = {"c08": ("export-controls",), "c11": ("sea-routes",), "c12": ("site-hazards",)}


def _segments(keys) -> list[str]:
    return [seg for k in keys for seg in SEGMENTS[k]]


def _items(key: str, path: str, doc: dict) -> list[str]:
    """Paths of the item answers a list names: one notice, one measure, one lane, one site (at most three of each, so a capture stays small)."""
    rows = [r for r in (doc.get("data") or []) if isinstance(r, dict)][:3]
    if key == "c08" and path.endswith("/export-controls/notices"):
        return [f"{path}/{r['notice_id']}" for r in rows if r.get("notice_id")]
    if key == "c08" and path.endswith("/export-controls/measures"):
        return [f"{path.rsplit('/', 1)[0]}/measures/{r['id'].split('/')[0]}/{r['id'].split('/')[1]}" for r in rows if "/" in str(r.get("id"))]
    if key == "c11" and path.endswith("/sea-routes/lanes"):
        return [f"{path}/{r['id']}" for r in rows if r.get("id")]
    if key == "c12" and path.endswith("/site-hazards"):
        return [f"{path}/{r['site_id'] if r.get('site_id') else r['id']}" for r in rows if r.get("site_id") or r.get("id")]
    return []


def _capture_added(client, wanted, index, n, now) -> None:
    for key in wanted:
        product = BY_KEY[key]
        for req in product.plan:
            pages = client.read(req.path, req.p, limit=req.limit)
            for page in pages:
                q = _query({k: v for k, v in page.params.items() if k != "cursor"})
                n = _save(index, n, "GET", page.path, q, page.body)
            doc = pages[0].json if pages and pages[0].status == 200 else None
            for item in _items(key, req.path, doc) if isinstance(doc, dict) else []:
                try:
                    for page in client.read(item, {}):
                        n = _save(index, n, "GET", page.path, "", page.body)
                except CreditblProblem as exc:
                    print(f"GET {item} status {exc.status}")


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

    wanted = tuple(a for a in sys.argv[1:] if a in ADDED)
    OUT.mkdir(parents=True, exist_ok=True)
    now = datetime.now(UTC)
    index: list[dict] = []
    n = 1
    editions = None
    if wanted:  # add to what is saved
        if (OUT / "index.json").exists():
            index = json.loads((OUT / "index.json").read_text()).get("answers") or []
        index = [a for a in index if not any(a["path"].startswith(f"/v1/commodities/tungsten/{seg}") for seg in _segments(wanted))]
        n = 1 + max((int(a["file"].split(".")[0]) for a in index if a["file"].split(".")[0].isdigit()), default=0)
        try:
            _capture_added(client, wanted, index, n, now)
        except CreditblError as exc:
            print(f"capture stopped: {type(exc).__name__}", file=sys.stderr)
            return 1
        (OUT / "token.json").write_text(json.dumps(DUMMY_TOKEN))
        (OUT / "index.json").write_text(json.dumps({"answers": index, "token": "token.json"}, indent=2))
        print(f"{len(index)} answers")
        return 0
    for old in OUT.glob("*.json"):
        old.unlink()

    try:
        health = client.get("/v1/health", {}, auth=False)
        n = _save(index, n, "GET", "/v1/health", "", health.body)

        editions_pages = client.read("/v1/commodities/tungsten/editions", {})
        for page in editions_pages:
            q = _query({k: v for k, v in page.params.items() if k != "cursor"})
            n = _save(index, n, "GET", page.path, q, page.body)
        editions = editions_pages[0].json if editions_pages else None

        for key in PRODUCTS:
            if key == "health":
                continue
            product = BY_KEY[key]
            queue = list(live_plan(product, now=now, editions=editions if isinstance(editions, dict) else None))
            seen: set[tuple[str, str]] = set()
            while queue:
                req = queue.pop(0)
                mark = (req.path, _query(req.p))
                if mark in seen:
                    continue
                seen.add(mark)
                if key == "c02" and req.path.endswith("/editions"):
                    continue  # already saved
                try:
                    pages = client.read(req.path, req.p, limit=req.limit)
                except CreditblProblem as exc:
                    if exc.status == 404:
                        print(f"GET {req.path} not found")
                        continue
                    raise
                for page in pages:
                    q = _query({k: v for k, v in page.params.items() if k != "cursor"})
                    n = _save(index, n, "GET", page.path, q, page.body)
                if product.follow is not None and pages:
                    doc = pages[0].json if pages[0].status == 200 else None
                    if isinstance(doc, dict):
                        queue.extend(product.follow(req.path, doc))
    except CreditblError as exc:
        print(f"capture stopped: {type(exc).__name__}", file=sys.stderr)
        return 1

    (OUT / "token.json").write_text(json.dumps(DUMMY_TOKEN))
    (OUT / "index.json").write_text(json.dumps({"answers": index, "token": "token.json"}, indent=2))
    print(OUT)
    print(f"{len(index)} answers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
