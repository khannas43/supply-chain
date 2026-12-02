"""Data review queue: shared items and review.resolve."""


def who(role, id_=None, name=None):
    return {"X-Actor-Id": id_ or f"u-{role}", "X-Actor-Name": name or role.title(), "X-Actor-Role": role}


def items(state="open"):
    return {"items": [{
        "id": "R-1", "key": "quotes.csv#3#Nobody", "kind": "quote_row", "code": "UNKNOWN_SUPPLIER",
        "reasons": ["Supplier “Nobody” is not in the registry or Supplier Master."], "source": "quotes.csv, line 3",
        "raw": {"supplier": "Nobody"}, "candidates": [], "severity": "medium", "owner": "Delivery-team analyst",
        "state": state, "createdAt": "2026-12-02T10:00:00+00:00", "events": [],
    }]}


def test_two_users_see_the_same_review_queue(client):
    assert client.get("/api/review", headers=who("viewer")).json() == {"items": [], "version": 0}
    saved = client.put("/api/review", json=items(), headers=who("analyst"))
    assert saved.status_code == 200, saved.text
    other = client.get("/api/review", headers=who("admin", "u-admin-b", "Platform Admin"))
    assert other.json()["items"][0]["id"] == "R-1"
    closed = client.put("/api/review", json=items("resolved"), headers=who("steward"))
    assert closed.status_code == 200
    assert client.get("/api/review", headers=who("analyst")).json()["items"][0]["state"] == "resolved"


def test_viewer_and_manager_cannot_resolve_review_items(client):
    assert client.put("/api/review", json=items(), headers=who("viewer")).status_code == 403
    assert client.put("/api/review", json=items(), headers=who("manager")).status_code == 403
    assert client.put("/api/review", json=items()).status_code == 401


def test_a_bad_review_item_is_rejected(client):
    bad = items()
    bad["items"][0]["code"] = "OTHER"
    refused = client.put("/api/review", json=bad, headers=who("admin"))
    assert refused.status_code == 422
    assert client.get("/api/review", headers=who("admin")).json()["version"] == 0
