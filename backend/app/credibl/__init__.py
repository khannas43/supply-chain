"""Credibl connector built to the data supplier's draft API (v0.1): token flow, request layer, paging, envelope and figure parser,
raw store with versions, replay, and the per-product plan. See the module docstrings; nothing here guesses a shape."""

from .errors import (ConfigError, CreditblError, CreditblProblem, CursorExpired, FigureError, InvalidClient, NotLicensed, PublicationRevoked,
                     RateLimited, ReplayMiss, TokenRejected, Unavailable)
from .factory import MODES, get_client
from .poll import ensure_source, ensure_sources, poll_due, poll_product
from .products import BY_KEY, PRODUCTS, SOURCE_IDS

__all__ = [
    "BY_KEY", "ConfigError", "CreditblError", "CreditblProblem", "CursorExpired", "FigureError", "InvalidClient", "MODES", "NotLicensed",
    "PRODUCTS", "PublicationRevoked", "RateLimited", "ReplayMiss", "SOURCE_IDS", "TokenRejected", "Unavailable", "ensure_source",
    "ensure_sources", "get_client", "poll_due", "poll_product",
]
