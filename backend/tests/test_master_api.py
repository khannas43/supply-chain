"""Supplier master: shared records, the LEI rule, and master.edit."""


def who(role, id_=None, name=None):
    return {"X-Actor-Id": id_ or f"u-{role}", "X-Actor-Name": name or role.title(), "X-Actor-Role": role}


def records(lei=""):
    return {"records": {"A": {"id": "A", "legalName": "Ardenne Tungsten Refining GmbH", "lei": lei, "aliases": [], "qualifications": {}, "versions": []}}}


def test_two_users_see_the_same_master_record(client):
    assert client.get("/api/master", headers=who("viewer")).json()["version"] == 0
    saved = client.put("/api/master", json=records("REPRESENTATIVE00000A"), headers=who("analyst"))
    assert saved.status_code == 200, saved.text
    other = client.get("/api/master", headers=who("steward", "u-steward-b", "Data Steward"))
    assert other.json()["records"]["A"]["lei"] == "REPRESENTATIVE00000A"


def test_viewer_and_manager_cannot_edit_the_master(client):
    assert client.put("/api/master", json=records(), headers=who("viewer")).status_code == 403
    assert client.put("/api/master", json=records(), headers=who("manager")).status_code == 403
    assert client.put("/api/master", json=records()).status_code == 401


def test_a_malformed_lei_is_rejected_with_the_prototype_message(client):
    refused = client.put("/api/master", json=records("SHORT"), headers=who("admin"))
    assert refused.status_code == 422
    assert refused.json()["detail"] == "A LEI has 20 letters and digits."
    assert client.get("/api/master", headers=who("admin")).json()["version"] == 0
