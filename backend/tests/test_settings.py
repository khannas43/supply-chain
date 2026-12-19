"""Settings: validation text, who may edit, and a shared document."""

import pytest

from app.settings_rules import CAP_RULE, cap_text, defaults, migrate_settings_doc


from tests.identities import who


ADMIN, ANALYST, MANAGER, STEWARD, VIEWER = (who(r) for r in ("admin", "analyst", "manager", "steward", "viewer"))


def payload(**over):
    base = defaults()
    base.update(over)
    return base


def test_defaults_are_shared_and_a_change_is_logged_for_both_users(client):
    first = client.get("/api/settings", headers=VIEWER)
    assert first.status_code == 200
    assert first.json()["version"] == 0 and first.json()["comparisonLimit"] is None and first.json()["log"] == []
    saved = client.put("/api/settings", json=payload(comparisonLimit=12), headers=ANALYST)
    assert saved.status_code == 200
    entry = saved.json()["log"][0]
    assert entry["setting"] == "Comparison cap" and entry["from"] == "No cap" and entry["to"] == "12" and entry["by"] == "Analyst"
    other = client.get("/api/settings", headers=who("steward", "u-steward-b", "Data Steward"))
    assert other.json()["comparisonLimit"] == 12 and other.json()["log"][0]["to"] == "12"


def test_a_role_without_config_edit_is_refused(client):
    for headers in (VIEWER, MANAGER):
        refused = client.put("/api/settings", json=payload(comparisonLimit=12), headers=headers)
        assert refused.status_code == 403
    assert client.put("/api/settings", json=payload()).status_code == 401
    assert client.put("/api/settings", json=payload(comparisonLimit=11), headers=STEWARD).status_code == 200
    assert client.get("/api/settings", headers=ADMIN).json()["comparisonLimit"] == 11


@pytest.mark.parametrize("over, message", [
    ({"comparisonLimit": 1.5}, "Enter a whole number."),
    ({"comparisonLimit": 1}, "The limit must be at least 2: a comparison needs two suppliers."),
    ({"comparisonLimit": 1001}, "The cap cannot exceed 1000."),
    ({"comparisonLimit": "10"}, "Enter a whole number."),
    ({"comparisonLimit": True}, "Enter a whole number."),
    ({"greenBelow": "low", "redAbove": 3.5}, "Enter both band values."),
    ({"greenBelow": 0.5, "redAbove": 3.5}, "Bands must lie between 1 and 5."),
    ({"greenBelow": 3.6, "redAbove": 3.5}, "Green must be below red."),
    ({"minCoverage": 0.4}, "The minimum must be between 50% and 100%."),
    ({"minCoverage": 0.555}, "Enter a whole percentage."),
    ({"priceGoodPct": 1.2, "priceBadPct": 1.1}, "The best-score level must be below the worst-score level."),
    ({"weightMin": 20}, "Default weightings fall outside the range for: Logistics. Change them first or widen the range."),
    ({"weights": {"price": 40, "security": 30, "logistics": 15, "geo": 25}}, "Weights total 110%; they must total 100%."),
    ({"weights": {"price": 101, "security": 0, "logistics": 0, "geo": -1}}, "Outside the allowed range of 0% to 100% for: Price, Geo & reg.."),
    ({"profiles": [{"id": "a", "label": "Cost", "weights": {"price": 25, "security": 25, "logistics": 25, "geo": 25}}, {"id": "b", "label": "cost", "weights": {"price": 25, "security": 25, "logistics": 25, "geo": 25}}]}, "Two profiles are called “cost”."),
    ({"profiles": [{"id": "a", "label": " ", "weights": {"price": 25, "security": 25, "logistics": 25, "geo": 25}}]}, "Every profile needs a name."),
    ({"worldMonitorTier": "gold"}, "Choose a licence tier."),
])
def test_settings_validation_uses_the_prototype_message(client, over, message):
    refused = client.put("/api/settings", json=payload(**over), headers=ADMIN)
    assert refused.status_code == 422 and refused.json()["detail"] == message
    assert client.get("/api/settings", headers=ADMIN).json()["version"] == 0


