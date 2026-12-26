"""D-03: the Credibl client secret can be swapped in a running stack without an outage.

The secret lives in a file the worker reads at each token request. Credibl keeps the old secret valid for a while next to the new one. The operator writes the new
secret to the file; the next token request uses it. If the old one was retired first, the one refused request is retried with the new one. No read fails, no restart
is needed, and neither secret is ever written to a log."""

import logging

import httpx
import pytest

from app.credibl.auth import TokenProvider
from app.credibl.client import CreditblClient
from app.credibl.errors import InvalidClient
from app.credibl.factory import file_reader
from app.credibl.transport import Requester
from tests.credibl_helpers import BASE, TOKEN_URL, Clock, env, ok

OLD, NEW = "old-secret-AAAA-111", "new-secret-BBBB-222"


class Credibl:
    """A token address that accepts the secrets in `accepted`, and a data address that accepts the tokens it issued."""

    def __init__(self, accepted):
        self.accepted = set(accepted)
        self.issued: dict[str, str] = {}
        self.token_secrets: list[str] = []
        self.reads: list[int] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/token":
            body = dict(x.split("=", 1) for x in request.content.decode().split("&"))
            secret = body["client_secret"]
            self.token_secrets.append(secret)
            if secret not in self.accepted:
                return httpx.Response(401, json={"error": "invalid_client"})
            tok = f"tok-{len(self.issued) + 1}"
            self.issued[tok] = secret
            return httpx.Response(200, json={"access_token": tok, "token_type": "Bearer", "expires_in": 3600})
        tok = request.headers.get("Authorization", "").removeprefix("Bearer ")
        status = 200 if tok in self.issued else 401
        self.reads.append(status)
        return ok(env([])) if status == 200 else httpx.Response(401, json={"error": "invalid_token"})


def stack(tmp_path, server, secret=OLD, source=None):
    f = tmp_path / "credibl-secret"
    f.write_text(secret)
    clock = Clock()
    req = Requester(httpx.Client(transport=httpx.MockTransport(server)), sleep=lambda s: None, jitter=False)
    tokens = TokenProvider(req, TOKEN_URL, "client-1", secret, clock=clock, secret_source=source or file_reader(str(f)))
    return CreditblClient(BASE, req, tokens, mode="live"), f, clock


def read(client):
    return client.read("/v1/commodities/tungsten/countries")[0].status


def test_swap_while_both_secrets_are_valid_has_no_failed_read(tmp_path, caplog):
    caplog.set_level(logging.DEBUG, logger="credibl")
    server = Credibl({OLD})
    client, f, clock = stack(tmp_path, server)
    assert read(client) == 200
    server.accepted = {OLD, NEW}  # Credibl issues the new secret and keeps the old one valid for the overlap
    f.write_text(NEW + "\n")  # the operator swaps the file; nothing is restarted
    assert read(client) == 200, "the token already held keeps working until it runs out"
    clock.t += 3600  # the token runs out: the next token request carries the new secret
    assert read(client) == 200
    assert server.token_secrets == [OLD, NEW]
    server.accepted = {NEW}  # Credibl retires the old secret at the end of the overlap
    clock.t += 3600
    assert read(client) == 200
    assert server.reads == [200, 200, 200, 200], "no read failed anywhere in the swap"
    assert OLD not in caplog.text and NEW not in caplog.text, "neither secret is written to a log"


def test_old_secret_retired_before_the_token_ran_out_is_retried_once_with_the_new_one(tmp_path):
    server = Credibl({OLD})
    values = iter([OLD, OLD, NEW, NEW, NEW])  # the file still holds the old secret at the first look, and the new one by the time the request is refused
    client, f, clock = stack(tmp_path, server, source=lambda: next(values))
    assert read(client) == 200
    server.accepted = {NEW}
    clock.t += 3600
    assert read(client) == 200, "the refused token request is retried once with the swapped secret"
    assert server.token_secrets == [OLD, OLD, NEW]
    assert server.reads == [200, 200]


def test_a_wrong_secret_with_no_swap_is_refused_clearly_and_not_retried_forever(tmp_path):
    server = Credibl({NEW})
    client, f, clock = stack(tmp_path, server)  # the file holds a secret Credibl does not accept
    with pytest.raises(InvalidClient):
        read(client)
    assert server.token_secrets == [OLD], "one refused request, no loop"


def test_an_empty_or_missing_file_keeps_the_secret_in_use(tmp_path):
    server = Credibl({OLD})
    client, f, clock = stack(tmp_path, server)
    assert read(client) == 200
    f.write_text("  \n")
    clock.t += 3600
    assert read(client) == 200
    f.unlink()
    clock.t += 3600
    assert read(client) == 200
    assert server.token_secrets == [OLD, OLD, OLD]


def test_the_secret_in_use_is_redacted_from_error_text(tmp_path):
    from app.credibl import redact

    server = Credibl({OLD})
    client, f, clock = stack(tmp_path, server)
    read(client)
    f.write_text(NEW)
    server.accepted = {OLD, NEW}
    clock.t += 3600
    read(client)
    assert NEW not in redact.scrub(f"token request failed with {NEW}") and OLD not in redact.scrub(f"token request failed with {OLD}")
