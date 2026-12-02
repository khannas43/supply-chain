"""The suite reset is off unless TEST_ENDPOINTS=1, and then it clears the six stores."""

from app.config import get_settings
from app.settings_rules import defaults


def who(role):
    return {"X-Actor-Id": f"u-{role}", "X-Actor-Name": role.title(), "X-Actor-Role": role}


def test_reset_is_hidden_unless_enabled(client):
    assert client.post("/api/test/reset").status_code == 404


def test_reset_clears_settings_quotes_and_issued_packs(client, monkeypatch):
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    get_settings.cache_clear()
    assert client.put("/api/settings", json=defaults() | {"comparisonLimit": 12}, headers=who("admin")).status_code == 200
    cleared = client.post("/api/test/reset")
    assert cleared.status_code == 200
    assert client.get("/api/settings", headers=who("analyst")).json()["version"] == 0
    assert client.get("/api/quotes", headers=who("analyst")).json() == {"quotes": {}, "meta": {}, "log": [], "version": 0}
    assert client.get("/api/decision", headers=who("analyst")).json()["packs"] == []
