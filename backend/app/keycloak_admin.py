"""Keycloak admin for user lifecycle. Off in dev unless KEYCLOAK_ADMIN_MODE=http."""

from __future__ import annotations

import logging
import secrets
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx

from .auth import ROLES
from .config import get_settings

log = logging.getLogger(__name__)

APP_ROLES = frozenset(ROLES)
KC_UNAVAILABLE = "Keycloak could not be reached; nothing was changed."
SCOPE_ATTR = "commodity_scope"


class KeycloakAdminError(Exception):
    """The admin API refused or could not be reached."""


class KeycloakAdmin(Protocol):
    def find_user(self, username: str) -> dict[str, Any] | None: ...
    def create_user(self, username: str, name: str, role: str, scope: list[str] | None) -> None: ...
    def set_role(self, username: str, role: str) -> None: ...
    def set_scope(self, username: str, scope: list[str] | None) -> None: ...
    def set_enabled(self, username: str, enabled: bool) -> None: ...
    def revoke_sessions(self, username: str) -> None: ...
    def set_temporary_password(self, username: str, password: str) -> None: ...
    def delete_user(self, username: str) -> None: ...
    def read_user(self, username: str) -> dict[str, Any] | None:
        """Role, enabled, scope for drift checks. None if the user does not exist in Keycloak."""


@dataclass
class _UserSnap:
    role: str | None
    scope: list[str] | None
    enabled: bool
    exists: bool


class OffKeycloakAdmin:
    def find_user(self, username: str) -> dict[str, Any] | None:
        return None

    def read_user(self, username: str) -> dict[str, Any] | None:
        return None

    def create_user(self, username: str, name: str, role: str, scope: list[str] | None) -> None:
        return None

    def set_role(self, username: str, role: str) -> None:
        return None

    def set_scope(self, username: str, scope: list[str] | None) -> None:
        return None

    def set_enabled(self, username: str, enabled: bool) -> None:
        return None

    def revoke_sessions(self, username: str) -> None:
        return None

    def set_temporary_password(self, username: str, password: str) -> None:
        return None

    def delete_user(self, username: str) -> None:
        return None

    def snapshot(self, username: str) -> _UserSnap:
        return _UserSnap(None, None, True, False)

    def restore(self, username: str, snap: _UserSnap) -> None:
        return None


@dataclass
class FakeKeycloakAdmin:
    users: dict[str, dict[str, Any]] = field(default_factory=dict)
    calls: list[tuple[str, tuple[Any, ...]]] = field(default_factory=list)
    fail_next: KeycloakAdminError | None = None
    deleted: set[str] = field(default_factory=set)

    def _check_fail(self) -> None:
        if self.fail_next is not None:
            err, self.fail_next = self.fail_next, None
            raise err

    def _log(self, op: str, *args: Any) -> None:
        self.calls.append((op, args))
        self._check_fail()

    def find_user(self, username: str) -> dict[str, Any] | None:
        self._log("find_user", username)
        if username in self.deleted:
            return None
        u = self.users.get(username)
        return dict(u) if u else None

    def read_user(self, username: str) -> dict[str, Any] | None:
        self._log("read_user", username)
        if username in self.deleted or username not in self.users:
            return None
        u = self.users[username]
        return {"role": u["role"], "enabled": u["enabled"], "scope": u.get("scope")}

    def create_user(self, username: str, name: str, role: str, scope: list[str] | None) -> None:
        self._log("create_user", username, name, role, scope)
        self.users[username] = {"id": f"kc-{username}", "name": name, "role": role, "scope": scope, "enabled": True}
        self.deleted.discard(username)

    def set_role(self, username: str, role: str) -> None:
        self._log("set_role", username, role)
        self.users[username]["role"] = role

    def set_scope(self, username: str, scope: list[str] | None) -> None:
        self._log("set_scope", username, scope)
        self.users[username]["scope"] = scope

    def set_enabled(self, username: str, enabled: bool) -> None:
        self._log("set_enabled", username, enabled)
        self.users[username]["enabled"] = enabled

    def revoke_sessions(self, username: str) -> None:
        self._log("revoke_sessions", username)

    def set_temporary_password(self, username: str, password: str) -> None:
        self._log("set_temporary_password", username, "***")

    def delete_user(self, username: str) -> None:
        self._log("delete_user", username)
        self.deleted.add(username)
        self.users.pop(username, None)

    def snapshot(self, username: str) -> _UserSnap:
        u = self.users.get(username)
        if u is None or username in self.deleted:
            return _UserSnap(None, None, True, False)
        return _UserSnap(u["role"], u.get("scope"), u["enabled"], True)

    def restore(self, username: str, snap: _UserSnap) -> None:
        if not snap.exists:
            self.delete_user(username)
            return
        if username not in self.users:
            self.users[username] = {"id": f"kc-{username}", "name": username, "role": "viewer", "enabled": True, "scope": None}
        self.users[username]["role"] = snap.role or "viewer"
        self.users[username]["scope"] = snap.scope
        self.users[username]["enabled"] = snap.enabled
        self.deleted.discard(username)


