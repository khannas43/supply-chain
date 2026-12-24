"""C-09 sanctions screening for our own suppliers.

Check with Credibl (analyst, steward, admin): sends the names and identifiers of a selection (1 to 100) and keeps what comes back.
Confirm, reject or reopen a possible match (the same three roles): one audit row in the same transaction as the decision, or no decision.
A match is never confirmed by name alone (see credibl/c09.py). Sanctions stay a flag: nothing here removes a supplier.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import chain, clock
from ..access_rule import require_access
from ..auth import Actor, current_actor, require_capability
from ..config import get_settings
from ..credibl import c09
from ..credibl.client import CreditblClient
from ..credibl.errors import CreditblError, CreditblProblem, RateLimited
from ..credibl.factory import get_client
from ..credibl.products import C
from ..credibl.read import latest_answers
from ..deps import get_session
from ..models import HitReview, SupplierMatch, SupplierScreening

router = APIRouter(prefix="/api/c09", tags=["c09"], dependencies=[Depends(require_access("api"))])
AREA = "Sanctions screening"


def credibl_client() -> CreditblClient | None:
    """The client for the configured mode. Tests replace this with a scripted one."""
    return get_client(get_settings())


class SupplierIn(BaseModel):
    id: str = Field(min_length=1, max_length=60)
    name: str = Field(default="", max_length=300)
    country: str = Field(default="", max_length=10)
    lei: str = Field(default="", max_length=40)
    registration: str = Field(default="", max_length=80)  # scheme:number


class CheckIn(BaseModel):
    suppliers: list[SupplierIn] = Field(min_length=1, max_length=c09.MAX_QUERIES)


class DecisionIn(BaseModel):
    decision: Literal["confirm", "reject", "reopen"]
    reason: str = Field(min_length=3, max_length=1000)


ROLE_WORD = {"admin": "Platform Admin", "steward": "Data Steward", "analyst": "Risk Analyst"}


def _role(actor: Actor) -> str:
    return next((ROLE_WORD[r] for r in ("admin", "steward", "analyst") if r in actor.roles), "Not given")


def _entities(session: Session) -> dict[str, dict]:
    """Every stored C-09 company by id, for its roles (sites) and identifiers."""
    out: dict[str, dict] = {}
    for env in latest_answers(session, "c09"):
        data = env.get("data")
        for e in data if isinstance(data, list) else [data]:
            if isinstance(e, dict) and e.get("entity_id"):
                out[e["entity_id"]] = e
    return out


def _match_json(m: SupplierMatch, entities: dict[str, dict]) -> dict:
    return {
        "id": m.id, "supplier_id": m.supplier_id, "entity_id": m.entity_id, "entity_name": m.entity_name, "entity_country": m.entity_country,
        "state": m.state, "basis": m.basis, "score": m.score, "screening": m.screening, "dataset_version": m.dataset_version,
        "checked_by": m.checked_by, "checked_at": m.checked_at.isoformat(), "decided_by": m.decided_by,
        "decided_at": m.decided_at.isoformat() if m.decided_at else None, "reason": m.reason,
        "site_ids": c09.sites_of(entities.get(m.entity_id)),
    }


def view(session: Session) -> dict:
    entities = _entities(session)
    matches = session.scalars(select(SupplierMatch).order_by(SupplierMatch.id)).all()
    screenings = session.scalars(select(SupplierScreening)).all()
    reviews = session.scalars(select(HitReview).order_by(HitReview.id)).all()
    return {
        "hit_reviews": [{"id": h.id, "entity_id": h.entity_id, "designation_key": h.designation_key, "list_id": h.list_id, "state": h.state, "reason": h.reason,
                         "decided_by": h.decided_by, "decided_role": h.decided_role, "decided_at": h.decided_at.isoformat(), "dataset_version": h.dataset_version} for h in reviews],
        "matches": [_match_json(m, entities) for m in matches],
        "screenings": {s.supplier_id: {"screening": s.screening, "dataset_version": s.dataset_version, "checked_by": s.checked_by, "checked_at": s.checked_at.isoformat()} for s in screenings},
    }


def apply_results(session: Session, doc: dict, sent: dict[str, dict], who: str, now) -> None:
    """Keep what Credibl answered for the queries we sent. A person's decision stands; only what Credibl says about the company is refreshed."""
    version = (doc.get("meta") or {}).get("dataset_version")
    entities = _entities(session)
    for r in doc["data"]:
        sid = r.get("id")
        if sid not in sent:
            continue
        own = r.get("query_screening") or (r.get("result") or {}).get("screening") or {}
        row = session.get(SupplierScreening, sid)
        if row is None:
            session.add(SupplierScreening(supplier_id=sid, screening=own, dataset_version=version, checked_by=who, checked_at=now))
        else:
            row.screening, row.dataset_version, row.checked_by, row.checked_at = own, version, who, now
        for cand in r.get("candidates") or []:
            state = c09.classify(cand, sent[sid], entities.get(cand.get("entity_id")))
            if state is None or not cand.get("entity_id"):
                continue
            m = session.scalar(select(SupplierMatch).where(SupplierMatch.supplier_id == sid, SupplierMatch.entity_id == cand["entity_id"]))
            score = str(cand.get("match_score")) if cand.get("match_score") is not None else None
            if m is None:
                session.add(SupplierMatch(
                    supplier_id=sid, entity_id=cand["entity_id"], entity_name=str(cand.get("name") or cand["entity_id"]), entity_country=cand.get("country"),
                    state=state, basis=cand.get("match_basis"), score=score, screening=cand.get("screening") or {}, dataset_version=version, checked_by=who, checked_at=now,
                ))
                continue
            if m.state not in (c09.REJECTED, c09.CONFIRMED_PERSON):
                m.state = state
            m.entity_name, m.entity_country = str(cand.get("name") or m.entity_name), cand.get("country") or m.entity_country
            m.basis, m.screening, m.dataset_version, m.score = cand.get("match_basis"), cand.get("screening") or {}, version, score or m.score
            m.checked_by, m.checked_at = who, now


