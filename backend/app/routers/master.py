"""Supplier master records. Shared, so a second user sees the same identities and qualifications."""

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import chain, clock, docstore
from ..access_rule import require_access
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session

router = APIRouter(prefix="/api/master", tags=["master"], dependencies=[Depends(require_access("api"))])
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
    current, _version = docstore.read(session, KEY)
    old_records = dict((current or {}).get("records") or {})
    for record_id, record in saved["records"].items():
        if not isinstance(record, dict):
            continue
        old_versions = {v.get("version") for v in ((old_records.get(record_id) or {}).get("versions") or []) if isinstance(v, dict)}
        fresh = [v for v in (record.get("versions") or []) if isinstance(v, dict) and v.get("version") not in old_versions]
        for version_row in sorted(fresh, key=lambda v: v.get("version") or 0):
            changes = version_row.get("changes") or []
            chain.append(
                session, at=str(version_row.get("at") or clock.now().isoformat()), by=str(version_row.get("by") or actor.name),
                area="Supplier master", action=f"{record_id}: version {version_row.get('version')}",
                detail="; ".join(str(change) for change in changes),
            )
    version = docstore.write(session, KEY, saved, actor.name)
    session.commit()
    return _view(saved, version)