def _split_name(name: str) -> tuple[str, str]:
    parts = name.strip().split(None, 1)
    if len(parts) == 2:
        return parts[0], parts[1]
    return name or "User", "-"


class HttpKeycloakAdmin:
    def __init__(self) -> None:
        s = get_settings()
        self._base = s.keycloak_internal_url.rstrip("/")
        self._realm = s.keycloak_realm
        self._client_id = s.keycloak_admin_client_id
        self._client_secret = s.keycloak_admin_client_secret
        self._token: str | None = None
        self._expires = 0.0
        self._lock = threading.Lock()
        self._role_ids: dict[str, str] = {}

    def _token_url(self) -> str:
        return f"{self._base}/realms/{self._realm}/protocol/openid-connect/token"

    def _admin(self, path: str) -> str:
        return f"{self._base}/admin/realms/{self._realm}{path}"

    def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        try:
            with httpx.Client(timeout=15.0) as client:
                headers = kwargs.pop("headers", {})
                headers["Authorization"] = f"Bearer {self._bearer()}"
                return client.request(method, url, headers=headers, **kwargs)
        except httpx.HTTPError as exc:
            raise KeycloakAdminError(KC_UNAVAILABLE) from exc

    def _bearer(self) -> str:
        with self._lock:
            if self._token is None or time.monotonic() >= self._expires:
                try:
                    with httpx.Client(timeout=15.0) as client:
                        r = client.post(
                            self._token_url(),
                            data={
                                "grant_type": "client_credentials",
                                "client_id": self._client_id,
                                "client_secret": self._client_secret,
                            },
                        )
                except httpx.HTTPError as exc:
                    raise KeycloakAdminError(KC_UNAVAILABLE) from exc
                if r.status_code != 200:
                    raise KeycloakAdminError(KC_UNAVAILABLE)
                body = r.json()
                self._token = body["access_token"]
                self._expires = time.monotonic() + max(30, int(body.get("expires_in", 300)) - 30)
            return self._token

    def _uid(self, username: str) -> str:
        r = self._request("GET", self._admin("/users"), params={"username": username, "exact": "true"})
        if r.status_code != 200:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        rows = r.json()
        if not rows:
            return ""
        return rows[0]["id"]

    def find_user(self, username: str) -> dict[str, Any] | None:
        r = self._request("GET", self._admin("/users"), params={"username": username, "exact": "true"})
        if r.status_code != 200:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        return r.json()[0] if r.json() else None

    def read_user(self, username: str) -> dict[str, Any] | None:
        raw = self.find_user(username)
        if not raw:
            return None
        uid = raw["id"]
        role = self._realm_role(uid)
        attrs = raw.get("attributes") or {}
        scope_raw = attrs.get(SCOPE_ATTR)
        scope = list(scope_raw) if scope_raw else None
        return {"role": role, "enabled": bool(raw.get("enabled", True)), "scope": scope}

    def _realm_role(self, uid: str) -> str | None:
        r = self._request("GET", self._admin(f"/users/{uid}/role-mappings/realm"))
        if r.status_code != 200:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        for row in r.json():
            if row["name"] in APP_ROLES:
                return row["name"]
        return None

    def create_user(self, username: str, name: str, role: str, scope: list[str] | None) -> None:
        first, last = _split_name(name)
        body: dict[str, Any] = {
            "username": username,
            "enabled": True,
            "emailVerified": True,
            "email": f"{username}@example.invalid",
            "firstName": first,
            "lastName": last,
            "requiredActions": ["UPDATE_PASSWORD"],
        }
        if scope:
            body["attributes"] = {SCOPE_ATTR: scope}
        r = self._request("POST", self._admin("/users"), json=body)
        if r.status_code not in (200, 201):
            raise KeycloakAdminError(KC_UNAVAILABLE)
        self.set_role(username, role)
        if scope is not None:
            self.set_scope(username, scope)

    def set_role(self, username: str, role: str) -> None:
        uid = self._uid(username)
        if not uid:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        r = self._request("GET", self._admin(f"/users/{uid}/role-mappings/realm"))
        if r.status_code != 200:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        current = [x for x in r.json() if x["name"] in APP_ROLES]
        if current:
            del_r = self._request("DELETE", self._admin(f"/users/{uid}/role-mappings/realm"), json=current)
            if del_r.status_code not in (204, 200):
                raise KeycloakAdminError(KC_UNAVAILABLE)
        add_r = self._request(
            "POST", self._admin(f"/users/{uid}/role-mappings/realm"),
            json=[{"name": role, "id": self._role_id(role)}],
        )
        if add_r.status_code not in (204, 200):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def _role_id(self, role: str) -> str:
        cached = self._role_ids.get(role)
        if cached:
            return cached
        listed = self._request("GET", self._admin("/roles"))
        if listed.status_code != 200:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        for row in listed.json():
            if row.get("name") in APP_ROLES:
                self._role_ids[row["name"]] = row["id"]
        found = self._role_ids.get(role)
        if not found:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        return found

    def set_scope(self, username: str, scope: list[str] | None) -> None:
        raw = self.find_user(username)
        if not raw:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        uid = raw["id"]
        body = dict(raw)
        attrs = dict(body.get("attributes") or {})
        if scope:
            attrs[SCOPE_ATTR] = scope
        else:
            attrs.pop(SCOPE_ATTR, None)
        body["attributes"] = attrs or {}
        r = self._request("PUT", self._admin(f"/users/{uid}"), json=body)
        if r.status_code not in (204, 200):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def set_enabled(self, username: str, enabled: bool) -> None:
        raw = self.find_user(username)
        if not raw:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        uid = raw["id"]
        body = dict(raw)
        body["enabled"] = enabled
        r = self._request("PUT", self._admin(f"/users/{uid}"), json=body)
        if r.status_code not in (204, 200):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def revoke_sessions(self, username: str) -> None:
        uid = self._uid(username)
        if not uid:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        r = self._request("POST", self._admin(f"/users/{uid}/logout"))
        if r.status_code not in (204, 200):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def set_temporary_password(self, username: str, password: str) -> None:
        uid = self._uid(username)
        if not uid:
            raise KeycloakAdminError(KC_UNAVAILABLE)
        r = self._request(
            "PUT", self._admin(f"/users/{uid}/reset-password"),
            json={"type": "password", "value": password, "temporary": True},
        )
        if r.status_code not in (204, 200):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def delete_user(self, username: str) -> None:
        uid = self._uid(username)
        if not uid:
            return
        r = self._request("DELETE", self._admin(f"/users/{uid}"))
        if r.status_code not in (204, 200, 404):
            raise KeycloakAdminError(KC_UNAVAILABLE)

    def snapshot(self, username: str) -> _UserSnap:
        seen = self.read_user(username)
        if not seen:
            return _UserSnap(None, None, True, False)
        return _UserSnap(seen["role"], seen.get("scope"), seen["enabled"], True)

    def restore(self, username: str, snap: _UserSnap) -> None:
        if not snap.exists:
            self.delete_user(username)
            return
        if snap.role:
            self.set_role(username, snap.role)
        self.set_scope(username, snap.scope)
        self.set_enabled(username, snap.enabled)


