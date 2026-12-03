"""Keycloak admin wiring for access writes."""

from __future__ import annotations

pytest_plugins = ["tests.test_auth"]

import logging

import pytest
from sqlalchemy.orm import Session

from app import access_store, config
from app.access_store import SEED_PEOPLE
from app.keycloak_admin import (
    KC_UNAVAILABLE,
    FakeKeycloakAdmin,
    KeycloakAdminError,
    effective_keycloak_admin_mode,
    set_keycloak_admin,
)


from tests.identities import who

ADMIN = who("admin", "platform.admin", "Platform Admin")
ANALYST = who("analyst", "risk.analyst.a", "Risk Analyst A")


def _seed_fake() -> FakeKeycloakAdmin:
    fake = FakeKeycloakAdmin()
    for row in SEED_PEOPLE:
        fake.users[row["username"]] = {
            "id": f"kc-{row['username']}",
            "name": row["name"],
            "role": row["role"],
            "scope": row["scope"],
            "enabled": True,
        }
    return fake


@pytest.fixture
def kc_mode(monkeypatch):
    monkeypatch.setenv("KEYCLOAK_ADMIN_MODE", "http")
    config.get_settings.cache_clear()
    fake = _seed_fake()
    set_keycloak_admin(fake)
    yield fake
    set_keycloak_admin(None)
    config.get_settings.cache_clear()


def _calls(fake: FakeKeycloakAdmin, op: str) -> list[tuple]:
    return [c for c in fake.calls if c[0] == op]


def test_refusal_makes_no_keycloak_call(client, kc_mode):
    refused = client.put("/api/access/users/nobody", json={"role": "analyst", "scope": None}, headers=ADMIN)
    assert refused.status_code == 422
    assert kc_mode.calls == []


def test_role_change_calls_set_role_once(client, kc_mode):
    saved = client.put("/api/access/users/data.steward", json={"role": "manager", "scope": None}, headers=ADMIN)
    assert saved.status_code == 200
    assert _calls(kc_mode, "set_role") == [("set_role", ("data.steward", "manager"))]


def test_disable_calls_enabled_then_revoke(client, kc_mode):
    saved = client.put("/api/access/users/executive.viewer/active", json={"active": False}, headers=ADMIN)
    assert saved.status_code == 200
    assert _calls(kc_mode, "set_enabled") == [("set_enabled", ("executive.viewer", False))]
    assert _calls(kc_mode, "revoke_sessions") == [("revoke_sessions", ("executive.viewer",))]


def test_enable_calls_set_enabled_only(client, kc_mode):
    client.put("/api/access/users/executive.viewer/active", json={"active": False}, headers=ADMIN)
    kc_mode.calls.clear()
    saved = client.put("/api/access/users/executive.viewer/active", json={"active": True}, headers=ADMIN)
    assert saved.status_code == 200
    assert _calls(kc_mode, "set_enabled") == [("set_enabled", ("executive.viewer", True))]
    assert _calls(kc_mode, "revoke_sessions") == []


def test_add_user_calls_create_user_once(client, kc_mode):
    saved = client.post(
        "/api/access/users",
        json={"username": "new.user", "name": "New User", "role": "analyst", "customerId": "pilot"},
        headers=ADMIN,
    )
    assert saved.status_code == 200
    assert len(_calls(kc_mode, "create_user")) == 1
    assert _calls(kc_mode, "create_user")[0][1][0] == "new.user"


def test_keycloak_failure_leaves_database_and_audit_untouched(client, kc_mode, seeded):
    kc_mode.fail_next = KeycloakAdminError(KC_UNAVAILABLE)
    before = client.get("/api/access", headers=ADMIN).json()
    audit_before = client.get("/api/audit/log", params={"area": "Access"}, headers=ANALYST).json()["total"]
    refused = client.put("/api/access/users/data.steward", json={"role": "manager", "scope": None}, headers=ADMIN)
    assert refused.status_code == 502 and refused.json()["detail"] == KC_UNAVAILABLE
    assert client.get("/api/access", headers=ADMIN).json() == before
    assert client.get("/api/audit/log", params={"area": "Access"}, headers=ANALYST).json()["total"] == audit_before


def test_database_failure_after_keycloak_is_compensated(client, kc_mode, monkeypatch):
    def boom(*_a, **_k):
        raise RuntimeError("db down")

    monkeypatch.setattr(access_store, "apply_set_person", boom)
    before_role = kc_mode.users["data.steward"]["role"]
    r = client.put("/api/access/users/data.steward", json={"role": "manager", "scope": None}, headers=ADMIN)
    assert r.status_code == 500 and r.json()["detail"] == "The change could not be saved."
    assert kc_mode.users["data.steward"]["role"] == before_role


