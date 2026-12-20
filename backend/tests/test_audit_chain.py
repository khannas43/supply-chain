"""The Audit log hash chain: one seal per event, and no way for the app role to change a row."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app import chain
from app.config import get_settings
from app.settings_rules import defaults


FIXED = "3f4550d0cb02271f137a60e99f9e01be48067e75207428f138fde851d1ebe29a"
EXAMPLE = ("2026-11-09T09:00:00+00:00", "Platform Admin", "Commodity packs", "Tungsten: version 1 published", "Initial pack for the pilot")


from tests.identities import IDS


def who(role, name=None):
    return {"X-Actor-Id": IDS[role], "X-Actor-Name": name or role.title(), "X-Actor-Role": role}


ADMIN, ANALYST, MANAGER, STEWARD, VIEWER = (who(r) for r in ("admin", "analyst", "manager", "steward", "viewer"))


def test_hash_matches_the_fixed_example():
    at, by, area, action, detail = EXAMPLE
    assert chain.seal("start", 1, at, by, area, action, detail) == FIXED


def test_a_new_chain_verifies_and_stores_the_fixed_hash(client):
    saved = client.post("/api/audit", json={"area": EXAMPLE[2], "action": EXAMPLE[3], "detail": EXAMPLE[4]}, headers=who("admin", "Platform Admin"))
    assert saved.status_code == 201
    # The frozen clock is the timestamp in the example, and this is the first row, so the seal is the fixed one.
    assert saved.json()["hash"] == FIXED and saved.json()["prev"] == "start"
    checked = client.get("/api/audit/verify", headers=ANALYST).json()
    assert checked == {"ok": True, "checked": 1, "broken_at": None, "reason": None}


def test_readers_are_the_audit_screen_roles(client):
    assert client.get("/api/audit/log", headers=VIEWER).status_code == 403
    assert client.get("/api/audit/log", headers=MANAGER).status_code == 403
    assert client.get("/api/audit/verify", headers=VIEWER).status_code == 403
    assert client.get("/api/audit.csv", headers=VIEWER).status_code == 403
    for headers in (ANALYST, STEWARD, ADMIN):
        assert client.get("/api/audit/log", headers=headers).status_code == 200


def test_a_settings_write_adds_one_event_and_a_refusal_adds_none(client):
    refused = client.put("/api/settings", json=defaults() | {"comparisonLimit": 12}, headers=VIEWER)
    assert refused.status_code == 403
    assert client.get("/api/audit/log", headers=ANALYST).json()["total"] == 0
    saved = client.put("/api/settings", json=defaults() | {"comparisonLimit": 12}, headers=ANALYST)
    assert saved.status_code == 200
    body = client.get("/api/audit/log", headers=ANALYST).json()
    assert body["total"] == 1
    row = body["rows"][0]
    assert row["area"] == "Settings" and row["action"] == "Comparison cap" and row["detail"] == "No cap → 12" and row["by"] == "Analyst"
    assert client.get("/api/audit/verify", headers=ANALYST).json()["ok"] is True


def test_filters_and_csv(client):
    client.put("/api/settings", json=defaults() | {"comparisonLimit": 12}, headers=who("analyst", "Risk Analyst A"))
    client.post("/api/audit", json={"area": "Access", "action": "data.steward: access changed", "detail": "viewer → analyst"}, headers=ADMIN)
    listed = client.get("/api/audit/log", params={"area": "Settings", "who": "Risk", "text": "Comparison"}, headers=ANALYST)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1 and listed.json()["rows"][0]["area"] == "Settings"
    paged = client.get("/api/audit/log", params={"limit": 1, "offset": 1}, headers=ANALYST)
    assert paged.json()["total"] == 2 and len(paged.json()["rows"]) == 1
    exported = client.get("/api/audit.csv", params={"area": "Access"}, headers=STEWARD)
    assert exported.status_code == 200 and exported.headers["content-type"].startswith("text/csv")
    assert exported.text.splitlines()[0] == "When,Who,Area,What changed,Detail"
    assert "data.steward: access changed" in exported.text and "Comparison limit" not in exported.text


def test_the_app_role_cannot_update_or_delete(seeded):
    with Session(seeded) as s:
        chain.append(s, at=EXAMPLE[0], by=EXAMPLE[1], area=EXAMPLE[2], action=EXAMPLE[3], detail=EXAMPLE[4])
        s.commit()
    with Session(seeded) as s:
        with pytest.raises(DBAPIError, match="append-only"):
            s.execute(text("UPDATE audit_chain SET detail = 'edited'"))
        s.rollback()
    with Session(seeded) as s:
        s.execute(text("SET ROLE audit_app"))
        with pytest.raises(DBAPIError):
            s.execute(text("UPDATE audit_chain SET detail = 'edited'"))
        s.rollback()
    with Session(seeded) as s:
        s.execute(text("SET ROLE audit_app"))
        with pytest.raises(DBAPIError):
            s.execute(text("DELETE FROM audit_chain"))
        s.rollback()
    with Session(seeded) as s:
        s.execute(text("SET ROLE audit_app"))
        with pytest.raises(DBAPIError):
            s.execute(text("TRUNCATE audit_chain"))
        s.rollback()
    with Session(seeded) as s:
        assert s.scalar(text("SELECT count(*) FROM audit_chain")) == 1
        assert s.scalar(text("SELECT detail FROM audit_chain")) == EXAMPLE[4]


def test_removing_a_middle_row_as_superuser_is_detected(seeded):
    with Session(seeded) as s:
        ids = []
        for n in range(3):
            row = chain.append(s, at=f"2026-11-09T09:0{n}:00+00:00", by="Platform Admin", area="Access", action=f"event {n}", detail=str(n))
            ids.append(row.id)
        s.commit()
    with Session(seeded) as s:
        chain.allow_change(s)
        s.execute(text("DELETE FROM audit_chain WHERE id = :id"), {"id": ids[1]})
        s.commit()
    with Session(seeded) as s:
        result = chain.verify(s)
    assert result["ok"] is False
    assert result["reason"] == "an earlier event was removed or replaced"
    assert result["broken_at"] == str(ids[2])
    assert result["checked"] == 1


def test_two_concurrent_appends_keep_one_chain(seeded):
    def add(n: int) -> None:
        with Session(seeded) as s:
            chain.append(s, at=f"2026-11-09T09:00:0{n}+00:00", by="Platform Admin", area="Settings", action=f"n{n}", detail="")
            s.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(add, (1, 2)))
    with Session(seeded) as s:
        result = chain.verify(s)
        count = s.scalar(text("SELECT count(*) FROM audit_chain"))
    assert count == 2 and result["ok"] is True and result["checked"] == 2


def test_tamper_is_hidden_unless_enabled_and_then_undo_repairs_the_chain(client, monkeypatch):
    assert client.post("/api/test/audit-tamper").status_code == 404
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    get_settings.cache_clear()
    assert client.post("/api/test/reset").status_code == 200
    assert client.get("/api/audit/verify", headers=ADMIN).json()["ok"] is True
    assert client.post("/api/test/audit-tamper").status_code == 200
    broken = client.get("/api/audit/verify", headers=ADMIN).json()
    assert broken["ok"] is False and broken["reason"] == "its content differs from when it was recorded"
    assert client.post("/api/test/audit-undo").status_code == 200
    assert client.get("/api/audit/verify", headers=ADMIN).json()["ok"] is True


# The role that holds the capability, and one that does not. Taken from CAPABILITY in app.auth.
CLIENT_AREAS = [
    ("Commodity packs", "admin", "analyst"),
    ("Taxonomy", "analyst", "steward"),
    ("Access", "admin", "manager"),
    ("Credibl feeds", "admin", "steward"),
    ("Saved comparisons", "manager", "viewer"),
    ("Watchlist", "steward", "viewer"),
    ("Performance check", "analyst", "viewer"),
    ("Risk event", "analyst", "viewer"),
]


@pytest.mark.parametrize("area,allowed,refused", CLIENT_AREAS)
def test_a_browser_store_can_record_only_with_its_capability(client, area, allowed, refused):
    body = {"area": area, "action": "recorded", "detail": "a change"}
    denied = client.post("/api/audit", json=body, headers=who(refused))
    assert denied.status_code == 403
    assert client.get("/api/audit/log", headers=ANALYST).json()["total"] == 0
    saved = client.post("/api/audit", json=body, headers=who(allowed))
    assert saved.status_code == 201
    listed = client.get("/api/audit/log", headers=ANALYST).json()
    assert listed["total"] == 1 and listed["rows"][0]["area"] == area and listed["rows"][0]["action"] == "recorded"


def test_an_unknown_audit_area_is_refused_and_not_recorded(client):
    refused = client.post("/api/audit", json={"area": "Settings", "action": "changed", "detail": "10 → 12"}, headers=ADMIN)
    assert refused.status_code == 422
    assert client.get("/api/audit/log", headers=ANALYST).json()["total"] == 0


def test_performance_check_area_needs_config_edit_and_settings_stays_off_the_client_route(client):
    body = {"area": "Performance check", "action": "Performance check run", "detail": "Slowest comparison 0.5 ms against a 3000 ms target"}
    assert client.post("/api/audit", json=body, headers=VIEWER).status_code == 403
    assert client.post("/api/audit", json=body, headers=MANAGER).status_code == 403
    saved = client.post("/api/audit", json=body, headers=ANALYST)
    assert saved.status_code == 201 and saved.json()["area"] == "Performance check"
    listed = client.get("/api/audit/log", params={"area": "Performance check"}, headers=ANALYST).json()
    assert listed["total"] == 1 and listed["rows"][0]["action"] == "Performance check run"
    assert client.post("/api/audit", json={"area": "Settings", "action": "Performance check run", "detail": "x"}, headers=ADMIN).status_code == 422


def test_a_repeated_client_id_is_the_same_event(client):
    body = {"area": "Access", "action": "once", "detail": "x", "clientId": "nav-retry-1"}
    assert client.post("/api/audit", json=body, headers=ADMIN).status_code == 201
    assert client.post("/api/audit", json=body, headers=ADMIN).status_code == 201
    listed = client.get("/api/audit/log", headers=ANALYST).json()
    assert listed["total"] == 1 and listed["rows"][0]["action"] == "once"
    assert client.get("/api/audit/verify", headers=ANALYST).json()["ok"] is True


def test_an_overlong_audit_event_is_refused_and_not_recorded(client):
    long_action = client.post("/api/audit", json={"area": "Access", "action": "a" * 201, "detail": "ok"}, headers=ADMIN)
    long_detail = client.post("/api/audit", json={"area": "Access", "action": "ok", "detail": "d" * 2001}, headers=ADMIN)
    assert long_action.status_code == 422 and long_detail.status_code == 422
    assert client.get("/api/audit/log", headers=ANALYST).json()["total"] == 0


def test_reset_clears_the_chain_through_the_test_path(client, monkeypatch):
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    get_settings.cache_clear()
    assert client.post("/api/audit", json={"area": "Access", "action": "extra", "detail": "x"}, headers=ADMIN).status_code == 201
    assert client.post("/api/test/reset").status_code == 200
    body = client.get("/api/audit/log", headers=ANALYST).json()
    assert body["total"] == 3
    assert client.get("/api/audit/verify", headers=ANALYST).json() == {"ok": True, "checked": 3, "broken_at": None, "reason": None}
