"""Read stored Credibl answers for the screens. Missing figures stay null with a reason; they are never 0."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import clock, docstore
from ..config import get_settings
from ..models import CreditblFigure, CreditblResponse, Ingestion
from ..settings_rules import migrate_settings_doc, tunables_of
from ..storage import get_store
from .adapt import adapt_envelope
from .products import _PARTNER_KEY, BY_KEY, C, is_partner_path, live_plan, path_allowed
from .store import params_key


def stored_mode_for(credibl_mode: str) -> str | None:
    """Which stored answer mode the current CREDIBL_MODE should serve. None: no filter (dev tests, mode off)."""
    if credibl_mode == "replay":
        return "sample"
    if credibl_mode == "mock":
        return "simulated"
    if credibl_mode == "http":
        return "live"
    return None


def _iso(v: datetime | None) -> str | None:
    return None if v is None else v.isoformat()


def _pages(session: Session, row: CreditblResponse) -> list[tuple[CreditblResponse, dict]]:
    rows = session.scalars(
        select(CreditblResponse).where(CreditblResponse.read_id == row.read_id).order_by(CreditblResponse.page)
    ).all()
    store = get_store()
    out = []
    for r in rows:
        body = store.get(session.get(Ingestion, r.ingestion_id).object_key)
        out.append((r, json.loads(body)))
    return out


def _concat(pages: list[dict]) -> dict:
    first = pages[0]
    data = first.get("data")
    if isinstance(data, list):
        merged = []
        for p in pages:
            chunk = p.get("data")
            if isinstance(chunk, list):
                merged.extend(chunk)
        return {**first, "data": merged}
    return first


def envelope_of(session: Session, row: CreditblResponse) -> dict:
    pages = _pages(session, row)
    doc = adapt_envelope(row.product, _concat([p[1] for p in pages]))
    meta = doc.get("meta") if isinstance(doc.get("meta"), dict) else {}
    sources = meta.get("sources") if isinstance(meta.get("sources"), list) else []
    first_src = sources[0] if sources and isinstance(sources[0], dict) else {}
    licence = first_src.get("licence")
    return {
        "product": row.product,
        "path": row.path,
        "params": row.params,
        "params_key": row.params_key,
        "dataset_version": row.dataset_version,
        "fetched_at": _iso(row.fetched_at),
        "last_checked_at": _iso(row.last_checked_at),
        "stale": bool(row.stale),
        "degraded": bool(row.degraded),
        "unavailable_reason": row.unavailable_reason,
        "mode": row.mode,
        "source": {
            "id": first_src.get("id"),
            "licence": "Licence not stated" if licence is None else licence,
            "attribution": first_src.get("attribution"),
            "display": first_src.get("display"),
        },
        "data": doc.get("data"),
        "meta": {**meta, "environment": get_settings().credibl_environment, "c07_numbers": bool(get_settings().c07_show_numbers)},
        "pagination": doc.get("pagination"),
    }


def latest_for_path(session: Session, product: str, path: str, key: str | None = None) -> CreditblResponse | None:
    src = BY_KEY[product].source_id
    q = select(CreditblResponse).where(
        CreditblResponse.source_id == src, CreditblResponse.path == path, CreditblResponse.page == 1,
    )
    if key is not None:
        q = q.where(CreditblResponse.params_key == key)
    want = stored_mode_for(get_settings().credibl_mode)
    if want:
        q = q.where(CreditblResponse.mode == want)
    return session.scalars(q.order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())).first()


def _keys_of(reqs) -> tuple[set[str], set[tuple[str, str]]]:
    def key_of(r):
        return params_key({**r.p, **({"limit": r.limit} if r.limit else {})})
    return {r.path for r in reqs}, {(r.path, key_of(r)) for r in reqs}


def _current_plan_keys(product: str, mode: str) -> tuple[set[str], set[tuple[str, str]]]:
    """Paths and keys the current plan asks. Mock keeps the saved-sample plan; replay and live use the live fixtures."""
    p = BY_KEY[product]
    if mode == "simulated":
        return _keys_of(p.plan)
    reqs = list(live_plan(p, now=clock.now()))
    try:
        from .replay import replay_plan
        reqs += list(replay_plan(p))
    except Exception:
        pass
    return _keys_of(reqs)


FIRST_PAINT_PRODUCT = "apt"  # the C-03 dependency rows the first screen shows; the other products are fetched when picked


def _head(row: CreditblResponse) -> dict:
    return {"product": row.product, "path": row.path, "params_key": row.params_key, "dataset_version": row.dataset_version,
            "fetched_at": _iso(row.fetched_at), "mode": row.mode, "stale": bool(row.stale), "degraded": bool(row.degraded), "data": [], "lazy": True}


def c03_first_paint(session: Session, row: CreditblResponse) -> dict | None:
    """C-03 is large. The first screen gets the partner lists named but not carried (from the stored row alone, no body read), and the
    dependency rows of one product. None means: send the whole answer."""
    env = {"environment": get_settings().credibl_environment}
    if is_partner_path(row.path):
        q = dict(row.params or {})
        meta = {**env, "country": row.path.split("/")[-2], "direction": q.get("direction"), "product": q.get("product"),
                "year": int(q["year"]) if str(q.get("year", "")).isdigit() else None, "dataset_version": row.dataset_version}
        return {**_head(row), "meta": meta, "rows": 0 if row.unavailable_reason else 1}
    if row.path.endswith("/trade/dependency") and (row.params or {}).get("product") != FIRST_PAINT_PRODUCT:
        full = envelope_of(session, row)
        meta = {k: full["meta"].get(k) for k in ("product", "year", "source", "dataset_version", "unavailable_reason")}
        return {**_head(row), "meta": {**env, **meta}, "rows": len(full["data"] or [])}
    return None


def latest_answers(session: Session, product: str, light: Callable[[Session, CreditblResponse], dict | None] | None = None) -> list[dict]:
    src = BY_KEY[product].source_id
    rows = session.scalars(
        select(CreditblResponse).where(CreditblResponse.source_id == src, CreditblResponse.page == 1)
        .order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
    ).all()
    seen: set[tuple[str, str]] = set()
    planned: dict[str, tuple[set[str], set[tuple[str, str]]]] = {}
    want = stored_mode_for(get_settings().credibl_mode)
    out = []
    for r in rows:
        if want and r.mode != want:
            continue
        k = (r.path, r.params_key)
        if k in seen:
            continue
        if r.mode not in planned:
            planned[r.mode] = _current_plan_keys(product, r.mode)
        plan_paths, plan_keys = planned[r.mode]
        if r.path in plan_paths and k not in plan_keys:
            continue
        seen.add(k)
        out.append((light(session, r) if light else None) or envelope_of(session, r))
    return out


def question_ok(product: str, path: str, key: str | None) -> bool:
    p = BY_KEY.get(product)
    if p is None or not p.supported:
        return False
    if not path_allowed(p, path, now=clock.now()):
        return False
    if key is None:
        return True
    allowed = {params_key(r.p) for r in p.plan} | {params_key(r.p) for r in live_plan(p, now=clock.now())}
    try:
        from .replay import replay_plan
        allowed |= {params_key(r.p) for r in replay_plan(p)}
    except Exception:
        pass
    if product == "c01" and path.startswith(f"{C}/versions/") and path.endswith("/checks"):
        return True
    if product == "c03" and is_partner_path(path):
        return key == "" or bool(_PARTNER_KEY.fullmatch(key))
    if product == "c05" and path == f"{C}/publications":
        return key in ("", "product=c05_registry")
    if product == "c09" and path.startswith(f"{C}/entities/"):
        return key == ""
    return key in allowed or key == ""


def world_monitor_tier(session: Session) -> str:
    value, _ = docstore.read(session, "settings")
    value, _ = migrate_settings_doc(value)
    return tunables_of(value).get("worldMonitorTier") or "unconfirmed"


def may_see_c07_numbers(roles: frozenset[str], tier: str) -> bool:
    """Credibl: bands only for every role, for now (23 Dec). Roles and the display tier do not matter until C07_SHOW_NUMBERS is on."""
    return bool(get_settings().c07_show_numbers)


def withhold_c07(doc: dict) -> dict:
    """Drop numeric C-07 scores; ratings (band) stay. Used when the licence tier is not business."""

    def walk(o):
        if isinstance(o, dict):
            out = {}
            for k, v in o.items():
                if k in ("raw", "score", "value") and isinstance(v, (str, int, float)):
                    out[k] = None
                    out.setdefault("missing_reason", "licence_restricted")
                elif k == "value" and isinstance(v, dict) and "value" in v:
                    inner = dict(v)
                    inner["value"] = None
                    inner["missing_reason"] = inner.get("missing_reason") or "licence_restricted"
                    out[k] = inner
                else:
                    out[k] = walk(v)
            return out
        if isinstance(o, list):
            return [walk(x) for x in o]
        return o

    return walk(doc)


def figures_of(session: Session, product: str, subject: str | None, field: str | None) -> list[dict]:
    src = BY_KEY[product].source_id
    latest = session.scalars(
        select(CreditblResponse).where(CreditblResponse.source_id == src, CreditblResponse.page == 1)
        .order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
    ).all()
    ingestions = []
    seen = set()
    for r in latest:
        k = (r.path, r.params_key)
        if k in seen:
            continue
        seen.add(k)
        pages = session.scalars(select(CreditblResponse.ingestion_id).where(CreditblResponse.read_id == r.read_id)).all()
        ingestions.extend(pages)
    if not ingestions:
        return []
    q = select(CreditblFigure).where(CreditblFigure.ingestion_id.in_(ingestions))
    if subject:
        q = q.where(CreditblFigure.subject == subject)
    if field:
        q = q.where(CreditblFigure.field == field)
    rows = session.scalars(q.order_by(CreditblFigure.id)).all()
    return [
        {
            "subject": f.subject, "field": f.field, "path": f.path,
            "value_text": f.value_text, "value_num": None if f.value_num is None else str(f.value_num),
            "missing_reason": f.missing_reason, "unavailable_reason": f.unavailable_reason,
            "unit": f.unit, "method": f.method, "stale": f.stale,
            "source_id": f.source_id, "licence": f.licence, "display": f.display, "attribution": f.attribution,
        }
        for f in rows
    ]
