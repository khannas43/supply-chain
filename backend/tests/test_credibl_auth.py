"""Credibl token flow: client credentials, reuse, early renewal, one retry after a 401, and nothing secret in a log."""

import base64
import logging

import httpx
import pytest

from app.credibl.errors import CreditblError, CreditblProblem, InvalidClient, TokenRejected
from tests.credibl_helpers import SECRET, TOKEN, Clock, Server, build, env, ok, problem, token_ok


def authed(request):
    return ok(env([])) if request.headers.get("Authorization") == f"Bearer {TOKEN}" else problem(401, "unauthenticated")


def test_the_token_request_is_client_credentials_in_the_form_body():
    s = Server(authed)
    c, _ = build(s)
    c.get("/v1/x")
    body = s.token_calls[0].content.decode()
    assert "grant_type=client_credentials" in body and "client_id=client-1" in body and f"client_secret={SECRET}" in body
    assert s.token_calls[0].headers["Content-Type"].startswith("application/x-www-form-urlencoded")


def test_basic_mode_sends_the_secret_in_the_header_and_not_in_the_body():
    s = Server(authed)
    c, _ = build(s, auth="basic")
    c.get("/v1/x")
    call = s.token_calls[0]
    assert call.headers["Authorization"] == "Basic " + base64.b64encode(f"client-1:{SECRET}".encode()).decode()
    assert SECRET not in call.content.decode() and "grant_type=client_credentials" in call.content.decode()


def test_the_token_is_fetched_once_and_reused():
    s = Server(authed)
    c, _ = build(s)
    for _ in range(4):
        c.get("/v1/x")
    assert len(s.token_calls) == 1 and len(s.paths("/v1/x")) == 4


def test_the_token_is_renewed_five_minutes_before_it_expires():
    s, clock = Server(authed), Clock()
    c, _ = build(s, clock=clock)
    c.get("/v1/x")
    clock.t += 3600 - 301
    c.get("/v1/x")
    assert len(s.token_calls) == 1
    clock.t += 2
    c.get("/v1/x")
    assert len(s.token_calls) == 2


def test_a_401_on_data_renews_the_token_once_and_retries():
    state = {"n": 0}

    def data(r):
        state["n"] += 1
        return problem(401, "unauthenticated") if state["n"] == 1 else ok(env([]))

    s = Server(data)
    c, _ = build(s)
    assert c.get("/v1/x").status == 200
    assert len(s.token_calls) == 2 and len(s.paths("/v1/x")) == 2


def test_a_second_401_fails_and_does_not_loop():
    s = Server(lambda r: problem(401, "unauthenticated", request_id="req-401"))
    c, _ = build(s)
    with pytest.raises(CreditblProblem) as e:
        c.get("/v1/x")
    assert e.value.status == 401 and e.value.request_id == "req-401"
    assert len(s.token_calls) == 2 and len(s.paths("/v1/x")) == 2


def test_invalid_client_is_a_clear_error_not_a_retry():
    s = Server(token=httpx.Response(401, json={"error": "invalid_client"}))
    c, _ = build(s)
    with pytest.raises(InvalidClient):
        c.get("/v1/x")
    assert len(s.token_calls) == 1


@pytest.mark.parametrize("code", ["invalid_request", "unsupported_grant_type"])
def test_other_token_refusals_carry_their_code(code):
    s = Server(token=httpx.Response(400, json={"error": code}))
    c, _ = build(s)
    with pytest.raises(TokenRejected) as e:
        c.get("/v1/x")
    assert e.value.code == code


def test_a_rate_limited_token_request_waits_for_retry_after():
    seq = iter([httpx.Response(429, headers={"Retry-After": "7"}, json={"error": "rate_limited"}), token_ok()])
    s = Server(authed, token=lambda r: next(seq))
    c, sleeps = build(s)
    c.get("/v1/x")
    assert sleeps == [7.0] and len(s.token_calls) == 2


def test_a_token_answer_in_the_wrong_shape_is_refused():
    s = Server(token=httpx.Response(200, json={"access_token": "", "token_type": "Bearer", "expires_in": 3600}))
    c, _ = build(s)
    with pytest.raises(CreditblError, match="not in the expected shape"):
        c.get("/v1/x")


def test_health_is_asked_without_a_token():
    s = Server()
    c, _ = build(s)
    c.get("/v1/health", auth=False)
    assert s.token_calls == [] and "Authorization" not in s.paths("/v1/health")[0].headers


def test_no_secret_or_token_reaches_a_log(caplog):
    caplog.set_level(logging.DEBUG)
    seq = iter([problem(429, "rate_limited", headers={"Retry-After": "1"}), problem(500, "internal"), ok(env([]))])
    s = Server(lambda r: next(seq) if r.url.path == "/v1/x" else authed(r))
    c, _ = build(s)
    c.get("/v1/x")
    with pytest.raises(CreditblProblem):
        build(Server(lambda r: problem(401, "unauthenticated")))[0].get("/v1/y")
    text = "\n".join(r.getMessage() for r in caplog.records)
    assert SECRET not in text and TOKEN not in text and "Bearer" not in text


def test_data_requests_carry_only_the_bearer_token_no_api_key_header():
    """The earlier connector sent an API key header. The real API uses the token only."""
    s = Server(authed)
    c, _ = build(s)
    c.get("/v1/x")
    sent = {k.lower() for k in s.paths("/v1/x")[0].headers.keys()}
    assert "authorization" in sent and not any("api-key" in k or "apikey" in k for k in sent)
