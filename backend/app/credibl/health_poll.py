"""Live poll of the public /v1/health endpoint. No token and no secret. Tests inject a transport."""

import json
import logging

import httpx
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from .client import Answer, CreditblClient
from .factory import get_client
from .poll import ensure_source, poll_product
from .products import BY_KEY
from .store import store_read
from .transport import Requester

log = logging.getLogger("credibl")


def live_health_configured(settings: Settings) -> bool:
    return bool(settings.credibl_health_enabled and settings.credibl_base_url)


def poll_health_live(session: Session, settings: Settings | None = None, *, transport: httpx.BaseTransport | None = None) -> int:
    """GET {base}/v1/health with no Authorization. Stores the answer as product health, mode live."""
    s = settings or get_settings()
    if not live_health_configured(s):
        return 0
    base = s.credibl_base_url.rstrip("/")
    client_http = httpx.Client(transport=transport, timeout=s.credibl_timeout_seconds) if transport else httpx.Client(timeout=s.credibl_timeout_seconds)
    try:
        r = client_http.get(base + "/v1/health", headers={"Accept": "application/json"})
    finally:
        client_http.close()
    if r.status_code != 200:
        log.warning("health poll failed: HTTP %s", r.status_code)
        return 0
    body = r.content
    doc = json.loads(body)
    if not isinstance(doc, dict) or "data" not in doc or "meta" not in doc:
        log.warning("health poll: answer lacks data and meta")
        return 0
    product = BY_KEY["health"]
    src = ensure_source(session, product, "live")
    dummy = CreditblClient(base, Requester(httpx.Client(transport=httpx.MockTransport(lambda req: r))), None, mode="live")
    answer = Answer("/v1/health", {}, 200, body=body, page=1)
    answer._json = doc
    out = store_read(session, dummy, src.id, "health", [answer])
    session.commit()
    from .. import worker
    worker.drain(session.get_bind())
    return out.stored


def poll_health_replay(session: Session, settings: Settings | None = None) -> int:
    """Used when health is enabled but there is no live base URL: replay/mock saved health, never the network."""
    s = settings or get_settings()
    if not s.credibl_health_enabled:
        return 0
    client = get_client(s)
    if client is None:
        return 0
    res = poll_product(session, client, BY_KEY["health"])
    session.commit()
    from .. import worker
    worker.drain(session.get_bind())
    return 0 if res is None else res.stored
