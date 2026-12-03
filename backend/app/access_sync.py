"""Order Keycloak and database writes for the access API."""

from __future__ import annotations

from typing import Any, Callable

from fastapi import HTTPException
from sqlalchemy.orm import Session

from . import access_store
from .auth import Actor
from .keycloak_admin import KC_UNAVAILABLE, KeycloakAdminError, effective_keycloak_admin_mode, get_keycloak_admin


def _kc_active() -> bool:
    return effective_keycloak_admin_mode() != "off"


def _kc_fail(exc: Exception) -> None:
    raise HTTPException(502, KC_UNAVAILABLE) from exc


def _with_kc(
    session: Session,
    username: str | None,
    mutate_kc: Callable[[], None],
    mutate_db: Callable[[], str | None],
) -> dict[str, Any]:
    admin = get_keycloak_admin()
    snap = admin.snapshot(username) if _kc_active() and username else None
    if _kc_active():
        try:
            mutate_kc()
        except KeycloakAdminError as exc:
            _kc_fail(exc)
    try:
        err = mutate_db()
        if err:
            if _kc_active() and username and snap is not None:
                admin.restore(username, snap)
            raise HTTPException(422, err)
        session.commit()
    except HTTPException:
        session.rollback()
        raise
    except Exception as exc:
        session.rollback()
        if _kc_active() and username and snap is not None:
            try:
                admin.restore(username, snap)
            except KeycloakAdminError:
                pass
        raise HTTPException(500, "The change could not be saved.") from exc
    return access_store.state(session)


def write_entitlement(session: Session, customer_id: str, commodities: list[str], actor: Actor) -> dict[str, Any]:
    err = access_store.validate_set_entitlement(session, customer_id, commodities, actor)
    if err:
        raise HTTPException(422, err)
    if access_store.entitlement_no_op(session, customer_id, commodities):
        session.commit()
        return access_store.state(session)

    def noop() -> None:
        return None

    return _with_kc(
        session, None, noop,
        lambda: access_store.apply_set_entitlement(session, customer_id, commodities, actor),
    )


def write_customer(session: Session, name: str, commodities: list[str], actor: Actor) -> dict[str, Any]:
    err = access_store.validate_add_customer(session, name, commodities, actor)
    if err:
        raise HTTPException(422, err)

    def noop() -> None:
        return None

    return _with_kc(session, None, noop, lambda: access_store.apply_add_customer(session, name, commodities, actor))


def write_user(session: Session, username: str, name: str, role: str, customer_id: str, actor: Actor) -> dict[str, Any]:
    u = username.strip().lower()
    err = access_store.validate_add_user(session, u, name, role, customer_id, actor)
    if err:
        raise HTTPException(422, err)
    admin = get_keycloak_admin()
    if _kc_active():
        try:
            admin.create_user(u, name.strip(), role, None)
        except KeycloakAdminError as exc:
            _kc_fail(exc)
        try:
            err = access_store.apply_add_user(session, u, name.strip(), role, customer_id, actor)
            if err:
                admin.delete_user(u)
                raise HTTPException(422, err)
            session.commit()
        except HTTPException:
            session.rollback()
            try:
                admin.delete_user(u)
            except KeycloakAdminError:
                pass
            raise
        except Exception:
            session.rollback()
            try:
                admin.delete_user(u)
            except KeycloakAdminError:
                pass
            raise
        return access_store.state(session)
    err = access_store.apply_add_user(session, u, name.strip(), role, customer_id, actor)
    if err:
        raise HTTPException(422, err)
    session.commit()
    return access_store.state(session)


def write_person(session: Session, username: str, role: str, scope: list[str] | None, actor: Actor) -> dict[str, Any]:
    err = access_store.validate_set_person(session, username, role, scope, actor)
    if err:
        raise HTTPException(422, err)
    if access_store.person_no_op(session, username, role, scope):
        session.commit()
        return access_store.state(session)
    p = access_store._person(session, username)
    assert p is not None
    role_changes = p.role != role
    scope_changes = not access_store._same_scope(p.scope, scope)

    def mutate_kc() -> None:
        kc = get_keycloak_admin()
        if role_changes:
            kc.set_role(username, role)
        if scope_changes:
            kc.set_scope(username, scope)

    return _with_kc(session, username, mutate_kc, lambda: access_store.apply_set_person(session, username, role, scope, actor))


def write_move_user(session: Session, username: str, customer_id: str, actor: Actor) -> dict[str, Any]:
    err = access_store.validate_move_user(session, username, customer_id, actor)
    if err:
        raise HTTPException(422, err)
    if access_store.move_no_op(session, username, customer_id):
        session.commit()
        return access_store.state(session)

    def noop() -> None:
        return None

    return _with_kc(session, None, noop, lambda: access_store.apply_move_user(session, username, customer_id, actor))


def write_active(session: Session, username: str, active: bool, actor: Actor) -> dict[str, Any]:
    err = access_store.validate_set_active(session, username, active, actor)
    if err:
        raise HTTPException(422, err)
    if access_store.active_no_op(session, username, active):
        session.commit()
        return access_store.state(session)

    def mutate_kc() -> None:
        kc = get_keycloak_admin()
        kc.set_enabled(username, active)
        if not active:
            kc.revoke_sessions(username)

    return _with_kc(session, username, mutate_kc, lambda: access_store.apply_set_active(session, username, active, actor))


def write_temporary_password(session: Session, username: str, password: str, actor: Actor) -> dict[str, str]:
    err = access_store.validate_temp_password(session, username)
    if err:
        raise HTTPException(422, err)
    if _kc_active():
        try:
            get_keycloak_admin().set_temporary_password(username, password)
        except KeycloakAdminError as exc:
            _kc_fail(exc)
    access_store.record_temp_password_audit(session, username, actor)
    session.commit()
    return {"password": password}