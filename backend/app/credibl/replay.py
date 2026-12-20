"""Replay and mock: saved answers served through the same client code, by a stand-in for the network.

The client does not know the difference. It asks for a token, sends it, pages with bookmarks and reads the answers exactly as it would from the
real API; only the transport underneath is different. A request with no saved answer raises ReplayMiss: nothing is invented.
The saved answers carry no headers (no ETag, no Date), so replay serves none, and the client derives an ETag from the checksum and says so.
"""

import json
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

import httpx

from .errors import CreditblError, ReplayMiss

REPLAY_HEADER_NOTE = "ETag derived from the checksum and Date left empty: the saved answers carry no headers."
SAMPLES = Path(__file__).resolve().parents[2] / "seed" / "credibl-samples"
MOCK = Path(__file__).resolve().parents[2] / "seed" / "credibl-mock"


def canon(path: str, query: str | list) -> tuple[str, str]:
    pairs = parse_qsl(query, keep_blank_values=True) if isinstance(query, str) else query
    return path, "&".join(f"{k}={v}" for k, v in sorted(pairs))


def _flat(items):
    for i in items:
        if "item" in i:
            yield from _flat(i["item"])
        else:
            yield i


def _collection(path: Path) -> dict[tuple[str, str], bytes]:
    out: dict[tuple[str, str], bytes] = {}
    for item in _flat(json.loads(path.read_text())["item"]):
        req = item["request"]
        if req["method"] != "GET" and not (req["method"] == "POST" and "/oauth/token" in (req["url"]["raw"] if isinstance(req["url"], dict) else req["url"])):
            continue
        raw = req["url"]["raw"] if isinstance(req["url"], dict) else req["url"]
        u = urlsplit(raw.replace("{{base_url}}", "http://x"))
        for resp in item.get("response", []):
            if resp.get("code") == 200 and resp.get("body"):
                out[(req["method"],) + canon(u.path, u.query)] = resp["body"].encode()
                break
    return out


def load_v01(samples_dir: str | Path | None = None) -> tuple[dict, bytes]:
    """The 10 Dec draft pack, with the 13 Dec sandbox answers over it where both exist. Used by the old sample tests."""
    d = Path(samples_dir) if samples_dir else SAMPLES
    first, second = d / "postman-10dec.json", d / "postman-13dec.json"
    for f in (first, second):
        if not f.exists():
            raise CreditblError(f"The saved Credibl answers are missing ({f.name}). Run scripts/sync-credibl-backend-samples.sh from the repository root.")
    answers = _collection(first)
    answers.update(_collection(second))
    token = answers.pop(("POST", "/oauth/token", ""), None)
    if token is None:
        raise CreditblError("The saved answers hold no token answer")
    return answers, token


_LIVE_CACHE: dict[str, tuple[dict, bytes]] = {}


def load_live(live_dir: str | Path | None = None) -> tuple[dict, bytes]:
    """The 20 Dec live fixtures. Replay serves these by default. The token is a local dummy, never the live token."""
    d = Path(live_dir) if live_dir else SAMPLES / "live"
    cached = _LIVE_CACHE.get(str(d))
    if cached is not None:
        return cached
    index_path = d / "index.json"
    if not index_path.exists():
        raise CreditblError("The live Credibl fixtures are missing (live/index.json). Run scripts/credibl-capture-live.py, then scripts/sync-credibl-backend-samples.sh.")
    index = json.loads(index_path.read_text())
    answers: dict[tuple[str, str, str], bytes] = {}
    for row in index.get("answers") or []:
        answers[("GET",) + canon(row["path"], row.get("query") or "")] = (d / row["file"]).read_bytes()
    token_name = index.get("token") or "token.json"
    token_path = d / token_name
    if not token_path.exists():
        raise CreditblError("The live fixtures hold no dummy token answer")
    loaded = (answers, token_path.read_bytes())
    _LIVE_CACHE[str(d)] = loaded
    return loaded


def replay_plan(product) -> tuple:
    """The questions the live fixtures actually saved for this product, so replay does not depend on today's clock."""
    from datetime import UTC, datetime

    from .products import Req, path_allowed

    answers, _ = load_live()
    now = datetime.now(UTC)
    out = []
    seen = set()
    for method, path, query in answers:
        if method != "GET" or not path_allowed(product, path, now=now):
            continue
        mark = (path, query)
        if mark in seen:
            continue
        seen.add(mark)
        params = tuple(parse_qsl(query, keep_blank_values=True))
        out.append(Req(path, params))
    return tuple(out)


def load_saved(samples_dir: str | Path | None = None) -> tuple[dict, bytes]:
    """Replay answers: the live fixtures by default. An explicit folder with the old collections still loads those."""
    if samples_dir:
        d = Path(samples_dir)
        if (d / "index.json").exists():
            return load_live(d)
        if (d / "live" / "index.json").exists():
            return load_live(d / "live")
        return load_v01(d)
    if (SAMPLES / "live" / "index.json").exists():
        return load_live(SAMPLES / "live")
    raise CreditblError("The live Credibl fixtures are missing. Run scripts/credibl-capture-live.py, then scripts/sync-credibl-backend-samples.sh.")


def load_mock(mock_dir: str | Path | None = None) -> tuple[dict, bytes]:
    """The invented answers in seed/credibl-mock: index.json maps 'GET /path?query' to a file."""
    d = Path(mock_dir) if mock_dir else MOCK
    index = json.loads((d / "index.json").read_text())
    answers = {}
    for req, name in index["answers"].items():
        method, target = req.split(" ", 1)
        u = urlsplit(target)
        answers[(method,) + canon(u.path, u.query)] = (d / name).read_bytes()
    return answers, (d / index["token"]).read_bytes()


class ReplayTransport(httpx.BaseTransport):
    def __init__(self, answers: dict, token_body: bytes):
        self.answers, self.token_body = answers, token_body
        self.token = json.loads(token_body)["access_token"]
        self.requests: list[tuple[str, str]] = []

    @staticmethod
    def _problem(status: int, code: str, title: str) -> httpx.Response:
        return httpx.Response(status, headers={"Content-Type": "application/problem+json"}, content=json.dumps(
            {"type": f"/problems/{code}", "title": title, "status": status, "code": code, "detail": title, "request_id": "replay"}).encode())

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        self.requests.append((request.method, str(request.url)))
        if request.method == "POST" and path == "/oauth/token":
            if b"grant_type=client_credentials" not in request.content:
                return httpx.Response(400, json={"error": "invalid_request"})
            return httpx.Response(200, headers={"Content-Type": "application/json"}, content=self.token_body)
        if request.method == "GET" and path != "/v1/health" and request.headers.get("Authorization") != f"Bearer {self.token}":
            return self._problem(401, "unauthenticated", "A valid access token is needed")
        key = (request.method,) + canon(path, request.url.query.decode())
        body = self.answers.get(key)
        if body is None:
            raise ReplayMiss(f"No saved answer for {request.method} {path}{'?' + request.url.query.decode() if request.url.query else ''}")
        return httpx.Response(200, headers={"Content-Type": "application/json"}, content=body)