def test_exactly_one_role_at_a_time(client, kc_mode):
    client.put("/api/access/users/data.steward", json={"role": "manager", "scope": None}, headers=ADMIN)
    assert kc_mode.users["data.steward"]["role"] == "manager"
    client.put("/api/access/users/data.steward", json={"role": "steward", "scope": None}, headers=ADMIN)
    assert kc_mode.users["data.steward"]["role"] == "steward"


def test_last_admin_refusal(client, kc_mode):
    proxy_admin = {**who("analyst"), "X-Actor-Role": "admin"}
    refused = client.put("/api/access/users/platform.admin", json={"role": "viewer", "scope": None}, headers=proxy_admin)
    assert refused.status_code == 422
    assert refused.json()["detail"] == "At least one active administrator must remain."
    assert _calls(kc_mode, "set_role") == []


def test_last_admin_disable_refusal(client, kc_mode, seeded):
    refused = client.put("/api/access/users/platform.admin/active", json={"active": False}, headers=ADMIN)
    assert refused.status_code == 422
    assert refused.json()["detail"] == "You cannot disable your own account."


def test_own_role_refusal_matches_username_first(client, kc_mode):
    refused = client.put(
        "/api/access/users/platform.admin",
        json={"role": "viewer", "scope": None},
        headers={"X-Actor-Id": "platform.admin", "X-Actor-Name": "Someone else", "X-Actor-Role": "admin"},
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "You cannot change your own role. Ask another administrator."


def test_temporary_password_returned_once_and_not_logged(client, kc_mode, caplog):
    caplog.set_level(logging.DEBUG)
    saved = client.post("/api/access/users/risk.analyst.a/temporary-password", headers=ADMIN)
    assert saved.status_code == 200
    password = saved.json()["password"]
    assert len(password) >= 16
    listed = client.get("/api/audit/log", params={"area": "Access"}, headers=ANALYST).json()
    row = listed["rows"][0]
    assert row["action"] == "risk.analyst.a: temporary password set"
    assert password not in row["detail"]
    assert password not in caplog.text
    text = listed["rows"][0]["detail"] + listed["rows"][0]["action"]
    for r in listed["rows"]:
        assert password not in (r["detail"] + r["action"])


def test_drift_reports_mismatch(client, kc_mode):
    kc_mode.users["data.steward"]["role"] = "viewer"
    body = client.get("/api/access/drift", headers=ADMIN).json()
    assert body["mode"] == "http"
    assert any(d["username"] == "data.steward" and d["field"] == "role" for d in body["differences"])


def test_disabled_user_token_refused_immediately(client, kc_mode, monkeypatch):
    from app import auth, config
    from tests import test_auth

    disabled = client.put("/api/access/users/executive.viewer/active", json={"active": False}, headers=ADMIN)
    assert disabled.status_code == 200

    monkeypatch.setenv("AUTH_MODE", "keycloak")
    monkeypatch.setenv("KEYCLOAK_ISSUER", test_auth.ISSUER)
    config.get_settings.cache_clear()
    auth.jwks.clear()
    monkeypatch.setattr(auth.jwks, "_fetch", lambda: {"k1": test_auth.JWK1})

    h = test_auth.bearer(roles=("viewer",), preferred_username="executive.viewer", name="Executive Viewer")
    r = client.get("/api/alerts", headers=h)
    assert r.status_code == 403 and r.json()["detail"] == "The account is disabled."
    auth.jwks.clear()
    config.get_settings.cache_clear()


@pytest.mark.keycloak
@pytest.mark.skipif(not __import__("os").environ.get("KEYCLOAK_IT"), reason="set KEYCLOAK_IT=1 to run against Keycloak")
def test_keycloak_integration_round_trip():
    import httpx
    from app.config import get_settings
    from app.keycloak_admin import HttpKeycloakAdmin, set_keycloak_admin

    username = "it.throwaway.user"
    admin = HttpKeycloakAdmin()
    set_keycloak_admin(admin)
    try:
        admin.delete_user(username)
    except Exception:
        pass
    admin.create_user(username, "IT Throwaway", "viewer", None)
    try:
        admin.set_role(username, "analyst")
        admin.set_enabled(username, False)
        admin.set_enabled(username, True)
        password = __import__("secrets").token_urlsafe(16)
        admin.set_temporary_password(username, password)
        seen = admin.read_user(username)
        assert seen["role"] == "analyst" and seen["enabled"] is True
    finally:
        admin.delete_user(username)