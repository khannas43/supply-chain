"""Ingest the saved replay answers so screens can read them without a worker.

Never runs in http mode. Never overwrites a live answer: sample rows are stored beside live
so replay (the gate) can serve them without changing the live label.
"""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_engine
from ..models import CreditblResponse
from .factory import get_client
from .poll import ensure_sources, poll_product
from .products import PRODUCTS
from .replay import SAMPLES

log = logging.getLogger("credibl")


def should_seed(settings: Settings) -> bool:
    if settings.credibl_mode == "http":
        return False
    if settings.credibl_mode in ("replay", "mock"):
        return True
    return settings.credibl_mode == "off" and settings.auth_mode == "dev"


def _has_sample(session: Session, product: str) -> bool:
    return session.scalars(
        select(CreditblResponse.id).where(CreditblResponse.product == product, CreditblResponse.mode == "sample").limit(1)
    ).first() is not None


def ingest_replay_samples(session: Session, settings: Settings | None = None) -> int:
    """Poll every supported product through the replay client and process the figures. Returns answers stored."""
    s = settings or get_settings()
    if not should_seed(s):
        return 0
    if not (SAMPLES / "live" / "index.json").exists():
        log.warning("live Credibl fixtures are missing; screens will have nothing stored")
        return 0
    from ..config import Settings as S
    replay = get_client(S(credibl_mode="replay", credibl_samples_dir=s.credibl_samples_dir, credibl_token_auth=s.credibl_token_auth))
    if replay is None:
        return 0
    ensure_sources(session)
    session.flush()
    stored = 0
    from .. import worker
    for p in PRODUCTS:
        if not p.supported or _has_sample(session, p.key):
            continue
        res = poll_product(session, replay, p)
        if res:
            stored += res.stored
    session.commit()
    worker.drain(session.get_bind())
    return stored


def ingest_on_start() -> None:
    s = get_settings()
    if not s.credibl_seed_on_start or not should_seed(s):
        return
    try:
        with Session(get_engine()) as session:
            n = ingest_replay_samples(session, s)
            log.info("seeded %d Credibl sample answers", n)
    except Exception:
        log.exception("Credibl sample seed failed")
