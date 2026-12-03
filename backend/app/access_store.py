"""Customers, users and entitlements. Rules and wording match frontend/src/prototype/access.ts."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import chain, clock
from .auth import ROLE_LABEL, Actor
from .models import ACCESS_ROLES, AppUser, Customer, CustomerCommodity

# Same list as ALL_COMMODITIES in access.ts.
ALL_COMMODITIES = ("tungsten", "wheat")

USER_ID = re.compile(r"^[a-z][a-z0-9._-]{2,30}$")

# seed() in access.ts: DEMO_USERS (no scope → null) plus the two extra analysts.
SEED_CUSTOMERS = ({"id": "pilot", "name": "Pilot client", "commodities": ["tungsten"]},)
SEED_PEOPLE = (
    {"username": "platform.admin", "name": "Platform Admin", "role": "admin", "scope": None},
    {"username": "risk.analyst.a", "name": "Risk Analyst A", "role": "analyst", "scope": None},
    {"username": "data.steward", "name": "Data Steward", "role": "steward", "scope": None},
    {"username": "procurement.manager", "name": "Procurement Manager", "role": "manager", "scope": None},
    {"username": "executive.viewer", "name": "Executive Viewer", "role": "viewer", "scope": None},
    {"username": "risk.analyst.b", "name": "Risk Analyst B", "role": "analyst", "scope": None},
    {"username": "tungsten.analyst", "name": "Tungsten Analyst", "role": "analyst", "scope": ["tungsten"]},
)


def is_live(commodity: str) -> bool:
    """Match access.ts isLive as far as this slice can.

    isLive is ``c === 'tungsten' || publishedPacks().some(...)``. Packs are not on the server yet,
    so a published-pack lookup is not available. Tungsten is always live. Wheat is in
    ALL_COMMODITIES and must be grantable so a second customer can exist for the move-scope
    rule; it is treated as live. Any other name is not.
    """
    return commodity in ALL_COMMODITIES


def is_self(actor: Actor, person: AppUser) -> bool:
    """Own-role and own-disable: match preferred_username first, then display name — never Keycloak sub."""
    if actor.username and actor.username == person.username:
        return True
    return actor.name == person.name


def _active_admin_count(session: Session, *, excluding: str | None = None) -> int:
    rows = session.scalars(select(AppUser).where(AppUser.role == "admin", AppUser.active.is_(True)))
    people = [p for p in rows if p.username != excluding]
    return len(people)


def _would_remove_last_admin(session: Session, person: AppUser, *, new_role: str | None = None, disable: bool = False) -> bool:
    if person.role != "admin" or person.active is False:
        return False
    if disable or (new_role is not None and new_role != "admin"):
        return _active_admin_count(session, excluding=person.username) == 0
    return False


def _scope_text(scope: list[str] | None) -> str:
    return ", ".join(scope) + " only" if scope else "all entitled commodities"


def _same_scope(left: list[str] | None, right: list[str] | None) -> bool:
    return json.dumps(list(left) if left is not None else None) == json.dumps(list(right) if right is not None else None)


def _commodities_of(session: Session, customer_id: str) -> list[str]:
    return list(session.scalars(
        select(CustomerCommodity.commodity).where(CustomerCommodity.customer_id == customer_id).order_by(CustomerCommodity.commodity)
    ))


def _customer(session: Session, customer_id: str) -> Customer | None:
    return session.get(Customer, customer_id)


def _person(session: Session, username: str) -> AppUser | None:
    return session.get(AppUser, username)


def _set_commodities(session: Session, customer_id: str, commodities: list[str]) -> None:
    session.execute(delete(CustomerCommodity).where(CustomerCommodity.customer_id == customer_id))
    for name in commodities:
        session.add(CustomerCommodity(customer_id=customer_id, commodity=name))
    session.flush()


def _touch(person: AppUser) -> None:
    person.changed_at = clock.now()


def _record(session: Session, actor: Actor, action: str, detail: str) -> None:
    chain.append(session, at=clock.now().isoformat(), by=actor.name, area="Access", action=action, detail=detail)


def _person_out(person: AppUser) -> dict[str, Any]:
    return {
        "username": person.username,
        "name": person.name,
        "role": person.role,
        "scope": list(person.scope) if person.scope is not None else None,
        "customerId": person.customer_id,
        "changed": person.changed_at.isoformat() if person.changed_at is not None else None,
        "active": person.active,
        "invited": person.invited,
    }


def state(session: Session) -> dict[str, Any]:
    customers = list(session.scalars(select(Customer).order_by(Customer.id)))
    rows = list(session.scalars(select(CustomerCommodity).order_by(CustomerCommodity.customer_id, CustomerCommodity.commodity)))
    entitled: dict[str, list[str]] = {}
    for row in rows:
        entitled.setdefault(row.customer_id, []).append(row.commodity)
    people = list(session.scalars(select(AppUser).order_by(AppUser.username)))
    return {
        "customers": [{"id": c.id, "name": c.name, "commodities": entitled.get(c.id, [])} for c in customers],
        "people": [_person_out(p) for p in people],
    }


def restore(session: Session) -> None:
    """Empty the three tables and put the access.ts seed back. Used by the test reset and the migration."""
    session.execute(delete(AppUser))
    session.execute(delete(CustomerCommodity))
    session.execute(delete(Customer))
    session.flush()
    for row in SEED_CUSTOMERS:
        session.add(Customer(id=row["id"], name=row["name"]))
        for commodity in row["commodities"]:
            session.add(CustomerCommodity(customer_id=row["id"], commodity=commodity))
    for row in SEED_PEOPLE:
        session.add(AppUser(
            username=row["username"], name=row["name"], role=row["role"], customer_id="pilot",
            scope=row["scope"], active=True, invited=False, changed_at=None,
        ))
    session.flush()


def live_problem(commodities: list[str]) -> str | None:
    """Refuse names that isLive would not allow. access.ts has no return string for this; the screen
    disables the checkbox. The wording follows scopeProblem's singular/plural shape.
    """
    dead = [c for c in commodities if not is_live(c)]
    if not dead:
        return None
    return f"{', '.join(dead)} {'are' if len(dead) > 1 else 'is'} not a live commodity."


def scope_problem(session: Session, customer_id: str, scope: list[str] | None) -> str | None:
    c = _customer(session, customer_id)
    if not c:
        return "Unknown customer."
    if scope is not None and len(scope) == 0:
        return "Choose at least one commodity, or leave the scope open to every entitled commodity."
    held = _commodities_of(session, customer_id)
    over = [x for x in (scope or []) if x not in held]
    return f"{', '.join(over)} {'are' if len(over) > 1 else 'is'} not in {c.name}'s entitlement." if over else None


def validate_set_entitlement(session: Session, customer_id: str, commodities: list[str], actor: Actor) -> str | None:
    c = _customer(session, customer_id)
    if not c:
        return "Unknown customer."
    if not commodities:
        return "A customer needs at least one commodity."
    live = live_problem(commodities)
    if live:
        return live
    held = set(commodities)
    stuck = [
        p for p in session.scalars(select(AppUser).where(AppUser.customer_id == customer_id)).all()
        if p.scope and any(s not in held for s in p.scope)
    ]
    if stuck:
        names = ", ".join(p.username for p in stuck)
        return f"{names} {'are' if len(stuck) > 1 else 'is'} scoped to a commodity you are removing. Change their scope first."
    return None


def entitlement_no_op(session: Session, customer_id: str, commodities: list[str]) -> bool:
    return _commodities_of(session, customer_id) == commodities


def apply_set_entitlement(session: Session, customer_id: str, commodities: list[str], actor: Actor) -> str | None:
    c = _customer(session, customer_id)
    assert c is not None
    previous = _commodities_of(session, customer_id)
    _set_commodities(session, customer_id, commodities)
    _record(session, actor, f"{c.name}: entitlement changed", f"{', '.join(previous)} → {', '.join(commodities)}")
    return None


def set_entitlement(session: Session, customer_id: str, commodities: list[str], actor: Actor) -> str | None:
    err = validate_set_entitlement(session, customer_id, commodities, actor)
    if err:
        return err
    if entitlement_no_op(session, customer_id, commodities):
        return None
    return apply_set_entitlement(session, customer_id, commodities, actor)


def validate_set_person(session: Session, username: str, role: str, scope: list[str] | None, actor: Actor) -> str | None:
    p = _person(session, username)
    if not p:
        return "Unknown user."
    if role not in ACCESS_ROLES:
        return "Unknown user."
    if is_self(actor, p) and p.role != role:
        return "You cannot change your own role. Ask another administrator."
    if _would_remove_last_admin(session, p, new_role=role):
        return "At least one active administrator must remain."
    problem = scope_problem(session, p.customer_id, scope)
    if problem:
        return problem
    return None


def person_no_op(session: Session, username: str, role: str, scope: list[str] | None) -> bool:
    p = _person(session, username)
    return p is not None and p.role == role and _same_scope(p.scope, scope)


def apply_set_person(session: Session, username: str, role: str, scope: list[str] | None, actor: Actor) -> str | None:
    p = _person(session, username)
    assert p is not None
    previous_role, previous_scope = p.role, list(p.scope) if p.scope is not None else None
    p.role = role
    p.scope = list(scope) if scope is not None else None
    _touch(p)
    _record(
        session, actor, f"{username}: access changed",
        f"{ROLE_LABEL[previous_role]}, {_scope_text(previous_scope)} → {ROLE_LABEL[role]}, {_scope_text(scope)}",
    )
    return None


def set_person(session: Session, username: str, role: str, scope: list[str] | None, actor: Actor) -> str | None:
    err = validate_set_person(session, username, role, scope, actor)
    if err:
        return err
    if person_no_op(session, username, role, scope):
        return None
    return apply_set_person(session, username, role, scope, actor)


def validate_add_customer(session: Session, name: str, commodities: list[str], actor: Actor) -> str | None:
    n = name.strip()
    if not n:
        return "Give the customer a name."
    taken = session.scalar(select(Customer.id).where(func.lower(Customer.name) == n.lower()))
    if taken:
        return f"A customer called “{n}” already exists."
    if not commodities:
        return "A customer needs at least one commodity."
    live = live_problem(commodities)
    if live:
        return live
    slug = re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-")
    if slug and _customer(session, slug):
        return f"A customer called “{n}” already exists."
    return None


def apply_add_customer(session: Session, name: str, commodities: list[str], actor: Actor) -> str | None:
    n = name.strip()
    count = session.scalar(select(func.count()).select_from(Customer)) or 0
    slug = re.sub(r"[^a-z0-9]+", "-", n.lower())
    if slug.startswith("-"):
        slug = slug[1:]
    if slug.endswith("-"):
        slug = slug[:-1]
    customer_id = slug or f"customer-{count + 1}"
    session.add(Customer(id=customer_id, name=n))
    session.flush()
    _set_commodities(session, customer_id, commodities)
    _record(session, actor, f"{n}: customer added", f"Entitled to {', '.join(commodities)}")
    return None


def add_customer(session: Session, name: str, commodities: list[str], actor: Actor) -> str | None:
    err = validate_add_customer(session, name, commodities, actor)
    if err:
        return err
    return apply_add_customer(session, name, commodities, actor)


def validate_move_user(session: Session, username: str, customer_id: str, actor: Actor) -> str | None:
    p = _person(session, username)
    to = _customer(session, customer_id)
    if not p or not to:
        return "Unknown user or customer."
    problem = scope_problem(session, customer_id, list(p.scope) if p.scope is not None else None)
    if problem:
        return f"{problem} Change {username}'s scope first."
    return None


def move_no_op(session: Session, username: str, customer_id: str) -> bool:
    p = _person(session, username)
    return p is not None and p.customer_id == customer_id


def apply_move_user(session: Session, username: str, customer_id: str, actor: Actor) -> str | None:
    p = _person(session, username)
    to = _customer(session, customer_id)
    assert p is not None and to is not None
    from_c = _customer(session, p.customer_id)
    p.customer_id = customer_id
    _touch(p)
    _record(
        session, actor, f"{username}: moved to another customer",
        f"{from_c.name if from_c else p.customer_id} → {to.name}",
    )
    return None


def move_user(session: Session, username: str, customer_id: str, actor: Actor) -> str | None:
    err = validate_move_user(session, username, customer_id, actor)
    if err:
        return err
    if move_no_op(session, username, customer_id):
        return None
    return apply_move_user(session, username, customer_id, actor)


def validate_set_active(session: Session, username: str, active: bool, actor: Actor) -> str | None:
    p = _person(session, username)
    if not p:
        return "Unknown user."
    if is_self(actor, p) and not active:
        return "You cannot disable your own account."
    if _would_remove_last_admin(session, p, disable=not active):
        return "At least one active administrator must remain."
    return None


def active_no_op(session: Session, username: str, active: bool) -> bool:
    p = _person(session, username)
    return p is not None and (p.active is not False) == active


def apply_set_active(session: Session, username: str, active: bool, actor: Actor) -> str | None:
    p = _person(session, username)
    assert p is not None
    p.active = active
    _touch(p)
    _record(
        session, actor, f"{username}: account {'enabled' if active else 'disabled'}",
        "Can sign in again" if active else "Sign-in is refused until enabled again",
    )
    return None


def set_active(session: Session, username: str, active: bool, actor: Actor) -> str | None:
    err = validate_set_active(session, username, active, actor)
    if err:
        return err
    if active_no_op(session, username, active):
        return None
    return apply_set_active(session, username, active, actor)


def validate_add_user(session: Session, username: str, name: str, role: str, customer_id: str, actor: Actor) -> str | None:
    u = username.strip().lower()
    n = name.strip()
    if not USER_ID.fullmatch(u):
        return "The user id needs 3 to 31 characters: letters, digits, dot, dash or underscore, starting with a letter."
    if not n:
        return "Give the user a name."
    if _person(session, u) is not None:
        return f"A user called “{u}” already exists."
    if _customer(session, customer_id) is None:
        return "Choose a customer."
    if role not in ACCESS_ROLES:
        return "Unknown user."
    return None


def apply_add_user(session: Session, username: str, name: str, role: str, customer_id: str, actor: Actor) -> str | None:
    session.add(AppUser(
        username=username, name=name, role=role, customer_id=customer_id, scope=None,
        active=True, invited=True, changed_at=clock.now(),
    ))
    session.flush()
    customer = _customer(session, customer_id)
    _record(
        session, actor, f"{username}: user added",
        f"{ROLE_LABEL[role]} at {customer.name if customer else customer_id}; invitation recorded",
    )
    return None


def add_user(session: Session, username: str, name: str, role: str, customer_id: str, actor: Actor) -> str | None:
    u = username.strip().lower()
    err = validate_add_user(session, u, name, role, customer_id, actor)
    if err:
        return err
    return apply_add_user(session, u, name.strip(), role, customer_id, actor)


def validate_temp_password(session: Session, username: str) -> str | None:
    if _person(session, username) is None:
        return "Unknown user."
    return None


def record_temp_password_audit(session: Session, username: str, actor: Actor) -> None:
    _record(session, actor, f"{username}: temporary password set", "A one-time password was set in Keycloak")
