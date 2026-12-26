"""Polling: for each product that is switched on and due, read its plan, keep the answers, and record the run on the product's source row."""

import json
import logging
import time
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from .. import clock
from ..collect import add_run
from ..config import Settings, get_settings
from ..models import Source, SourceCommodity
from .client import CreditblClient
from .errors import CreditblError, NotLicensed
from .products import BY_KEY, COMMODITY, PRODUCTS, PROVIDER, Product, Req, enabled, minutes, plan_for, stop_after
from .read import _concat, _pages
from .store import latest_body, latest_page1, params_key, store_read

log = logging.getLogger("credibl")


@dataclass
class PollResult:
    product: str
    stored: int = 0
    unchanged: int = 0
    errors: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    status: str = "ok"


def ensure_source(session: Session, product: Product, mode: str) -> Source:
    src = session.get(Source, product.source_id)
    if src is None:
        src = Source(id=product.source_id, name=product.name, mode=mode, enabled=False, policy_hours=product.policy_hours, provider=PROVIDER)
        session.add(src)
        session.flush()
    src.provider, src.mode = PROVIDER, mode  # a poll relabels the source with the mode it ran in
    if session.get(SourceCommodity, (src.id, COMMODITY)) is None:
        session.add(SourceCommodity(source_id=src.id, commodity=COMMODITY))
        session.flush()
    return src


def ensure_sources(session: Session) -> None:
    """The product rows exist (migration 0013 adds them; this restores them after a reset). Disabled, hidden while the mode is off."""
    for p in PRODUCTS:
        if session.get(Source, p.source_id) is None:
            session.add(Source(id=p.source_id, name=p.name, mode="sample", enabled=False, policy_hours=p.policy_hours, provider=PROVIDER))
    session.flush()


def poll_product(session: Session, client: CreditblClient, product: Product) -> PollResult | None:
    """One poll of one product. Returns None when its source is paused."""
    src = ensure_source(session, product, client.mode)
    if src.last_attempt is None and not src.enabled:
        src.enabled = True  # the first poll of a product that is switched on in the settings; a later pause by an admin is respected
    if not src.enabled:
        return None
    registered = BY_KEY.get(product.key)
    if client.mode == "sample" and registered is not None and product.plan == registered.plan:
        from .replay import replay_plan
        queue = list(replay_plan(product))
    else:
        queue = list(plan_for(product, client.mode, now=clock.now()))
    res = PollResult(product.key)
    pace = 0.0
    src.last_attempt = clock.now()
    answered: list[dict] = []  # for follow_all
    asked: set[tuple[str, str]] = set()
    follow_all = product.follow_all if client.mode != "simulated" else None
    while queue or (follow_all and answered):
        if not queue:
            queue = [r for r in follow_all(answered) if (r.path, params_key(r.p)) not in asked]
            follow_all, pace = None, 0.11 if client.mode == "live" else 0.0  # stays under Credibl's 600 a minute
            continue
        req = queue.pop(0)
        asked.add((req.path, params_key(req.p)))
        if pace:
            time.sleep(pace)
        params = {**req.p, **({"limit": req.limit} if req.limit else {})}
        prior = latest_page1(session, src.id, req.path, params_key(params))
        try:
            pages = client.read(req.path, req.p, limit=req.limit, stop_after=stop_after(req, client.mode), if_none_match=prior.etag if prior else None)
        except NotLicensed as exc:
            res.errors.append(f"{req.path}: this credential does not include {product.name} ({exc.code}, request {exc.request_id})")
            break
        except CreditblError as exc:
            res.errors.append(f"{req.path}: {exc}")
            continue
        if stop_after(req, client.mode) and pages[-1].next_cursor:
            res.notes.append(f"replay: page 2 of {req.path.split(COMMODITY + '/', 1)[-1]} not saved")
        out = store_read(session, client, src.id, product.key, pages)
        res.stored += out.stored
        res.unchanged += out.unchanged
        if follow_all and req.path.endswith("/trade/dependency"):
            stored = latest_page1(session, src.id, req.path, params_key(params)) if pages[0].status != 200 else None
            docs = [pg.json for pg in pages] if stored is None else [body for _, body in _pages(session, stored)]
            answered.append(_concat(docs))
        if product.follow is not None:
            if pages[0].status == 200:
                doc = pages[0].json
            else:  # unchanged: the follow-up reads the copy already stored
                body = latest_body(session, src.id, req.path, params_key(params))
                doc = json.loads(body) if body else None
            if doc:
                queue.extend(product.follow(req.path, doc))
    now = clock.now()
    done = res.stored + res.unchanged
    res.status = "ok" if not res.errors else ("partial" if done else "failed")
    if done:
        src.last_usable = now
    src.last_error = res.errors[0][:300] if res.errors else None
    add_run(session, src.id, res.status, res.stored, res.unchanged, 0, "; ".join(res.errors + res.notes)[:500] or f"{product.name}: {res.stored} new, {res.unchanged} unchanged")
    if product.key == "c09" and res.stored:
        from .c09_lapse import lapse_hit_reviews

        lapse_hit_reviews(session)  # a decision on a possible match lapses when Credibl's hit changed
    log.info("credibl %s: %s, %d new, %d unchanged%s", product.key, res.status, res.stored, res.unchanged, f", {len(res.errors)} failed" if res.errors else "")
    return res


def poll_due(session: Session, client: CreditblClient, settings: Settings | None = None, next_at: dict[str, float] | None = None, *, now: float | None = None) -> dict[str, float]:
    """Poll every product that is switched on and due. Returns when each is next due (monotonic seconds)."""
    s = settings or get_settings()
    t = time.monotonic() if now is None else now
    nxt = dict(next_at or {})
    from .health_poll import live_health_configured
    for p in PRODUCTS:
        if p.key == "health" and live_health_configured(s):
            continue  # live /v1/health is polled separately, with no token
        if not enabled(s, p) or t < nxt.get(p.key, 0.0):
            continue
        try:
            poll_product(session, client, p)
            session.commit()
        except Exception:  # a failing product must not stop the others
            session.rollback()
            log.exception("credibl poll of %s failed", p.key)
        nxt[p.key] = t + minutes(s, p) * 60
    return nxt
