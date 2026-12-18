"""The request layer: waits, retries and error answers. Used for the token request and every data request.

429 waits for Retry-After (capped), 500/502/504 back off, 503 retries briefly and then reads as unavailable, a connection failure is
treated as unavailable. Other statuses are returned to the caller. The request_id of an error is logged; a header, token or secret never is.
"""

import logging
import random
import time
from email.utils import parsedate_to_datetime
from typing import Callable

import httpx

from .errors import CreditblProblem, CursorExpired, NotLicensed, PublicationRevoked, RateLimited, ReplayMiss, Unavailable

log = logging.getLogger("credibl")


def retry_after_seconds(r: httpx.Response, now: Callable[[], float] = time.time) -> float | None:
    """Retry-After as seconds: a number, or an HTTP date. None when absent or unreadable."""
    v = r.headers.get("Retry-After")
    if v is None:
        return None
    try:
        return max(0.0, float(v))
    except ValueError:
        pass
    try:
        return max(0.0, parsedate_to_datetime(v).timestamp() - now())
    except (TypeError, ValueError):
        return None


def problem_of(r: httpx.Response) -> CreditblProblem:
    """The error answer as a typed exception. Acts on `code`, falls back to the status when the body is not a Problem Details document."""
    try:
        body = r.json()
        if not isinstance(body, dict):
            body = {}
    except ValueError:
        body = {}
    code = str(body.get("code") or f"http_{r.status_code}")
    args = dict(status=r.status_code, code=code, detail=str(body.get("detail") or ""), request_id=body.get("request_id"), errors=body.get("errors"), title=str(body.get("title") or ""))
    if r.status_code == 410:
        return (PublicationRevoked if code == "publication_revoked" else CursorExpired)(**args)
    if r.status_code == 403:
        return NotLicensed(**args)
    if r.status_code == 429:
        return RateLimited(**args)
    if r.status_code == 503:
        return Unavailable(**args)
    return CreditblProblem(**args)


class Requester:
    def __init__(self, http: httpx.Client, *, sleep: Callable[[float], None] = time.sleep, max_retries: int = 3,
                 backoff_base: float = 1.0, backoff_cap: float = 30.0, retry_after_cap: float = 120.0, jitter: bool = True):
        self.http, self.sleep, self.max_retries = http, sleep, max_retries
        self.backoff_base, self.backoff_cap, self.retry_after_cap, self.jitter = backoff_base, backoff_cap, retry_after_cap, jitter

    def _backoff(self, attempt: int) -> float:
        d = min(self.backoff_cap, self.backoff_base * (2 ** attempt))
        return d * (0.5 + random.random() / 2) if self.jitter else d

    def send(self, method: str, url: str, **kw) -> httpx.Response:
        """Send once, retrying what is worth retrying. Returns the final response (any status the layer does not retry)."""
        last: httpx.Response | None = None
        for attempt in range(self.max_retries + 1):
            try:
                r = self.http.request(method, url, **kw)
            except ReplayMiss:
                raise
            except httpx.HTTPError as exc:  # no answer at all: refused, reset or timed out
                if attempt < self.max_retries:
                    log.warning("no answer (%s); retrying", type(exc).__name__)
                    self.sleep(self._backoff(attempt))
                    continue
                raise Unavailable(503, "unavailable", f"No answer from Credibl ({type(exc).__name__}).") from None
            last = r
            if r.status_code == 429 and attempt < self.max_retries:
                wait = retry_after_seconds(r)
                wait = self._backoff(attempt) if wait is None else wait
                log.warning("rate limited; waiting %.1f s", min(wait, self.retry_after_cap))
                self.sleep(min(wait, self.retry_after_cap))
                continue
            if r.status_code in (500, 502, 503, 504) and attempt < self.max_retries:
                p = problem_of(r)
                log.warning("server error %s%s; retrying", r.status_code, f" (request {p.request_id})" if p.request_id else "")
                self.sleep(self._backoff(attempt))
                continue
            return r
        assert last is not None
        return last
