"""Scoring settings and the change log. Shared by every signed-in user."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import chain, clock, docstore
from ..access_rule import require_access
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session
from ..settings_rules import change_entries, migrate_settings_doc, normalize, tunables_of, validate_change

router = APIRouter(prefix="/api/settings", tags=["settings"], dependencies=[Depends(require_access("api"))])
KEY = "settings"
FIELDS = (
    "comparisonLimit", "greenBelow", "redAbove", "minCoverage", "priceGoodPct", "priceBadPct",
    "weightMin", "weightMax", "weights", "profiles", "worldMonitorTier",
)


def _view(value: dict | None, version: int) -> dict[str, Any]:
    tunables = tunables_of(value)
    log = list(value.get("log") or []) if value else []
    return {**tunables, "log": log, "version": version}


@router.get("")
def get_settings(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    value, version = docstore.read(session, KEY)
    value, migrated = migrate_settings_doc(value)
    if migrated and value is not None:
        version = docstore.write(session, KEY, value, "migration")
        session.commit()
    return _view(value, version)


@router.put("")
def put_settings(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(require_capability("config.edit"))) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(422, "Enter a whole number.")
    proposed = normalize({key: body.get(key) for key in FIELDS})
    current, version = docstore.read(session, KEY)
    # A slow save from an earlier click must not overwrite a newer one that already landed.
    # clientSeq is per tab and starts at 1 in each new session, so only ignore an older click from the same person.
    seq = body.get("clientSeq")
    stored_seq = current.get("clientSeq") if current else None
    stored_actor = current.get("clientSeqActor") if current else None
    if isinstance(seq, int) and isinstance(stored_seq, int) and seq <= stored_seq and stored_actor == actor.id:
        return _view(current, version)
    old = tunables_of(current)
    err = validate_change(old, proposed)
    if err:
        raise HTTPException(422, err)
    entries = change_entries(old, proposed)
    log = list(current.get("log") or []) if current else []
    if entries:
        at = clock.now().isoformat()
        log = [{**entry, "at": at, "by": actor.name} for entry in entries] + log
        log = log[:200]
    saved = {**proposed, "log": log}
    if current and "capRule" in current:
        saved["capRule"] = current["capRule"]
    saved, _cap_migrated = migrate_settings_doc(saved)
    if isinstance(seq, int):
        saved["clientSeq"] = max(seq, stored_seq if isinstance(stored_seq, int) and stored_actor == actor.id else seq)
        saved["clientSeqActor"] = actor.id
    elif isinstance(stored_seq, int):
        saved["clientSeq"] = stored_seq
        if stored_actor:
            saved["clientSeqActor"] = stored_actor
    if entries or version == 0 or saved.get("clientSeq") != (current or {}).get("clientSeq"):
        if entries:
            for entry in reversed(entries):
                chain.append(session, at=at, by=actor.name, area="Settings", action=entry["setting"], detail=f"{entry['from']} → {entry['to']}")
        version = docstore.write(session, KEY, saved, actor.name)
        session.commit()
    return _view(saved, version)
