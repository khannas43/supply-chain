"""The raw store with versions. Every answer is kept byte for byte (the evidence store) with what answered it (credibl_response).

Asking again and getting the same answer stores nothing new: a 304 to If-None-Match, or the same checksum, only moves `last_checked_at`.
A changed answer is a new row, so earlier versions stay readable, and a decision pack that recorded a dataset_version can read exactly that answer.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import clock
from ..collect import collect
from ..models import CreditblResponse, Ingestion
from ..storage import get_store
from .client import Answer, CreditblClient, PIN_PARAMS


def params_key(params: dict) -> str:
    """The question in a fixed order, without the page bookmark: the same question always has the same key."""
    return "&".join(f"{k}={params[k]}" for k in sorted(params) if k != "cursor")


def unpinned(params: dict) -> dict:
    return {k: v for k, v in params.items() if k not in PIN_PARAMS and k != "cursor"}


@dataclass
class StoreResult:
    stored: int = 0
    unchanged: int = 0


def new_read_id() -> str:
    return f"rd-{uuid.uuid4().hex[:16]}"


def latest_page1(session: Session, source_id: str, path: str, key: str) -> CreditblResponse | None:
    return session.scalars(
        select(CreditblResponse).where(CreditblResponse.source_id == source_id, CreditblResponse.path == path, CreditblResponse.params_key == key,
                                       CreditblResponse.page == 1).order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
    ).first()


def _touch_read(session: Session, read_id: str) -> int:
    n = 0
    for r in session.scalars(select(CreditblResponse).where(CreditblResponse.read_id == read_id)):
        r.last_checked_at = clock.now()
        n += 1
    return n


def store_read(session: Session, client: CreditblClient, source_id: str, product: str, pages: list[Answer]) -> StoreResult:
    """Keep the pages of one read. A page identical to the stored copy, or a 304, adds nothing."""
    out, read_id, now = StoreResult(), new_read_id(), clock.now()
    for a in pages:
        key = params_key(a.params)
        if a.status == 304:
            prior = latest_page1(session, source_id, a.path, key)
            if prior is not None:
                _touch_read(session, prior.read_id)
                # sample → live is an upgrade; live → sample must not wipe the live label (the gate replays beside live)
                if prior.mode != client.mode and client.mode == "live":
                    prior.mode = client.mode
            out.unchanged += 1
            continue
        prior_rows = session.scalars(
            select(CreditblResponse).where(CreditblResponse.source_id == source_id, CreditblResponse.path == a.path, CreditblResponse.params_key == key,
                                           CreditblResponse.page == a.page).order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
        ).all()
        same_mode = next((r for r in prior_rows if r.mode == client.mode and r.checksum == a.checksum), None)
        if same_mode is not None:
            same_mode.last_checked_at = now
            out.unchanged += 1
            continue
        newest = prior_rows[0] if prior_rows else None
        if newest is not None and newest.checksum == a.checksum:
            if client.mode == "live":
                newest.last_checked_at = now
                newest.mode = client.mode
                out.unchanged += 1
                continue
            # live row, sample client: keep the live row and store a sample copy below
        got = collect(session, source_id, a.body, mode=client.mode, published_at=a.date)
        meta = a.meta
        session.add(CreditblResponse(
            source_id=source_id, product=product, path=a.path, params={k: v for k, v in a.params.items() if k != "cursor"}, params_key=key,
            pin_kind=a.pin[0] if a.pin else None, pin_value=a.pin[1] if a.pin else None, read_id=read_id, page=a.page,
            dataset_version=meta.get("dataset_version"), methodology_version=meta.get("methodology_version"), etag=a.etag, response_date=a.date,
            header_note=client.header_note, checksum=a.checksum, status_code=a.status, request_id=a.request_id,
            unavailable_reason=meta.get("unavailable_reason"), stale=bool(meta.get("stale")), degraded=bool(meta.get("degraded")), mode=client.mode,
            ingestion_id=got.ingestion_id, fetched_at=now, last_checked_at=now,
        ))
        session.flush()
        out.stored += 1
    return out


def stored_read(session: Session, source_id: str, path: str, params: dict, dataset_version: str) -> list[tuple[CreditblResponse, bytes]]:
    """The pages of the stored read that dataset_version answered, in page order: what a decision pack pinned to that version reads again."""
    key = params_key(unpinned(params))
    last = session.scalars(
        select(CreditblResponse).where(CreditblResponse.source_id == source_id, CreditblResponse.path == path, CreditblResponse.params_key == key,
                                       CreditblResponse.dataset_version == dataset_version, CreditblResponse.page == 1)
        .order_by(CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
    ).first()
    if last is None:
        return []
    rows = session.scalars(select(CreditblResponse).where(CreditblResponse.read_id == last.read_id).order_by(CreditblResponse.page)).all()
    store = get_store()
    return [(r, store.get(session.get(Ingestion, r.ingestion_id).object_key)) for r in rows]


def latest_body(session: Session, source_id: str, path: str, key: str) -> bytes | None:
    """The bytes of the newest stored page 1 for a question, or None."""
    row = latest_page1(session, source_id, path, key)
    return None if row is None else get_store().get(session.get(Ingestion, row.ingestion_id).object_key)
