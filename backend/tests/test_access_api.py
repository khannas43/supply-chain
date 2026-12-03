"""Access API: prototype rules, access.manage, and one audit event per successful change."""

import pytest

from app.config import get_settings


from tests.identities import who


ADMIN = who("admin", "platform.admin", "Platform Admin")
OTHER_ADMIN = who("admin", "other.admin", "Other Admin")
ANALYST = who("analyst", "risk.analyst.a", "Risk Analyst A")
MANAGER = who("manager", "procurement.manager", "Procurement Manager")
STEWARD = who("steward", "data.steward", "Data Steward")
VIEWER = who("viewer", "executive.viewer", "Executive Viewer")
NON_ADMIN = (VIEWER, ANALYST, MANAGER, STEWARD)

WRITES = (
    ("PUT", "/api/access/customers/pilot/entitlement", {"commodities": ["tungsten"]}),
    ("POST", "/api/access/customers", {"name": "Grain Co", "commodities": ["tungsten"]}),
    ("POST", "/api/access/users", {"username": "new.user", "name": "New User", "role": "analyst", "customerId": "pilot"}),
    ("PUT", "/api/access/users/data.steward", {"role": "manager", "scope": None}),
    ("PUT", "/api/access/users/data.steward/customer", {"customerId": "pilot"}),
    ("PUT", "/api/access/users/executive.viewer/active", {"active": False}),
)

SEED_USERNAMES = {
    "platform.admin", "risk.analyst.a", "data.steward", "procurement.manager",
    "executive.viewer", "risk.analyst.b", "tungsten.analyst",
}


def access_get(client, headers=ADMIN):
    return client.get("/api/access", headers=headers)


def people_by_id(body):
    return {p["username"]: p for p in body["people"]}


def audit_access(client):
    return client.get("/api/audit/log", params={"area": "Access"}, headers=ANALYST).json()


def assert_no_audit(client, before=0):
    listed = audit_access(client)
    assert listed["total"] == before


def assert_one_new_audit(client, *, action, detail, by="Platform Admin", before=0):
    listed = audit_access(client)
    assert listed["total"] == before + 1
    row = listed["rows"][0]
    assert row["area"] == "Access" and row["action"] == action and row["detail"] == detail and row["by"] == by


def test_get_returns_the_seed_state(client):
    body = access_get(client).json()
    assert body["customers"] == [{"id": "pilot", "name": "Pilot client", "commodities": ["tungsten"]}]
    people = people_by_id(body)
    assert set(people) == SEED_USERNAMES
    assert people["platform.admin"]["role"] == "admin" and people["platform.admin"]["scope"] is None
    assert people["tungsten.analyst"]["role"] == "analyst" and people["tungsten.analyst"]["scope"] == ["tungsten"]
    assert people["risk.analyst.b"]["name"] == "Risk Analyst B" and people["risk.analyst.b"]["scope"] is None
    for person in body["people"]:
        assert person["customerId"] == "pilot" and person["changed"] is None
        assert person["active"] is True and person["invited"] is False


def _plant_other_admin(engine):
    from sqlalchemy.orm import Session

    from app.models import AppUser

    with Session(engine) as session:
        if session.get(AppUser, "other.admin") is None:
            session.add(AppUser(
                username="other.admin", name="Other Admin", role="admin",
                customer_id="pilot", scope=None, active=True,
            ))
            session.commit()


def test_two_admins_see_the_same_state(client, seeded):
    _plant_other_admin(seeded)
    saved = client.post("/api/access/customers", json={"name": "Grain Co", "commodities": ["wheat"]}, headers=ADMIN)
    assert saved.status_code == 200, saved.text
    other = access_get(client, OTHER_ADMIN).json()
    mine = access_get(client, ADMIN).json()
    assert other == mine
    assert any(c["id"] == "grain-co" and c["commodities"] == ["wheat"] for c in other["customers"])
    assert_one_new_audit(client, action="Grain Co: customer added", detail="Entitled to wheat")


