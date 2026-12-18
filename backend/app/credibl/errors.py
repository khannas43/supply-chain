"""Everything that can go wrong talking to Credibl, as types a caller can act on."""


class CreditblError(Exception):
    """Base class. The message never holds a token or a secret."""


class ConfigError(CreditblError):
    """The settings cannot work (a missing secret, an unknown mode). Raised before any request is sent."""


class ReplayMiss(CreditblError):
    """Replay or mock was asked for an answer it does not hold. It is never invented and never retried."""


class InvalidClient(CreditblError):
    """The token address refused the client id or secret (401 invalid_client)."""


class TokenRejected(CreditblError):
    """The token address said no for another reason (invalid_request, unsupported_grant_type, rate_limited)."""

    def __init__(self, code: str):
        super().__init__(f"The token request was refused: {code}")
        self.code = code


class CreditblProblem(CreditblError):
    """An error answer in the standard Problem Details shape. Callers act on `code`; `detail` is for people."""

    def __init__(self, status: int, code: str, detail: str = "", request_id: str | None = None, errors: list | None = None, title: str = ""):
        super().__init__(f"HTTP {status} {code}" + (f" (request {request_id})" if request_id else "") + (f": {detail}" if detail else ""))
        self.status, self.code, self.detail, self.request_id, self.errors, self.title = status, code, detail, request_id, errors or [], title


class CursorExpired(CreditblProblem):
    """410 cursor_expired: a newer version of the list was published while paging."""


class PublicationRevoked(CreditblProblem):
    """410 publication_revoked: the version that was asked for has been withdrawn."""


class NotLicensed(CreditblProblem):
    """403 forbidden: the credential does not include this product."""


class RateLimited(CreditblProblem):
    """429 rate_limited, after the allowed waits."""


class Unavailable(CreditblProblem):
    """503 unavailable, or no answer at all, after the allowed retries."""


class FigureError(CreditblError):
    """An answer broke the rules every figure must keep (numbers are text; a missing figure says why)."""
