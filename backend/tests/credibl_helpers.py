"""A fake Credibl server for the tests: scripted answers behind an httpx mock transport. No network is ever used."""

import json

import httpx

from app.credibl.auth import TokenProvider
from app.credibl.client import CreditblClient
from app.credibl.transport import Requester

BASE = "https://credibl.test"
TOKEN_URL = BASE + "/oauth/token"
SECRET = "s3cret-value-for-tests"
TOKEN = "tok-abc-123456"


def env(data, *, dataset_version="c02_country_supply@1", next_cursor=None, limit=100, **meta):
    m = {"dataset_version": dataset_version, "unavailable_reason": None, "stale": False, "degraded": False, "sources": []}
    m.update(meta)
    doc = {"data": data, "meta": m}
    if next_cursor is not None:
        doc["pagination"] = {"limit": limit, "next_cursor": next_cursor}
    return doc


def problem(status, code, request_id="req-1", detail="detail", **extra):
    return httpx.Response(status, headers={"Content-Type": "application/problem+json", **extra.pop("headers", {})}, content=json.dumps(
        {"type": f"/problems/{code}", "title": code, "status": status, "code": code, "detail": detail, "request_id": request_id, **extra}).encode())


def ok(doc, **headers):
    return httpx.Response(200, headers={"Content-Type": "application/json", **headers}, content=json.dumps(doc).encode())


def token_ok(ttl=3600, token=TOKEN):
    return httpx.Response(200, json={"access_token": token, "token_type": "Bearer", "expires_in": ttl})


class Server:
    """handler(request) -> Response; every request is recorded."""

    def __init__(self, data=None, token=lambda r: token_ok()):
        self.calls: list[httpx.Request] = []
        self.data = data or (lambda r: ok(env([])))
        self.token = token

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        if request.url.path == "/oauth/token":
            return self.token(request) if callable(self.token) else self.token
        return self.data(request)

    def paths(self, path):
        return [c for c in self.calls if c.url.path == path]

    @property
    def token_calls(self):
        return self.paths("/oauth/token")


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def build(server: Server, *, mode="live", auth="form", clock=None, sleeps=None, **kw):
    """(client, sleeps list). sleeps records every wait the request layer asked for; none really sleeps."""
    sleeps = [] if sleeps is None else sleeps
    req = Requester(httpx.Client(transport=httpx.MockTransport(server)), sleep=sleeps.append, jitter=False, **kw)
    tokens = TokenProvider(req, TOKEN_URL, "client-1", SECRET, auth=auth, **({"clock": clock} if clock else {}))
    return CreditblClient(BASE, req, tokens, mode=mode), sleeps