def test_set_entitlement_happy_path_and_audit(client, seeded):
    _plant_other_admin(seeded)
    saved = client.put("/api/access/customers/pilot/entitlement", json={"commodities": ["tungsten", "wheat"]}, headers=ADMIN)
    assert saved.status_code == 200, saved.text
    pilot = next(c for c in saved.json()["customers"] if c["id"] == "pilot")
    assert set(pilot["commodities"]) == {"tungsten", "wheat"}
    assert access_get(client, OTHER_ADMIN).json() == saved.json()
    assert_one_new_audit(client, action="Pilot client: entitlement changed", detail="tungsten → tungsten, wheat")


@pytest.mark.parametrize("path, body, message", [
    ("/api/access/customers/missing/entitlement", {"commodities": ["tungsten"]}, "Unknown customer."),
    ("/api/access/customers/pilot/entitlement", {"commodities": []}, "A customer needs at least one commodity."),
    ("/api/access/customers/pilot/entitlement", {"commodities": ["copper"]}, "copper is not a live commodity."),
    ("/api/access/customers/pilot/entitlement", {"commodities": ["tungsten", "copper"]}, "copper is not a live commodity."),
])
def test_set_entitlement_refusals(client, path, body, message):
    refused = client.put(path, json=body, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == message
    assert access_get(client).json()["customers"] == [{"id": "pilot", "name": "Pilot client", "commodities": ["tungsten"]}]
    assert_no_audit(client)


def test_set_entitlement_refuses_when_a_user_is_scoped_to_a_commodity_being_removed(client):
    assert client.put(
        "/api/access/customers/pilot/entitlement", json={"commodities": ["tungsten", "wheat"]}, headers=ADMIN,
    ).status_code == 200
    assert client.put(
        "/api/access/users/data.steward", json={"role": "steward", "scope": ["wheat"]}, headers=ADMIN,
    ).status_code == 200
    before = audit_access(client)["total"]
    refused = client.put("/api/access/customers/pilot/entitlement", json={"commodities": ["tungsten"]}, headers=ADMIN)
    assert refused.status_code == 422
    assert refused.json()["detail"] == "data.steward is scoped to a commodity you are removing. Change their scope first."
    assert_no_audit(client, before=before)


def test_add_customer_happy_path_and_audit(client):
    saved = client.post("/api/access/customers", json={"name": "Grain Co", "commodities": ["wheat"]}, headers=ADMIN)
    assert saved.status_code == 200, saved.text
    grain = next(c for c in saved.json()["customers"] if c["id"] == "grain-co")
    assert grain == {"id": "grain-co", "name": "Grain Co", "commodities": ["wheat"]}
    assert_one_new_audit(client, action="Grain Co: customer added", detail="Entitled to wheat")


@pytest.mark.parametrize("body, message", [
    ({"name": "  ", "commodities": ["tungsten"]}, "Give the customer a name."),
    ({"name": "Pilot client", "commodities": ["tungsten"]}, "A customer called “Pilot client” already exists."),
    ({"name": "PILOT CLIENT", "commodities": ["tungsten"]}, "A customer called “PILOT CLIENT” already exists."),
    ({"name": "Grain Co", "commodities": []}, "A customer needs at least one commodity."),
    ({"name": "Grain Co", "commodities": ["copper"]}, "copper is not a live commodity."),
])
def test_add_customer_refusals(client, body, message):
    refused = client.post("/api/access/customers", json=body, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == message
    assert len(access_get(client).json()["customers"]) == 1
    assert_no_audit(client)


def test_add_user_happy_path_and_audit(client):
    saved = client.post(
        "/api/access/users",
        json={"username": "New.User", "name": "  New User  ", "role": "analyst", "customerId": "pilot"},
        headers=ADMIN,
    )
    assert saved.status_code == 200, saved.text
    person = people_by_id(saved.json())["new.user"]
    assert person["name"] == "New User" and person["role"] == "analyst" and person["scope"] is None
    assert person["invited"] is True and person["active"] is True and person["changed"] is not None
    assert_one_new_audit(client, action="new.user: user added", detail="Risk Analyst at Pilot client; invitation recorded")


@pytest.mark.parametrize("over, message", [
    ({"username": "ab"}, "The user id needs 3 to 31 characters: letters, digits, dot, dash or underscore, starting with a letter."),
    ({"username": "1abc"}, "The user id needs 3 to 31 characters: letters, digits, dot, dash or underscore, starting with a letter."),
    ({"username": "ok.user", "name": "  "}, "Give the user a name."),
    ({"username": "platform.admin", "name": "Copy"}, "A user called “platform.admin” already exists."),
    ({"username": "ok.user", "customerId": "missing"}, "Choose a customer."),
])
def test_add_user_refusals(client, over, message):
    body = {"username": "ok.user", "name": "Ok", "role": "analyst", "customerId": "pilot", **over}
    refused = client.post("/api/access/users", json=body, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == message
    assert set(people_by_id(access_get(client).json())) == SEED_USERNAMES
    assert_no_audit(client)


def test_set_person_happy_path_and_audit(client):
    saved = client.put(
        "/api/access/users/data.steward", json={"role": "manager", "scope": None}, headers=ADMIN,
    )
    assert saved.status_code == 200, saved.text
    person = people_by_id(saved.json())["data.steward"]
    assert person["role"] == "manager" and person["scope"] is None and person["changed"] is not None
    assert_one_new_audit(
        client, action="data.steward: access changed",
        detail="Data Steward, all entitled commodities → Procurement Manager, all entitled commodities",
    )


def test_set_person_unknown_user(client):
    refused = client.put("/api/access/users/nobody", json={"role": "analyst", "scope": None}, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == "Unknown user."
    assert_no_audit(client)


def test_set_person_own_role_is_refused_from_the_signed_in_actor(client, seeded):
    _plant_other_admin(seeded)
    refused = client.put(
        "/api/access/users/platform.admin",
        json={"role": "viewer", "scope": None, "by": "Other Admin"},
        headers=ADMIN,
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "You cannot change your own role. Ask another administrator."
    assert people_by_id(access_get(client).json())["platform.admin"]["role"] == "admin"
    assert_no_audit(client)
    saved = client.put(
        "/api/access/users/platform.admin", json={"role": "viewer", "scope": None}, headers=OTHER_ADMIN,
    )
    assert saved.status_code == 200
    assert people_by_id(saved.json())["platform.admin"]["role"] == "viewer"
    assert_one_new_audit(
        client, action="platform.admin: access changed",
        detail="Platform Admin, all entitled commodities → Executive Viewer, all entitled commodities",
        by="Other Admin",
    )


def test_set_person_own_scope_change_is_allowed(client):
    assert client.put(
        "/api/access/customers/pilot/entitlement", json={"commodities": ["tungsten", "wheat"]}, headers=ADMIN,
    ).status_code == 200
    before = audit_access(client)["total"]
    saved = client.put(
        "/api/access/users/platform.admin", json={"role": "admin", "scope": ["tungsten"]}, headers=ADMIN,
    )
    assert saved.status_code == 200
    assert people_by_id(saved.json())["platform.admin"]["scope"] == ["tungsten"]
    assert_one_new_audit(
        client, action="platform.admin: access changed",
        detail="Platform Admin, all entitled commodities → Platform Admin, tungsten only",
        before=before,
    )


def test_set_person_scope_beyond_entitlement(client):
    refused = client.put(
        "/api/access/users/tungsten.analyst", json={"role": "analyst", "scope": ["wheat"]}, headers=ADMIN,
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "wheat is not in Pilot client's entitlement."
    assert people_by_id(access_get(client).json())["tungsten.analyst"]["scope"] == ["tungsten"]
    assert_no_audit(client)


def test_set_person_empty_scope(client):
    refused = client.put(
        "/api/access/users/tungsten.analyst", json={"role": "analyst", "scope": []}, headers=ADMIN,
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "Choose at least one commodity, or leave the scope open to every entitled commodity."
    assert_no_audit(client)


def test_move_user_happy_path_and_audit(client):
    assert client.post(
        "/api/access/customers", json={"name": "Grain Co", "commodities": ["tungsten"]}, headers=ADMIN,
    ).status_code == 200
    before = audit_access(client)["total"]
    saved = client.put(
        "/api/access/users/data.steward/customer", json={"customerId": "grain-co"}, headers=ADMIN,
    )
    assert saved.status_code == 200, saved.text
    assert people_by_id(saved.json())["data.steward"]["customerId"] == "grain-co"
    assert_one_new_audit(
        client, action="data.steward: moved to another customer", detail="Pilot client → Grain Co", before=before,
    )


def test_move_user_unknown(client):
    refused = client.put("/api/access/users/nobody/customer", json={"customerId": "pilot"}, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == "Unknown user or customer."
    assert_no_audit(client)


def test_move_user_to_a_customer_without_the_scope(client):
    assert client.post(
        "/api/access/customers", json={"name": "Grain Co", "commodities": ["wheat"]}, headers=ADMIN,
    ).status_code == 200
    before = audit_access(client)["total"]
    refused = client.put(
        "/api/access/users/tungsten.analyst/customer", json={"customerId": "grain-co"}, headers=ADMIN,
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "tungsten is not in Grain Co's entitlement. Change tungsten.analyst's scope first."
    assert people_by_id(access_get(client).json())["tungsten.analyst"]["customerId"] == "pilot"
    assert_no_audit(client, before=before)


def test_set_active_happy_path_and_audit(client):
    saved = client.put("/api/access/users/executive.viewer/active", json={"active": False}, headers=ADMIN)
    assert saved.status_code == 200, saved.text
    person = people_by_id(saved.json())["executive.viewer"]
    assert person["active"] is False and person["changed"] is not None
    assert_one_new_audit(
        client, action="executive.viewer: account disabled",
        detail="Sign-in is refused until enabled again",
    )
    before = audit_access(client)["total"]
    enabled = client.put("/api/access/users/executive.viewer/active", json={"active": True}, headers=ADMIN)
    assert enabled.status_code == 200 and people_by_id(enabled.json())["executive.viewer"]["active"] is True
    assert_one_new_audit(
        client, action="executive.viewer: account enabled", detail="Can sign in again", before=before,
    )


def test_set_active_unknown_user(client):
    refused = client.put("/api/access/users/nobody/active", json={"active": False}, headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == "Unknown user."
    assert_no_audit(client)


def test_set_active_own_disable_is_refused_from_the_signed_in_actor(client, seeded):
    _plant_other_admin(seeded)
    refused = client.put(
        "/api/access/users/platform.admin/active", json={"active": False, "by": "Other Admin"}, headers=ADMIN,
    )
    assert refused.status_code == 422
    assert refused.json()["detail"] == "You cannot disable your own account."
    assert people_by_id(access_get(client).json())["platform.admin"]["active"] is True
    assert_no_audit(client)
    saved = client.put("/api/access/users/platform.admin/active", json={"active": False}, headers=OTHER_ADMIN)
    assert saved.status_code == 200 and people_by_id(saved.json())["platform.admin"]["active"] is False
    assert_one_new_audit(
        client, action="platform.admin: account disabled",
        detail="Sign-in is refused until enabled again", by="Other Admin",
    )


@pytest.mark.parametrize("method, path, body", WRITES)
@pytest.mark.parametrize("headers", NON_ADMIN, ids=["viewer", "analyst", "manager", "steward"])
def test_writes_require_access_manage(client, method, path, body, headers):
    refused = client.request(method, path, json=body, headers=headers)
    assert refused.status_code == 403
    assert refused.json()["detail"] == "Requires one of: admin"
    assert set(people_by_id(access_get(client).json())) == SEED_USERNAMES
    assert_no_audit(client)


@pytest.mark.parametrize("method, path, body", WRITES)
def test_writes_require_a_signed_in_actor(client, method, path, body):
    refused = client.request(method, path, json=body)
    assert refused.status_code == 401
    assert_no_audit(client)


def test_reset_restores_the_access_seed(client, monkeypatch):
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    get_settings.cache_clear()
    assert client.post("/api/access/customers", json={"name": "Grain Co", "commodities": ["wheat"]}, headers=ADMIN).status_code == 200
    assert client.put("/api/access/users/executive.viewer/active", json={"active": False}, headers=ADMIN).status_code == 200
    cleared = client.post("/api/test/reset")
    assert cleared.status_code == 200 and "access" in cleared.json()["cleared"]
    body = access_get(client).json()
    assert body["customers"] == [{"id": "pilot", "name": "Pilot client", "commodities": ["tungsten"]}]
    people = people_by_id(body)
    assert set(people) == SEED_USERNAMES
    assert people["executive.viewer"]["active"] is True
    get_settings.cache_clear()
