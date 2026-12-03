"""Customers, users and entitlements. Writes need access.manage; refusals are 422 with the prototype text."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import access_store, access_sync
from ..access_rule import CHANNELS, check_access, require_access
from ..auth import Actor, current_actor, require_capability
from ..deps import get_session
from ..keycloak_admin import drift_report, generate_temporary_password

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


@router.get("/drift")
def get_drift(session: Session = Depends(get_session), _actor: Actor = Depends(MANAGE)) -> dict:
    return drift_report(session)


@router.put("/customers/{customer_id}/entitlement")
def put_entitlement(
    customer_id: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    return access_sync.write_entitlement(session, customer_id, _commodities(body if isinstance(body, dict) else {}), actor)


@router.post("/customers")
def post_customer(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    return access_sync.write_customer(session, str(payload.get("name") or ""), _commodities(payload), actor)


@router.post("/users")
def post_user(body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    return access_sync.write_user(
        session, str(payload.get("username") or ""), str(payload.get("name") or ""),
        str(payload.get("role") or ""), str(payload.get("customerId") or ""), actor,
    )


@router.put("/users/{username}")
def put_person(username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE)) -> dict:
    payload = body if isinstance(body, dict) else {}
    scope = payload.get("scope")
    if scope is not None and not isinstance(scope, list):
        raise HTTPException(422, "Choose at least one commodity, or leave the scope open to every entitled commodity.")
    return access_sync.write_person(
        session, username, str(payload.get("role") or ""),
        [str(item) for item in scope] if isinstance(scope, list) else None, actor,
    )


@router.put("/users/{username}/customer")
def put_user_customer(
    username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    payload = body if isinstance(body, dict) else {}
    return access_sync.write_move_user(session, username, str(payload.get("customerId") or ""), actor)


@router.put("/users/{username}/active")
def put_user_active(
    username: str, body: dict, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict:
    payload = body if isinstance(body, dict) else {}
    if not isinstance(payload.get("active"), bool):
        raise HTTPException(422, "Unknown user.")
    return access_sync.write_active(session, username, payload["active"], actor)


@router.post("/users/{username}/temporary-password")
def post_temporary_password(
    username: str, session: Session = Depends(get_session), actor: Actor = Depends(MANAGE),
) -> dict[str, str]:
    password = generate_temporary_password()
    return access_sync.write_temporary_password(session, username, password, actor)