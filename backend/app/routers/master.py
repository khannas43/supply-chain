"""Supplier master records. Shared, so a second user sees the same identities and qualifications."""

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import docstore
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session

router = APIRouter(prefix="/api/master", tags=["master"])
KEY = "master"
LEI = re.compile(r"^[A-Z0-9]{20}$")


def _view(value: dict | None, version: int) -> dict[str, Any]:
    records = dict(value.get("records") or {}) if value else {}
    return {"records": records, "version": version}


@router.get("")
def get_master(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    value, version = docstore.read(session, KEY)
    return _view(value, version)


@router.put("")
def put_master(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(require_capability("master.edit"))) -> dict:
    if not isinstance(body, dict) or not isinstance(body.get("records"), dict):
        raise HTTPException(422, "Supplier master records must be an object.")
    for record in body["records"].values():
        if not isinstance(record, dict):
            raise HTTPException(422, "A LEI has 20 letters and digits.")
        lei = record.get("lei") or ""
        if lei and not LEI.fullmatch(str(lei)):
            raise HTTPException(422, "A LEI has 20 letters and digits.")
    saved = {"records": body["records"]}
    version = docstore.write(session, KEY, saved, actor.name)
    session.commit()
    return _view(saved, version)
