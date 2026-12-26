"""C-09 roles: the Data Steward, Risk Analyst and Platform Admin check and decide; the Executive Viewer and Procurement Manager cannot."""

import pytest

from tests.c09_lib import POSSIBLE, cand, client_for, result, use
from tests.identities import who

ALLOWED = ("analyst", "steward", "admin")
REFUSED = ("viewer", "manager")


def script():
    return client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="0.90")], POSSIBLE)})[0]


@pytest.mark.parametrize("role", ALLOWED)
def test_the_three_roles_can_check_confirm_and_reject(client, role):
    undo = use(script())
    try:
        r = client.post("/api/c09/check", json={"suppliers": [{"id": "S1", "name": "Some Company"}]}, headers=who(role))
        assert r.status_code == 200, r.text
        mid = r.json()["matches"][0]["id"]
        assert client.post(f"/api/c09/matches/{mid}/decision", json={"decision": "reject", "reason": "Not the same company"}, headers=who(role)).status_code == 200
        assert client.post(f"/api/c09/matches/{mid}/decision", json={"decision": "confirm", "reason": "On second look it is"}, headers=who(role)).status_code == 200
    finally:
        undo()


@pytest.mark.parametrize("role", REFUSED)
def test_viewer_and_manager_cannot_check_or_decide(client, role):
    undo = use(script())
    try:
        mid = client.post("/api/c09/check", json={"suppliers": [{"id": "S1", "name": "Some Company"}]}, headers=who("analyst")).json()["matches"][0]["id"]
        assert client.post("/api/c09/check", json={"suppliers": [{"id": "S1", "name": "x"}]}, headers=who(role)).status_code == 403
        assert client.post(f"/api/c09/matches/{mid}/decision", json={"decision": "confirm", "reason": "Looks right to me"}, headers=who(role)).status_code == 403
        # they can still read what was decided
        assert client.get("/api/c09/matches", headers=who(role)).status_code == 200
        assert client.get("/api/c09/matches", headers=who("analyst")).json()["matches"][0]["state"] == "needs_review", "a refused decision changes nothing"
    finally:
        undo()


def test_nobody_signed_out_can_check(client):
    assert client.post("/api/c09/check", json={"suppliers": [{"id": "S1", "name": "x"}]}).status_code == 401
