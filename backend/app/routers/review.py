"""Data review queue. Rejected quote rows and registry matches wait here until an analyst resolves them."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import docstore
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session

router = APIRouter(prefix="/api/review", tags=["review"])
KEY = "review"
STATES = {"open", "resolved", "dismissed"}
CODES = {"AMBIGUOUS_SUPPLIER", "UNKNOWN_SUPPLIER", "UNRECOGNISED_CURRENCY", "INVALID_VALUE", "CREDIBL_MATCH"}


def _view(value: dict | None, version: int) -> dict[str, Any]:
    items = list(value.get("items") or []) if value else []
    return {"items": items, "version": version}


@router.get("")
def get_review(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    value, version = docstore.read(session, KEY)
    return _view(value, version)


@router.put("")
def put_review(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(require_capability("review.resolve"))) -> dict:
    if not isinstance(body, dict) or not isinstance(body.get("items"), list):
        raise HTTPException(422, "Review items must be a list.")
    for item in body["items"]:
        if not isinstance(item, dict) or not item.get("id"):
            raise HTTPException(422, "Every review item needs an id.")
        if item.get("state") not in STATES:
            raise HTTPException(422, "A review item must be open, resolved or dismissed.")
        if item.get("code") not in CODES:
            raise HTTPException(422, "The review code is not recognised.")
    saved = {"items": body["items"]}
    version = docstore.write(session, KEY, saved, actor.name)
    session.commit()
    return _view(saved, version)
