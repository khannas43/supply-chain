"""One read of the Credibl API: the data request, the pages of a list, expired bookmarks and pinned reads."""

import hashlib
import json
import logging
from dataclasses import dataclass, field
from email.utils import parsedate_to_datetime
from datetime import datetime
from typing import Any

import httpx

from .auth import TokenProvider
from .errors import CreditblError, CursorExpired
from .transport import Requester, problem_of

log = logging.getLogger("credibl")
MAX_PAGES = 50
MAX_RESTARTS = 3
PIN_PARAMS = ("version", "dataset_version", "release", "as_of")  # `edition` alone is not a pin


@dataclass
class Answer:
    """One page. status is 200, or 304 when the stored copy is still current (body is then empty)."""

    path: str
    params: dict[str, str]
    status: int
    body: bytes = b""
    etag: str | None = None
    date: datetime | None = None
    request_id: str | None = None
    page: int = 1
    cursor: str | None = None
    pin: tuple[str, str] | None = None
    _json: Any = field(default=None, repr=False)

    @property
    def json(self) -> Any:
        if self._json is None and self.body:
            self._json = json.loads(self.body)
        return self._json

    @property
    def checksum(self) -> str:
        return hashlib.sha256(self.body).hexdigest()

    @property
    def meta(self) -> dict:
        m = (self.json or {}).get("meta") if isinstance(self.json, dict) else None
        return m if isinstance(m, dict) else {}

    @property
    def next_cursor(self) -> str:
        p = (self.json or {}).get("pagination") if isinstance(self.json, dict) else None
        return (p or {}).get("next_cursor") or ""


def pin_of(params: dict) -> tuple[str, str] | None:
    for k in PIN_PARAMS:
        if params.get(k):
            return k, str(params[k])
    return None


class CreditblClient:
    """mode is how its data is labelled: live (the real API), sample (saved answers) or simulated (invented answers)."""

    def __init__(self, base_url: str, requester: Requester, tokens: TokenProvider | None, *, mode: str, derive_etag: bool = False,
                 header_note: str | None = None):
        self.base, self.req, self.tokens, self.mode = base_url.rstrip("/"), requester, tokens, mode
        self.derive_etag, self.header_note = derive_etag, header_note

    def get(self, path: str, params: dict | None = None, *, auth: bool = True, if_none_match: str | None = None, page: int = 1) -> Answer:
        params = {k: str(v) for k, v in (params or {}).items() if v is not None}
        for attempt in (0, 1):
            headers = {"Accept": "application/json"}
            if auth:
                headers["Authorization"] = f"Bearer {self.tokens.token()}"
            if if_none_match:
                headers["If-None-Match"] = if_none_match
            r = self.req.send("GET", self.base + path, params=params or None, headers=headers)
            if r.status_code == 401 and auth and attempt == 0:
                log.info("token refused; asking for a new one once")
                self.tokens.invalidate()
                continue
            break
        if r.status_code == 304:
            return Answer(path, params, 304, etag=r.headers.get("ETag"), page=page, cursor=params.get("cursor"), pin=pin_of(params))
        if r.status_code != 200:
            p = problem_of(r)
            log.warning("request failed: %s %s", p.status, p.code + (f" request_id={p.request_id}" if p.request_id else ""))
            raise p
        date = None
        if r.headers.get("Date"):
            try:
                date = parsedate_to_datetime(r.headers["Date"])
            except (TypeError, ValueError):
                date = None
        a = Answer(path, params, 200, body=r.content, etag=r.headers.get("ETag"), date=date, request_id=r.headers.get("X-Request-ID"),
                   page=page, cursor=params.get("cursor"), pin=pin_of(params))
        try:
            doc = a.json
        except ValueError:
            raise CreditblError(f"The answer to {path} is not JSON") from None
        if not isinstance(doc, dict) or "data" not in doc or "meta" not in doc:
            raise CreditblError(f"The answer to {path} lacks data and meta")
        if a.etag is None and self.derive_etag:
            a.etag = f'"sha256-{a.checksum[:32]}"'
        return a

    def read(self, path: str, params: dict | None = None, *, limit: int | None = None, max_pages: int = MAX_PAGES, stop_after: int | None = None,
             if_none_match: str | None = None) -> list[Answer]:
        """All pages of one read. A bookmark that expired (a newer version was published) restarts from page 1, up to three times.

        A pinned read (version, dataset_version, release or as_of) never restarts: a 410 there is a fault, and it fails loudly with the request_id.
        """
        base = {k: v for k, v in (params or {}).items() if v is not None}
        if limit:
            base["limit"] = limit
        pinned = pin_of(base) is not None
        restarts = 0
        while True:
            pages: list[Answer] = []
            cursor = ""
            try:
                for n in range(1, max_pages + 1):
                    q = dict(base)
                    if cursor:
                        q["cursor"] = cursor
                    a = self.get(path, q, page=n, if_none_match=if_none_match if n == 1 else None)
                    pages.append(a)
                    if a.status == 304:  # page 1 is unchanged, so the version is the same and so are the pages after it
                        return pages
                    cursor = a.next_cursor
                    if not cursor or (stop_after and n >= stop_after):  # stop_after: a deliberate first-pages read, not a runaway list
                        return pages
                raise CreditblError(f"More than {max_pages} pages of {path}; stopping")
            except CursorExpired as exc:
                if pinned:
                    raise CursorExpired(exc.status, exc.code, "A pinned read must never expire: " + exc.detail, exc.request_id, exc.errors, exc.title) from None
                restarts += 1
                if restarts > MAX_RESTARTS:
                    raise
                log.info("bookmark expired; starting again from page 1 (%d of %d)", restarts, MAX_RESTARTS)
