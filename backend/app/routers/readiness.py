"""Credibl readiness checklist. The catalogue lives in the client; the server keeps status and the log."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import docstore
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session

router = APIRouter(prefix="/api/readiness", tags=["readiness"])
KEY = "readiness"
STATUSES = {"awaiting", "received", "confirmed", "blocked"}


def _view(value: dict | None, version: int) -> dict[str, Any]:
    if not value:
        return {"items": [], "log": [], "version": version}
    return {"items": list(value.get("items") or []), "log": list(value.get("log") or []), "version": version}


@router.get("")
def get_readiness(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    value, version = docstore.read(session, KEY)
    return _view(value, version)


@router.put("")
def put_readiness(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(require_capability("config.edit"))) -> dict:
    if not isinstance(body, dict) or not isinstance(body.get("items"), list) or not isinstance(body.get("log"), list):
        raise HTTPException(422, "Readiness needs an item list and a log.")
    for item in body["items"]:
        if not isinstance(item, dict) or item.get("status") not in STATUSES:
            raise HTTPException(422, "Status must be awaiting, received, confirmed or blocked.")
    saved = {"items": body["items"], "log": list(body["log"])[:200]}
    version = docstore.write(session, KEY, saved, actor.name)
    session.commit()
    return _view(saved, version)