_admin: KeycloakAdmin | None = None


def effective_keycloak_admin_mode() -> str:
    s = get_settings()
    if s.keycloak_admin_mode:
        return s.keycloak_admin_mode
    return "off" if s.auth_mode == "dev" else "http"


def get_keycloak_admin() -> KeycloakAdmin:
    global _admin
    if _admin is not None:
        return _admin
    mode = effective_keycloak_admin_mode()
    if mode == "off":
        _admin = OffKeycloakAdmin()
    elif mode == "http":
        _admin = HttpKeycloakAdmin()
    else:
        raise RuntimeError(f"Unknown KEYCLOAK_ADMIN_MODE {mode!r}")
    return _admin


def set_keycloak_admin(admin: KeycloakAdmin | None) -> None:
    global _admin
    _admin = admin


def drift_report(session) -> dict[str, Any]:
    from sqlalchemy import select

    from .models import AppUser

    mode = effective_keycloak_admin_mode()
    if mode == "off":
        return {"mode": "off", "differences": []}
    kc = get_keycloak_admin()
    diffs: list[dict[str, str]] = []
    for person in session.scalars(select(AppUser).order_by(AppUser.username)):
        remote = kc.read_user(person.username)
        if remote is None:
            diffs.append({"username": person.username, "field": "exists", "database": "yes", "keycloak": "no"})
            continue
        if remote["enabled"] != (person.active is not False):
            diffs.append({
                "username": person.username, "field": "enabled",
                "database": str(person.active is not False), "keycloak": str(remote["enabled"]),
            })
        if remote.get("role") != person.role:
            diffs.append({
                "username": person.username, "field": "role",
                "database": person.role, "keycloak": str(remote.get("role")),
            })
        db_scope = list(person.scope) if person.scope is not None else None
        kc_scope = remote.get("scope")
        if db_scope != kc_scope:
            diffs.append({
                "username": person.username, "field": "scope",
                "database": ",".join(db_scope) if db_scope else "all",
                "keycloak": ",".join(kc_scope) if kc_scope else "all",
            })
    return {"mode": "http", "differences": diffs}


def log_drift_warning(session) -> None:
    report = drift_report(session)
    n = len(report.get("differences", []))
    if n:
        log.warning("Keycloak drift: %s user row(s) differ from Keycloak", n)


def generate_temporary_password() -> str:
    return secrets.token_urlsafe(16)