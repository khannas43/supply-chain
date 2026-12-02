"""Readiness checklist: shared status and the config.edit capability."""


def who(role, id_=None, name=None):
    return {"X-Actor-Id": id_ or f"u-{role}", "X-Actor-Name": name or role.title(), "X-Actor-Role": role}


def doc(status="received"):
    return {
        "items": [{"id": "sandbox", "area": "Sprint 1", "item": "Sandbox access and credentials", "needed": "Gates the start.", "ref": "CR-02", "owner": "Credibl", "status": status, "note": "requested", "by": "Analyst", "at": "2026-12-02T10:00:00+00:00"}],
        "log": [{"at": "2026-12-02T10:00:00+00:00", "by": "Analyst", "item": "Sandbox access and credentials", "from": "Awaiting Credibl", "to": "Received, not yet checked"}],
    }


def test_a_status_change_is_visible_to_a_second_user(client):
    assert client.get("/api/readiness", headers=who("viewer")).json() == {"items": [], "log": [], "version": 0}
    saved = client.put("/api/readiness", json=doc(), headers=who("analyst"))
    assert saved.status_code == 200, saved.text
    other = client.get("/api/readiness", headers=who("admin", "u-admin-b", "Platform Admin"))
    assert other.json()["items"][0]["status"] == "received"
    assert other.json()["log"][0]["to"] == "Received, not yet checked"


def test_viewer_and_manager_cannot_update_readiness(client):
    assert client.put("/api/readiness", json=doc(), headers=who("viewer")).status_code == 403
    assert client.put("/api/readiness", json=doc(), headers=who("manager")).status_code == 403
    assert client.put("/api/readiness", json=doc()).status_code == 401


def test_an_unknown_status_is_rejected(client):
    refused = client.put("/api/readiness", json=doc("done"), headers=who("steward"))
    assert refused.status_code == 422
    assert refused.json()["detail"] == "Status must be awaiting, received, confirmed or blocked."
