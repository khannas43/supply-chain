"""Clears the shared stores so one browser suite cannot see another's data.

Enabled only when TEST_ENDPOINTS=1. Quote files and issued packs are append-only to the application,
so this uses TRUNCATE, which does not fire the row triggers that reject DELETE. Access tables are
restored to the seed in access.ts, not left empty.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import access_store, chain
from ..access_rule import require_access_query
from ..config import get_settings
from ..deps import get_session
from ..models import AppUser

router = APIRouter(prefix="/api/test", tags=["test"])
STORES = ("settings", "quotes", "readiness", "master", "review", "access")


def _test_endpoints_on() -> None:
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")


@router.get("/access-probe")
def access_probe(
    _: None = Depends(_test_endpoints_on),
    _person: AppUser = Depends(require_access_query),
) -> dict:
    """Uses the same access dependency the data routes use. Off unless TEST_ENDPOINTS=1."""
    return {"ok": True}


@router.post("/reset")
def reset_stores(session: Session = Depends(get_session)) -> dict:
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")
    session.execute(text("TRUNCATE TABLE quote_file, issued_pack RESTART IDENTITY"))
    session.execute(text("DELETE FROM decision_state"))
    session.execute(text("DELETE FROM hit_review"))
    session.execute(text("DELETE FROM supplier_match"))
    session.execute(text("DELETE FROM supplier_screening"))
    session.execute(text("DELETE FROM app_doc WHERE key IN ('settings', 'quotes', 'readiness', 'master', 'review')"))
    # The chain rejects DELETE for the app role. This test path is the superuser exception, then the pilot seeds go back.
    chain.wipe(session)
    chain.reseed(session)
    access_store.restore(session)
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


@router.post("/c09-answer")
def c09_answer(body: dict, session: Session = Depends(get_session)) -> dict:
    """Test seam (TEST_ENDPOINTS only): keep a scripted Credibl answer to a check as if Credibl had sent it, through the same rules as a real check.

    The replay holds one saved answer and it has no candidate, so a browser suite cannot reach the match rules without this.
    body: {"queries": [...as sent...], "answer": {"data": [...], "meta": {...}}}
    """
    if not get_settings().test_endpoints:
        raise HTTPException(404, "Not found")
    from .. import clock
    from .c09 import apply_results

    sent = {q["id"]: q for q in body["queries"]}
    apply_results(session, body["answer"], sent, "Test seam", clock.now())
    session.commit()
    return {"ok": True}
