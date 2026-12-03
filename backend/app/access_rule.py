"""One access rule for every way in: screen, export, alert and API.

Matches checkAccess() and enforce() in frontend/src/prototype/access.ts, except a person not in
app_user is refused (the prototype allowed that). The database row wins over any scope header.

Known limit: the existing stores (settings, quotes, decision, readiness, master, review) are not
customer-scoped tables, so this slice gates by entitlement and role only. Customer-scoped rows
arrive with saved comparisons in slice 5.
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import chain, clock
from .auth import COMMODITIES, ROLE_LABEL, SCREEN_VIEW, Actor, current_actor
from .deps import get_session
from .models import AppUser, Customer, CustomerCommodity

# Routes that must not carry require_access. One-line reason each. The coverage test fails for any
# other route that is missing the dependency.
EXEMPT: dict[str, str] = {
    "/api/health": "process liveness; no identity",
    "/api/health/keycloak": "realm reachability; no identity",
    "/api/auth/config": "tells the browser how to sign in; no identity",
    "/api/docs": "OpenAPI Swagger UI",
    "/api/openapi.json": "OpenAPI schema",
    "/api/docs/oauth2-redirect": "OpenAPI OAuth redirect",
    "/docs/oauth2-redirect": "OpenAPI OAuth redirect",
    "/redoc": "OpenAPI ReDoc UI",
}

EXEMPT_PREFIXES: dict[str, str] = {
    "/api/test": "test-only; off unless TEST_ENDPOINTS=1",
}


def is_exempt(path: str) -> bool:
    if path in EXEMPT:
        return True
    return any(path == prefix or path.startswith(prefix + "/") for prefix in EXEMPT_PREFIXES)


# Same as CHANNELS in access.ts: channel id -> (label, screen).
CHANNELS: dict[str, tuple[str, str]] = {
    "screen": ("Open a screen", "MS11"),
    "export": ("Export a decision pack", "MS06"),
    "alert": ("Receive a watchlist notification", "MS19"),
    "api": ("Read the data through the API", "MS11"),
}


@dataclass(frozen=True)
class Access:
    allowed: bool
    reason: str


def find_person(session: Session, actor: Actor) -> AppUser | None:
    """Username first (preferred_username or the dev identity id), then display name. Same as access.ts find()."""
    username = actor.username or actor.id
    if username:
        found = session.get(AppUser, username)
        if found is not None:
            return found
    return session.scalar(select(AppUser).where(AppUser.name == actor.name))


def check_access(session: Session, username: str, commodity: str, channel: str) -> Access:
    """Word-for-word reasons from checkAccess() in access.ts. The caller's token/header scope is ignored."""
    person = session.get(AppUser, username)
    label, screen = CHANNELS[channel]
    if person is None:
        return Access(False, "Unknown user.")
    if person.active is False:
        return Access(False, "The account is disabled.")
    customer = session.get(Customer, person.customer_id)
    entitled = list(session.scalars(
        select(CustomerCommodity.commodity).where(CustomerCommodity.customer_id == person.customer_id)
    )) if customer is not None else []
    if customer is None or commodity not in entitled:
        name = customer.name if customer is not None else "The customer"
        return Access(False, f"{name} is not entitled to {commodity}.")
    if person.scope and commodity not in list(person.scope):
        return Access(False, f"{person.name} is scoped to {', '.join(person.scope)} only.")
    if person.role not in SCREEN_VIEW[screen]:
        return Access(False, f"{ROLE_LABEL[person.role]} cannot {label.lower()}.")
    return Access(True, f"{ROLE_LABEL[person.role]} at {customer.name}, entitled to {commodity}.")


def _commit_refusal(session: Session, *, by: str, username: str, commodity: str, channel: str, reason: str) -> None:
    """The refusal event must land even though the request then fails. Own transaction, same database."""
    label, _screen = CHANNELS[channel]
    bind = session.get_bind()
    with Session(bind) as audit:
        chain.append(
            audit,
            at=clock.now().isoformat(),
            by=by,
            area="Access",
            action=f"Refused: {label.lower()}",
            detail=f"{username}, {commodity}: {reason}",
        )
        audit.commit()


def enforce_access(session: Session, actor: Actor, commodity: str, channel: str) -> AppUser:
    person = find_person(session, actor)
    if person is None:
        reason = "Unknown user."
        _commit_refusal(
            session, by=actor.name, username=actor.username or actor.id,
            commodity=commodity, channel=channel, reason=reason,
        )
        raise HTTPException(403, reason)
    result = check_access(session, person.username, commodity, channel)
    if not result.allowed:
        _commit_refusal(
            session, by=person.name, username=person.username,
            commodity=commodity, channel=channel, reason=result.reason,
        )
        raise HTTPException(403, result.reason)
    return person


def _commodity_of(request: Request) -> str:
    return request.query_params.get("commodity") or "tungsten"


def require_access(channel: str):
    """FastAPI dependency. 401 if nobody is signed in (no audit). 403 + one Access event if refused."""

    def dependency(
        request: Request,
        session: Session = Depends(get_session),
        actor: Actor = Depends(current_actor),
    ) -> AppUser:
        raw = _commodity_of(request)
        commodity = raw if raw in COMMODITIES else "tungsten"
        return enforce_access(session, actor, commodity, channel)

    dependency.__access_channel__ = channel  # type: ignore[attr-defined]
    return dependency


def require_access_query(
    request: Request,
    channel: str = Query("api"),
    session: Session = Depends(get_session),
    actor: Actor = Depends(current_actor),
) -> AppUser:
    """Same rule, with the channel taken from the query string. Used by the test probe."""
    if channel not in CHANNELS:
        raise HTTPException(422, "Unknown channel.")
    return enforce_access(session, actor, _commodity_of(request), channel)


require_access_query.__access_channel__ = "query"  # type: ignore[attr-defined]
