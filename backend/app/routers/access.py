"""Customers, users and entitlements. Writes need access.manage; refusals are 422 with the prototype text."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import access_store
from ..access_rule import CHANNELS, check_access, require_access
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session

router = APIRouter(prefix="/api/access", tags=["access"], dependencies=[Depends(require_access("api"))])
MANAGE = require_capability("access.manage")


def _commodities(body: dict) -> list[str]:
    raw = body.get("commodities")
    if not isinstance(raw, list):
        return []
    return [str(item) for item in raw]


@router.get("")
def get_access(session: Session = Depends(get_session), _actor: Actor = Depends(current_actor)) -> dict:
    return access_store.state(session)


@router.get("/check")
def check(
    user: str,
    commodity: str = "tungsten",
    channel: str = "api",
    session: Session = Depends(get_session),
    _actor: Actor = Depends(MANAGE),
) -> dict:
    """Same function as the route dependency, without an audit event."""
    if channel not in CHANNELS:
        raise HTTPException(422, "Unknown channel.")
    result = check_access(session, user, commodity, channel)
    return {"allowed": result.allowed, "reason": result.reason}


@router.put("/customers/{customer_id}/entitlement")
def put_entitlement(
    customer_id: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    err = access_store.set_entitlement(session, customer_id, _commodities(body if isinstance(body, dict) else {}), actor)
    return _finish(session, err)


@router.post("/customers")
def post_customer(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    err = access_store.add_customer(session, str(payload.get("name") or ""), _commodities(payload), actor)
    return _finish(session, err)


@router.post("/users")
def post_user(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    err = access_store.add_user(
        session, str(payload.get("username") or ""), str(payload.get("name") or ""),
        str(payload.get("role") or ""), str(payload.get("customerId") or ""), actor,
    )
    return _finish(session, err)


@router.put("/users/{username}")
def put_person(username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    scope = payload.get("scope")
    if scope is not None and not isinstance(scope, list):
        raise HTTPException(422, "Choose at least one commodity, or leave the scope open to every entitled commodity.")
    err = access_store.set_person(
        session, username, str(payload.get("role") or ""),
        [str(item) for item in scope] if isinstance(scope, list) else None, actor,
    )
    return _finish(session, err)


@router.put("/users/{username}/customer")
def put_user_customer(
    username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    payload = body if isinstance(body, dict) else {}
    err = access_store.move_user(session, username, str(payload.get("customerId") or ""), actor)
    return _finish(session, err)


@router.put("/users/{username}/active")
def put_user_active(
    username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    payload = body if isinstance(body, dict) else {}
    if not isinstance(payload.get("active"), bool):
        raise HTTPException(422, "Unknown user.")
    err = access_store.set_active(session, username, payload["active"], actor)
    return _finish(session, err)


def _finish(session: Session, err: str | None) -> dict[str, Any]:
    if err:
        raise HTTPException(422, err)
    session.commit()
    return access_store.state(session)
