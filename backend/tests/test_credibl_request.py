"""Credibl request layer: waits, retries, and every documented error answer as a typed error."""

import httpx
import pytest

from app.credibl.errors import CreditblProblem, CursorExpired, NotLicensed, PublicationRevoked, RateLimited, Unavailable
from app.credibl.transport import retry_after_seconds
from tests.credibl_helpers import Server, build, env, ok, problem, token_ok


def run(responses, **kw):
    seq = iter(responses)
    s = Server(lambda r: next(seq))
    c, sleeps = build(s, **kw)
    return s, c, sleeps


def test_a_429_waits_for_retry_after_in_seconds_then_succeeds():
    s, c, sleeps = run([problem(429, "rate_limited", headers={"Retry-After": "5"}), ok(env([]))])
    assert c.get("/v1/x").status == 200 and sleeps == [5.0]


def test_retry_after_may_be_an_http_date():
    r = httpx.Response(429, headers={"Retry-After": "Wed, 21 Oct 2026 07:28:10 GMT"})
    from email.utils import parsedate_to_datetime

    at = parsedate_to_datetime("Wed, 21 Oct 2026 07:28:10 GMT").timestamp()
    assert retry_after_seconds(r, now=lambda: at - 12) == 12.0
    assert retry_after_seconds(r, now=lambda: at + 50) == 0.0  # a date in the past is no wait
    assert retry_after_seconds(httpx.Response(429, headers={"Retry-After": "soon"})) is None
    assert retry_after_seconds(httpx.Response(429)) is None


def test_a_very_long_retry_after_is_capped():
    s, c, sleeps = run([problem(429, "rate_limited", headers={"Retry-After": "99999"}), ok(env([]))])
    c.get("/v1/x")
    assert sleeps == [120.0]


def test_a_429_without_retry_after_backs_off():
    s, c, sleeps = run([problem(429, "rate_limited"), ok(env([]))])
    c.get("/v1/x")
    assert sleeps == [1.0]


def test_a_429_that_never_stops_ends_as_rate_limited_after_the_allowed_waits():
    s, c, sleeps = run([problem(429, "rate_limited", request_id="req-429", headers={"Retry-After": "1"})] * 6)
    with pytest.raises(RateLimited) as e:
        c.get("/v1/x")
    assert e.value.request_id == "req-429" and len(sleeps) == 3 and len(s.calls) == 5  # 1 token + 4 tries


@pytest.mark.parametrize("status", [500, 502, 504])
def test_server_errors_are_retried_with_growing_waits(status):
    s, c, sleeps = run([problem(status, "internal"), problem(status, "internal"), ok(env([]))])
    assert c.get("/v1/x").status == 200 and sleeps == [1.0, 2.0]


def test_a_503_that_never_clears_is_unavailable():
    s, c, sleeps = run([problem(503, "unavailable", request_id="req-503")] * 6)
    with pytest.raises(Unavailable) as e:
        c.get("/v1/x")
    assert e.value.request_id == "req-503" and len(sleeps) == 3


def test_no_answer_at_all_is_unavailable_after_retries():
    def boom(request):
        if request.url.path == "/oauth/token":
            return token_ok()
        raise httpx.ConnectError("refused")

    c, sleeps = build(Server(boom))
    with pytest.raises(Unavailable):
        c.get("/v1/x")
    assert len(sleeps) == 3


def test_a_400_carries_the_list_of_field_errors():
    s, c, _ = run([problem(400, "invalid_parameter", errors=[{"field": "year", "message": "not a year"}])])
    with pytest.raises(CreditblProblem) as e:
        c.get("/v1/x", {"year": "abc"})
    assert e.value.status == 400 and e.value.code == "invalid_parameter" and e.value.errors == [{"field": "year", "message": "not a year"}]
    assert len(s.paths("/v1/x")) == 1  # a 400 is not retried


@pytest.mark.parametrize("status,code", [(404, "not_found"), (405, "method_not_allowed"), (400, "unknown_parameter")])
def test_other_client_errors_are_typed_by_code_and_not_retried(status, code):
    s, c, sleeps = run([problem(status, code)])
    with pytest.raises(CreditblProblem) as e:
        c.get("/v1/x")
    assert (e.value.status, e.value.code) == (status, code) and sleeps == []


def test_a_403_means_the_credential_does_not_include_the_product():
    s, c, _ = run([problem(403, "forbidden", request_id="req-403")])
    with pytest.raises(NotLicensed) as e:
        c.get("/v1/x")
    assert e.value.request_id == "req-403"


def test_a_410_is_told_apart_by_its_code():
    _, c, _ = run([problem(410, "cursor_expired")])
    with pytest.raises(CursorExpired):
        c.get("/v1/x")
    _, c, _ = run([problem(410, "publication_revoked")])
    with pytest.raises(PublicationRevoked):
        c.get("/v1/x")


def test_an_error_that_is_not_problem_details_still_becomes_a_typed_error():
    s, c, _ = run([httpx.Response(418, content=b"<html>teapot</html>")])
    with pytest.raises(CreditblProblem) as e:
        c.get("/v1/x")
    assert e.value.status == 418 and e.value.code == "http_418"


def test_the_request_id_is_in_the_error_message_for_support():
    s, c, _ = run([problem(500, "internal", request_id="req-xyz")] * 6)
    with pytest.raises(CreditblProblem, match="req-xyz"):
        c.get("/v1/x")


def test_an_answer_that_is_not_data_and_meta_is_refused():
    s, c, _ = run([ok({"hello": "world"})])
    from app.credibl.errors import CreditblError

    with pytest.raises(CreditblError, match="lacks data and meta"):
        c.get("/v1/x")


def test_a_conditional_get_sends_if_none_match_and_a_304_returns_no_body():
    seen = {}

    def data(r):
        seen["inm"] = r.headers.get("If-None-Match")
        return httpx.Response(304, headers={"ETag": '"abc"'})

    c, _ = build(Server(data))
    a = c.get("/v1/x", if_none_match='"abc"')
    assert seen["inm"] == '"abc"' and a.status == 304 and a.body == b"" and a.etag == '"abc"'


def test_the_etag_and_date_headers_are_kept_when_the_server_sends_them():
    c, _ = build(Server(lambda r: ok(env([]), ETag='"e1"', Date="Fri, 18 Dec 2026 10:00:00 GMT", **{"X-Request-ID": "req-9"})))
    a = c.get("/v1/x")
    assert a.etag == '"e1"' and a.date.year == 2026 and a.request_id == "req-9"


def test_unknown_parameters_are_sent_as_given_and_none_is_dropped():
    s = Server()
    c, _ = build(s)
    c.get("/v1/x", {"year": 2025, "from": None})
    assert dict(s.paths("/v1/x")[0].url.params) == {"year": "2025"}
