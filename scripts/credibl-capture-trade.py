#!/usr/bin/env python3
"""One read-only capture of the C-03 plan and the C-02 country years (brief of 25 Dec), in the same form as the 20 Dec capture.

Prints paths and counts only: never a body, a token or the secret. Reads the Credibl settings from the environment.
CAPTURE_OUT names the output folder.
"""

import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.config import Settings  # noqa: E402
from app.credibl.errors import CreditblError  # noqa: E402
from app.credibl.factory import get_client  # noqa: E402
from app.credibl.first_live import refuse_if_unready  # noqa: E402
from app.credibl.products import BY_KEY, live_plan  # noqa: E402

OUT = Path(os.environ.get("CAPTURE_OUT") or Path(__file__).resolve().parents[1] / "docs" / "Credibl-25Dec-live")


def main() -> int:
    s = Settings()
    refuse_if_unready(s)
    client = get_client(s)
    OUT.mkdir(parents=True, exist_ok=True)
    index: list[dict] = []

    def read(req) -> list:
        time.sleep(0.11)
        pages = client.read(req.path, req.p, limit=req.limit)
        for page in pages:
            name = f"{len(index) + 1:03d}.json"
            (OUT / name).write_bytes(page.body)
            index.append({"method": "GET", "path": page.path, "query": "&".join(f"{k}={v}" for k, v in sorted(page.params.items())), "file": name})
        return pages

    try:
        editions = client.read("/v1/commodities/tungsten/editions", {})[0].json
        now = datetime.now(UTC)
        for req in live_plan(BY_KEY["c02"], now=now, editions=editions):
            if req.path.endswith("/countries"):
                read(req)
        docs = []
        for req in live_plan(BY_KEY["c03"], now=now):
            pages = read(req)
            if req.path.endswith("/trade/dependency"):
                docs.append({"data": [r for pg in pages for r in pg.json["data"]], "meta": pages[0].meta})
        for d in docs:
            print(f"dependency {d['meta'].get('product')}: year {d['meta'].get('year')}, {len(d['data'])} importers, reason {d['meta'].get('unavailable_reason')}")
        follow = BY_KEY["c03"].follow_all(docs)
        print(f"partner requests: {len(follow)}")
        for req in follow:
            read(req)
    except CreditblError as exc:
        print(f"capture stopped: {type(exc).__name__} {getattr(exc, 'status', '')} {getattr(exc, 'code', '')}", file=sys.stderr)
        return 1
    (OUT / "token.json").write_text(json.dumps({"access_token": "replay-live-not-a-secret", "token_type": "Bearer", "expires_in": 3600}))
    (OUT / "index.json").write_text(json.dumps({"answers": index, "token": "token.json"}, indent=2))
    print(f"{len(index)} answers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
