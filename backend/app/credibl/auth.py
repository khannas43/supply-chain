"""The token flow: OAuth 2.0 client credentials. One token lasts an hour; it is reused and renewed before it runs out."""

import logging
import time
from typing import Callable

import httpx

from . import redact
from .errors import CreditblError, InvalidClient, TokenRejected, Unavailable
from .transport import Requester

log = logging.getLogger("credibl")
RENEW_EARLY_SECONDS = 300  # renew this long before the token expires


class TokenProvider:
    def __init__(self, requester: Requester, token_url: str, client_id: str, client_secret: str, *, auth: str = "form",
                 clock: Callable[[], float] = time.monotonic, renew_early: float = RENEW_EARLY_SECONDS):
        if auth not in ("form", "basic"):
            raise CreditblError(f"Token authentication must be form or basic, not {auth!r}")
        self.req, self.url, self.id, self.secret, self.auth = requester, token_url, client_id, client_secret, auth
        self.clock, self.renew_early = clock, renew_early
        self._token: str | None = None
        self._expires = 0.0
        redact.register(client_secret)

    def invalidate(self) -> None:
        self._token = None

    def token(self) -> str:
        if self._token is None or self.clock() >= self._expires - self.renew_early:
            self._fetch()
        assert self._token is not None
        return self._token

    def _fetch(self) -> None:
        if self.auth == "basic":
            kw = dict(data={"grant_type": "client_credentials"}, auth=httpx.BasicAuth(self.id, self.secret))
        else:
            kw = dict(data={"grant_type": "client_credentials", "client_id": self.id, "client_secret": self.secret})
        r = self.req.send("POST", self.url, **kw)
        if r.status_code == 200:
            try:
                body = r.json()
                token, kind, ttl = body["access_token"], str(body["token_type"]), float(body["expires_in"])
            except (ValueError, KeyError, TypeError):
                raise CreditblError("The token answer is not in the expected shape") from None
            if not isinstance(token, str) or not token or kind.lower() != "bearer" or ttl <= 0:
                raise CreditblError("The token answer is not in the expected shape")
            redact.register(token)
            self._token, self._expires = token, self.clock() + ttl
            log.info("token obtained, valid for %.0f s", ttl)
            return
        try:
            code = str(r.json().get("error", ""))
        except (ValueError, AttributeError):
            code = ""
        if r.status_code == 401:
            raise InvalidClient("Credibl refused the client id or secret (invalid_client)")
        if r.status_code == 503 or r.status_code >= 500:
            raise Unavailable(r.status_code, "unavailable", "The token address is not answering")
        raise TokenRejected(code or f"http_{r.status_code}")
