#!/usr/bin/env python3
"""Capture live Credibl answers once, as fixtures. Never prints a body, a token or the secret.

Reads CREDIBL_MODE, CREDIBL_BASE_URL, CREDIBL_CLIENT_ID and CREDIBL_CLIENT_SECRET from the environment.
Refuses before any request when http mode or a credential is missing.

  CREDIBL_MODE=http python3 scripts/credibl-capture-live.py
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

OUT = ROOT / "docs" / "Credibl-20Dec-live"
PRODUCTS = ("health", "c01", "c02", "c03", "c04", "c05", "c07")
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

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.json"):
        old.unlink()

    now = datetime.now(UTC)
    index: list[dict] = []
    n = 1
    editions = None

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
