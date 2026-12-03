"""Clears the six shared stores so one browser suite cannot see another's data.

Enabled only when TEST_ENDPOINTS=1. Quote files and issued packs are append-only to the application,
so this uses TRUNCATE, which does not fire the row triggers that reject DELETE.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import chain
from ..config import get_settings
from ..deps import get_session

router = APIRouter(prefix="/api/test", tags=["test"])
STORES = ("settings", "quotes", "readiness", "master", "review")


@router.post("/reset")
def reset_stores(session: Session = Depends(get_session)) -> dict:
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")
    session.execute(text("TRUNCATE TABLE quote_file, issued_pack RESTART IDENTITY"))
    session.execute(text("DELETE FROM decision_state"))
    session.execute(text("DELETE FROM app_doc WHERE key IN ('settings', 'quotes', 'readiness', 'master', 'review')"))
    # The chain rejects DELETE for the app role. This test path is the superuser exception, then the pilot seeds go back.
    chain.wipe(session)
    chain.reseed(session)
    session.commit()
    return {"ok": True, "cleared": list(STORES)}


@router.post("/audit-tamper")
def audit_tamper(session: Session = Depends(get_session)) -> dict:
    """Edit one audit row the way someone outside the app could. Enabled only with the other test routes."""
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")
    result = chain.tamper(session)
    session.commit()
    return result


@router.post("/audit-undo")
def audit_undo(session: Session = Depends(get_session)) -> dict:
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")
    if not chain.undo_tamper(session):
        raise HTTPException(409, "There is no demonstration edit to undo")
    session.commit()
    return {"ok": True}