def test_an_older_save_does_not_overwrite_a_newer_one(client):
    newer = payload(comparisonLimit=10)
    newer["clientSeq"] = 2
    assert client.put("/api/settings", json=newer, headers=ADMIN).status_code == 200
    older = payload(comparisonLimit=4)
    older["clientSeq"] = 1
    assert client.put("/api/settings", json=older, headers=ADMIN).status_code == 200
    assert client.get("/api/settings", headers=ADMIN).json()["comparisonLimit"] == 10
    # A later session starts clientSeq at 1 again; that is not an older click from the same person.
    later = payload(comparisonLimit=9)
    later["clientSeq"] = 1
    assert client.put("/api/settings", json=later, headers=ANALYST).status_code == 200
    assert client.get("/api/settings", headers=ADMIN).json()["comparisonLimit"] == 9


def test_null_and_boundary_caps_are_accepted(client):
    assert client.put("/api/settings", json=payload(comparisonLimit=None), headers=ADMIN).status_code == 200
    assert client.get("/api/settings", headers=ADMIN).json()["comparisonLimit"] is None
    for n in (2, 1000):
        assert client.put("/api/settings", json=payload(comparisonLimit=n), headers=ADMIN).status_code == 200
        assert client.get("/api/settings", headers=ADMIN).json()["comparisonLimit"] == n


def test_cap_change_log_uses_no_cap_labels(client):
    assert client.put("/api/settings", json=payload(comparisonLimit=5), headers=ADMIN).status_code == 200
    entry = client.get("/api/settings", headers=ADMIN).json()["log"][0]
    assert entry["setting"] == "Comparison cap" and entry["from"] == "No cap" and entry["to"] == "5"
    assert client.put("/api/settings", json=payload(comparisonLimit=None), headers=ADMIN).status_code == 200
    entry = client.get("/api/settings", headers=ADMIN).json()["log"][0]
    assert entry["from"] == "5" and entry["to"] == "No cap"


def test_untouched_stored_ten_becomes_null_once(client, seeded):
    from sqlalchemy.orm import Session

    from app import docstore
    from tests.test_workspace import settings as state_settings

    with Session(seeded) as session:
        docstore.write(session, "settings", {**state_settings(comparisonLimit=10), "log": []}, "test")
        session.commit()
    got = client.get("/api/settings", headers=VIEWER).json()
    assert got["comparisonLimit"] is None and got["version"] >= 1


def test_deliberate_ten_is_not_migrated(client, seeded):
    from sqlalchemy.orm import Session

    from app import docstore
    from tests.test_workspace import settings as state_settings

    log = [{"at": "2026-01-01T00:00:00Z", "by": "Admin", "setting": "Comparison cap", "from": "No cap", "to": "10"}]
    with Session(seeded) as session:
        docstore.write(session, "settings", {**state_settings(comparisonLimit=10), "log": log}, "test")
        session.commit()
    assert client.get("/api/settings", headers=VIEWER).json()["comparisonLimit"] == 10


def test_after_cap_rule_marker_ten_stays_without_log(client, seeded):
    from sqlalchemy.orm import Session

    from app import docstore
    from tests.test_workspace import settings as state_settings

    with Session(seeded) as session:
        docstore.write(session, "settings", {**state_settings(comparisonLimit=10), "log": [], "capRule": CAP_RULE}, "test")
        session.commit()
    assert client.get("/api/settings", headers=VIEWER).json()["comparisonLimit"] == 10


def test_migrate_settings_doc_rules():
    base = defaults()
    v, changed = migrate_settings_doc({**base, "comparisonLimit": 10, "log": []})
    assert changed and v["comparisonLimit"] is None and v["capRule"] == CAP_RULE
    log = [{"setting": "Comparison cap", "from": "No cap", "to": "10"}]
    v2, changed2 = migrate_settings_doc({**base, "comparisonLimit": 10, "log": log})
    assert not changed2 and v2["comparisonLimit"] == 10
    v3, changed3 = migrate_settings_doc({**base, "comparisonLimit": 10, "log": [], "capRule": CAP_RULE})
    assert not changed3
    assert cap_text(None) == "No cap"


def test_a_tier_change_uses_the_licence_labels(client):
    saved = client.put("/api/settings", json=payload(worldMonitorTier="business"), headers=ADMIN)
    entry = saved.json()["log"][0]
    assert entry["setting"] == "World Monitor display tier"
    assert entry["from"] == "Not confirmed: show ratings only"
    assert entry["to"] == "Business tier: show numeric scores"