@router.get("/matches")
def matches(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    return view(session)


@router.post("/check")
def check(
    body: CheckIn,
    session: Session = Depends(get_session),
    actor: Actor = Depends(require_capability("c09.check")),
    client: CreditblClient | None = Depends(credibl_client),
) -> dict:
    if client is None:
        raise HTTPException(409, "Credibl is not connected, so nothing was sent.")
    try:
        queries = c09.build_queries([s.model_dump() for s in body.suppliers])
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    try:
        answer = client.post_json(f"{C}/entity-matches", {"queries": queries}, calls=len(queries))
    except RateLimited as exc:
        raise HTTPException(429, str(exc.detail or "Credibl's limit of calls a minute was reached. Try again in a minute.")) from None
    except (CreditblProblem, CreditblError) as exc:
        # the message never holds a name, a token or a secret
        raise HTTPException(502, f"Credibl did not answer the check ({getattr(exc, 'code', 'error')}).") from None
    doc = answer.json
    version = (doc.get("meta") or {}).get("dataset_version")
    sent = {q["id"]: q for q in queries}
    now = clock.now()
    apply_results(session, doc, sent, actor.name, now)
    session.flush()
    chain.append(
        session, at=now.isoformat(), by=actor.name, area=AREA, action=f"Check with Credibl: {len(queries)} supplier(s)",
        detail=f"Supplier ids {', '.join(sorted(sent))}; dataset {version or 'not given'}. Names and identifiers were sent to Credibl.",
    )
    session.commit()
    return view(session)


@router.post("/matches/{match_id}/decision")
def decision(
    match_id: int,
    body: DecisionIn,
    session: Session = Depends(get_session),
    actor: Actor = Depends(require_capability("c09.decide")),
) -> dict:
    m = session.get(SupplierMatch, match_id)
    if m is None:
        raise HTTPException(404, "No such match")
    old = m.state
    try:
        new = c09.decide(old, body.decision)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
    now = clock.now()
    m.state, m.decided_by, m.decided_at, m.reason = new, actor.name, now, body.reason.strip()
    # the audit row and the decision are one transaction: both happen or neither does
    chain.append(
        session, at=now.isoformat(), by=actor.name, area=AREA, action=f"{body.decision.title()} match: {m.supplier_id} / {m.entity_id}",
        detail=f"{old} -> {new}; reason: {m.reason}; Credibl {m.basis or 'basis not given'} score {m.score or 'not given'}; dataset {m.dataset_version or 'not given'}",
    )
    session.commit()
    return _match_json(m, _entities(session))


class HitDecisionIn(BaseModel):
    entity_id: str = Field(min_length=1, max_length=120)
    designation_key: str = Field(min_length=1, max_length=200)
    decision: Literal["confirm", "reject", "reopen"]
    reason: str = Field(min_length=3, max_length=1000)


@router.post("/hits/decision")
def hit_decision(
    body: HitDecisionIn,
    session: Session = Depends(get_session),
    actor: Actor = Depends(require_capability("c09.decide")),
) -> dict:
    """Confirm or reject a list entry Credibl scored as a possible match for one of its companies. Only an entry that is stored and waiting can be decided."""
    entity = _entities(session).get(body.entity_id)
    hit = next((h for h in ((entity or {}).get("screening") or {}).get("hits") or [] if h.get("designation_key") == body.designation_key), None)
    if hit is None or (hit.get("decision") != "needs_review" and not session.scalar(select(HitReview).where(HitReview.entity_id == body.entity_id, HitReview.designation_key == body.designation_key))):
        raise HTTPException(404, "That list entry is not waiting for review")
    row = session.scalar(select(HitReview).where(HitReview.entity_id == body.entity_id, HitReview.designation_key == body.designation_key))
    old = row.state if row else "needs_review"
    try:
        new = c09.decide(old, body.decision)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
    now = clock.now()
    version = None
    for env in latest_answers(session, "c09"):
        version = env.get("dataset_version") or version
    if new == c09.NEEDS_REVIEW:
        if row is not None:
            session.delete(row)  # reopened: back to waiting; the audit row below keeps the history
    elif row is None:
        session.add(HitReview(entity_id=body.entity_id, designation_key=body.designation_key, list_id=hit.get("list_id"), state=new, reason=body.reason.strip(), decided_by=actor.name, decided_role=_role(actor), decided_at=now, dataset_version=version, hit_fingerprint=c09.entity_fingerprint(entity)))
    else:
        row.state, row.reason, row.decided_by, row.decided_role, row.decided_at, row.dataset_version, row.hit_fingerprint = new, body.reason.strip(), actor.name, _role(actor), now, version, c09.entity_fingerprint(entity)
    chain.append(
        session, at=now.isoformat(), by=actor.name, area=AREA, action=f"{body.decision.title()} list entry: {body.entity_id} / {body.designation_key}",
        detail=f"{old} -> {new}; reason: {body.reason.strip()}; Credibl {hit.get('match_basis') or 'basis not given'} score {hit.get('match_score') or 'not given'} on {hit.get('list_id') or 'list not given'}; dataset {version or 'not given'}",
    )
    session.commit()
    return view(session)
