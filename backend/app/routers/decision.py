"""The decision in progress and the packs issued from it.

The rules the screen shows are enforced here: a recommendation needs a rationale before it is submitted, the person who recorded it
cannot review it, a pack is issued only after the review is confirmed, and an issued pack never changes (the table rejects UPDATE and
DELETE). Each step writes an audit event.
"""

import json
from copy import deepcopy
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import audit, chain, clock
from ..access_rule import require_access
from ..auth import Actor, require_role
from ..deps import get_session
from ..models import DecisionState, IssuedPack

router = APIRouter(prefix="/api/decision", tags=["decision"], dependencies=[Depends(require_access("api"))])
WHO = ("analyst", "manager", "steward", "admin")  # the roles that can open Decision & pack
EMPTY: dict[str, Any] = {"recommendId": None, "rationale": "", "recordedBy": None, "recordedById": None, "recordedAt": None, "submitted": False, "review": None}


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class DraftPatch(_Strict):
    recommendId: str | None = Field(default=None, max_length=60)
    rationale: str | None = Field(default=None, max_length=4000)
    clientSeq: int | None = None


class ReviewIn(_Strict):
    outcome: Literal["confirmed", "returned"]
    comment: str = Field(default="", max_length=2000)


class IssueIn(_Strict):
    data: dict[str, Any]


class PackOut(BaseModel):
    version: int
    issuedAt: str
    issuedBy: str
    reviewedBy: str
    data: dict[str, Any]


class DecisionOut(BaseModel):
    draft: dict[str, Any]
    packs: list[PackOut]


def _state(session: Session, lock: bool = False) -> DecisionState:
    st = session.get(DecisionState, 1, with_for_update=lock)
    if st is not None:
        return st
    # Two screens can open the decision together and both try to create the single row.
    try:
        with session.begin_nested():
            session.add(DecisionState(id=1, draft=deepcopy(EMPTY), updated_at=clock.now()))
            session.flush()
    except IntegrityError:
        pass
    st = session.get(DecisionState, 1, with_for_update=lock)
    if st is None:
        raise HTTPException(500, "The decision could not be loaded")
    return st


def _pack(p: IssuedPack) -> PackOut:
    return PackOut(version=p.version, issuedAt=p.issued_at.isoformat(), issuedBy=p.issued_by, reviewedBy=p.reviewed_by, data=p.data)


def _out(session: Session) -> DecisionOut:
    st = _state(session)
    packs = session.scalars(select(IssuedPack).order_by(IssuedPack.version)).all()
    return DecisionOut(draft=st.draft, packs=[_pack(p) for p in packs])


def _save(session: Session, st: DecisionState, draft: dict, actor: Actor, event: str, detail: dict) -> DecisionOut:
    st.draft, st.updated_at = draft, clock.now()
    audit.record(session, actor.name, event, "decision", json.dumps(detail))
    session.commit()
    return _out(session)


@router.get("", response_model=DecisionOut)
def get_decision(session: Session = Depends(get_session), _a: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    out = _out(session)
    session.commit()  # the first read creates the single row
    return out


@router.put("/draft", response_model=DecisionOut)
def edit_draft(body: DraftPatch, session: Session = Depends(get_session), actor: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    st = _state(session, lock=True)
    draft = deepcopy(st.draft)
    seq = body.clientSeq
    stored_seq = draft.get("clientSeq")
    # A slow save from an earlier edit must not overwrite a newer draft, or reopen a review that newer edit already passed.
    if isinstance(seq, int) and isinstance(stored_seq, int) and seq <= stored_seq:
        session.commit()
        return _out(session)
    patch = body.model_dump(exclude_unset=True, exclude={"clientSeq"})
    if not patch:
        raise HTTPException(422, "Nothing to change")
    changed = any(draft.get(key) != value for key, value in patch.items())
    if isinstance(seq, int):
        draft["clientSeq"] = seq
    if not changed:
        st.draft = draft
        session.commit()  # a repeated save of the same draft must not reopen a submitted review
        return _out(session)
    reopen = bool(draft.get("submitted") or draft.get("review"))  # changing the recommendation or rationale reopens the review
    draft.update(patch)
    if reopen:
        draft["submitted"], draft["review"] = False, None
    return _save(session, st, draft, actor, "decision.drafted", {"fields": sorted(patch), "reopened": reopen})


@router.post("/submit", response_model=DecisionOut)
def submit(session: Session = Depends(get_session), actor: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    st = _state(session, lock=True)
    draft = deepcopy(st.draft)
    if not draft.get("recommendId"):
        raise HTTPException(409, "Choose a recommended supplier first")
    if len((draft.get("rationale") or "").strip()) < 10:
        raise HTTPException(409, "Write a rationale of at least a sentence first")
    draft.update(recordedBy=actor.name, recordedById=actor.id, recordedAt=clock.now().isoformat(), submitted=True, review=None)
    chain.append(session, at=draft["recordedAt"], by=actor.name, area="Decision", action="Recommendation submitted for review", detail=draft.get("rationale") or "")
    return _save(session, st, draft, actor, "decision.submitted", {"recommendId": draft["recommendId"]})


@router.post("/review", response_model=DecisionOut)
def review(body: ReviewIn, session: Session = Depends(get_session), actor: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    st = _state(session, lock=True)
    draft = deepcopy(st.draft)
    if not draft.get("submitted") or draft.get("review"):
        raise HTTPException(409, "There is no submitted recommendation waiting for review")
    if draft.get("recordedById") == actor.id:
        raise HTTPException(403, "You recorded this recommendation, so a different team member must review it")
    if body.outcome == "returned" and not body.comment.strip():
        raise HTTPException(422, "Say what needs changing when returning a recommendation")
    draft["review"] = {"by": actor.name, "at": clock.now().isoformat(), "outcome": body.outcome, "comment": body.comment.strip()}
    draft["submitted"] = body.outcome == "confirmed"
    action = "Review confirmed" if body.outcome == "confirmed" else "Returned for changes"
    chain.append(session, at=draft["review"]["at"], by=actor.name, area="Decision", action=action, detail=draft["review"]["comment"])
    return _save(session, st, draft, actor, "decision.reviewed", {"outcome": body.outcome, "recordedBy": draft.get("recordedBy")})


@router.post("/issue", response_model=DecisionOut, status_code=201)
def issue(body: IssueIn, session: Session = Depends(get_session), actor: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    st = _state(session, lock=True)
    rev = st.draft.get("review")
    if not rev or rev.get("outcome") != "confirmed":
        raise HTTPException(409, "A pack can be issued only after the review is confirmed")
    if len(json.dumps(body.data)) > 2_000_000:
        raise HTTPException(413, "The pack is too large")
    version = (session.scalar(select(func.max(IssuedPack.version))) or 0) + 1
    at = clock.now().isoformat()
    session.add(IssuedPack(version=version, issued_at=clock.now(), issued_by=actor.name, reviewed_by=rev["by"], data=body.data))
    audit.record(session, actor.name, "decision.issued", "decision", json.dumps({"version": version, "reviewedBy": rev["by"]}))
    chain.append(session, at=at, by=actor.name, area="Decision", action=f"Pack version {version} issued", detail=f"Reviewed by {rev['by']}")
    session.commit()
    return _out(session)


@router.post("/reset", response_model=DecisionOut)
def reset(session: Session = Depends(get_session), actor: Actor = Depends(require_role(*WHO))) -> DecisionOut:
    """Start a new decision. Issued packs stay."""
    st = _state(session, lock=True)
    return _save(session, st, deepcopy(EMPTY), actor, "decision.reset", {})
