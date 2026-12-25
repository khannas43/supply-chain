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
                 clock: Callable[[], float] = time.monotonic, renew_early: float = RENEW_EARLY_SECONDS,
                 secret_source: Callable[[], str | None] | None = None):
        if auth not in ("form", "basic"):
            raise CreditblError(f"Token authentication must be form or basic, not {auth!r}")
        self.req, self.url, self.id, self.secret, self.auth = requester, token_url, client_id, client_secret, auth
        self.clock, self.renew_early = clock, renew_early
        # where a swapped client secret is read from, without a restart (the secret file). None: the secret given here is the only one.
        self._secret_source = secret_source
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

    def _refresh_secret(self) -> bool:
        """Take up a swapped secret. True when the secret changed. Never logs or returns the value."""
        if self._secret_source is None:
            return False
        try:
            new = (self._secret_source() or "").strip()
        except OSError:
            log.warning("the client secret file could not be read; the secret in use is kept")
            return False
        if not new or new == self.secret:
            return False
        self.secret = new
        redact.register(new)
        log.info("the client secret was swapped; the next token request uses the new one")
        return True

    def _fetch(self) -> None:
        self._refresh_secret()  # a secret swapped since the last token is used for this one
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
            if self._refresh_secret():  # the old secret was retired before this token ran out: one retry with the swapped one, no gap in the reads
                return self._fetch()
            raise InvalidClient("Credibl refused the client id or secret (invalid_client)")
        if r.status_code == 503 or r.status_code >= 500:
            raise Unavailable(r.status_code, "unavailable", "The token address is not answering")
        raise TokenRejected(code or f"http_{r.status_code}")
