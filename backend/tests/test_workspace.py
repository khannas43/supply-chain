"""Sprint 1: settings, quotes, readiness, the user's workspace, decisions and packs live on the server."""

import hashlib
import json

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError


from tests.identities import who


ADMIN, ANALYST, MANAGER, STEWARD, VIEWER = (who(r) for r in ("admin", "analyst", "manager", "steward", "viewer"))
W = {"price": 30, "security": 30, "logistics": 15, "geo": 25}


def settings(**over):
    base = {
        "comparisonLimit": 10, "greenBelow": 2.5, "redAbove": 3.5, "minCoverage": 0.7, "priceGoodPct": 0.95, "priceBadPct": 1.15,
        "weightMin": 0, "weightMax": 100, "weights": dict(W),
        "profiles": [{"id": "bal", "label": "Balanced", "weights": {"price": 25, "security": 25, "logistics": 25, "geo": 25}}],
        "worldMonitorTier": "unconfirmed",
    }
    base.update(over)
    return base


def put(client, key, value, version, headers=ADMIN, audit=None):
    return client.put(f"/api/state/{key}", json={"value": value, "version": version, "audit": audit or []}, headers=headers)


# ---- shared documents ----


def test_a_document_starts_empty_and_is_saved_with_a_version(client):
    first = client.get("/api/state/settings", headers=ANALYST).json()
    assert first == {"value": None, "version": 0, "updatedAt": None, "updatedBy": None}
    r = put(client, "settings", settings(comparisonLimit=12), 0, ANALYST)
    assert r.status_code == 200 and r.json()["version"] == 1 and r.json()["updatedBy"] == "Analyst"
    got = client.get("/api/state/settings", headers=VIEWER).json()
    assert got["value"]["comparisonLimit"] == 12 and got["version"] == 1


def test_a_stale_save_is_refused_instead_of_overwriting(client):
    put(client, "settings", settings(), 0)
    put(client, "settings", settings(comparisonLimit=11), 1)
    r = put(client, "settings", settings(comparisonLimit=9), 1)  # saved from version 1, but 2 exists
    assert r.status_code == 409
    assert client.get("/api/state/settings", headers=ADMIN).json()["value"]["comparisonLimit"] == 11


@pytest.mark.parametrize("bad, fragment", [
    (settings(comparisonLimit=1), "comparisonLimit"),
    (settings(comparisonLimit=1001), "comparisonLimit"),
    (settings(greenBelow=3.6), "green must be below red"),
    (settings(minCoverage=0.4), "minCoverage"),
    (settings(priceGoodPct=1.2), "price level"),
    (settings(weights={"price": 30, "security": 30, "logistics": 15, "geo": 20}), "total 100"),
    (settings(weightMin=40), "outside the allowed range"),
    (settings(worldMonitorTier="gold"), "worldMonitorTier"),
    (settings(profiles=[{"id": "a", "label": "X", "weights": W}, {"id": "b", "label": "x", "weights": W}]), "same name"),
])
def test_the_server_rejects_settings_the_browser_should_never_send(client, bad, fragment):
    r = put(client, "settings", bad, 0)
    assert r.status_code == 422 and fragment in r.text, r.text
    assert client.get("/api/state/settings", headers=ADMIN).json()["version"] == 0


def test_only_the_editing_roles_can_save_and_the_audit_event_names_who(client):
    for h in (VIEWER, MANAGER):
        assert put(client, "settings", settings(), 0, h).status_code == 403
    entry = {"event": "settings.changed", "detail": json.dumps({"setting": "Comparison limit", "from": "10", "to": "12"})}
    assert put(client, "settings", settings(comparisonLimit=12), 0, STEWARD, [entry]).status_code == 200
    events = client.get("/api/audit?ref=settings", headers=ADMIN).json()
    assert [(e["actor"], e["event"]) for e in events] == [("Steward", "settings.changed")]
    assert json.loads(events[0]["detail"])["to"] == "12"
    assert client.get("/api/audit", headers=VIEWER).status_code == 403  # the trail is for the roles that change things


def test_an_audit_event_must_belong_to_the_document(client):
    r = put(client, "settings", settings(), 0, audit=[{"event": "quotes.loaded", "detail": ""}])
    assert r.status_code == 422


def test_quotes_are_checked(client):
    good = {"quotes": {"A": {"priceUsdPerT": 40000, "freightUsd": 60000, "tariffPct": 0, "leadWeeks": 8, "quotedOn": "2026-11-20", "missing": ["tariff"]}, "N": None},
            "meta": {"A": {"file": "q.csv", "loadedAt": "2026-11-20T00:00:00Z", "by": "Analyst"}}}
    assert put(client, "quotes", good, 0).status_code == 200
    bad = json.loads(json.dumps(good))
    bad["quotes"]["A"]["priceUsdPerT"] = -5
    assert put(client, "quotes", bad, 1).status_code == 422
    bad["quotes"]["A"].update(priceUsdPerT=40000, missing=["tax"])
    assert put(client, "quotes", bad, 1).status_code == 422
    assert client.get("/api/state/quotes", headers=VIEWER).json()["value"]["quotes"]["N"] is None  # a removed quote stays removed


def test_readiness_is_for_the_team_roles(client):
    doc = {"items": {"payloads": {"status": "received", "note": "sample files arrived", "by": "Admin", "at": "2026-12-02T10:00:00Z"}}}
    assert put(client, "readiness", doc, 0).status_code == 200
    assert client.get("/api/state/readiness", headers=VIEWER).status_code == 403
    assert client.get("/api/state/readiness", headers=ANALYST).json()["value"]["items"]["payloads"]["status"] == "received"
    assert put(client, "readiness", {"items": {"x": {"status": "done"}}}, 1).status_code == 422


def test_a_request_without_a_caller_is_refused(client):
    assert client.get("/api/state/settings").status_code == 401
    assert client.put("/api/state/settings", json={"value": settings(), "version": 0}).status_code == 401


# ---- the user's own workspace ----


def test_each_user_has_their_own_workspace(client):
    a, b = who("analyst", "risk.analyst.a", "Risk Analyst A"), who("viewer", "executive.viewer", "Executive Viewer")
    assert client.get("/api/me/workspace", headers=a).json()["value"] is None
    client.put("/api/me/workspace", json={"value": {"selected": ["A", "B"], "requirement": {"volumeT": 70}}}, headers=a)
    client.put("/api/me/workspace", json={"value": {"selected": ["C"]}}, headers=b)
    assert client.get("/api/me/workspace", headers=a).json()["value"]["selected"] == ["A", "B"]
    assert client.get("/api/me/workspace", headers=b).json()["value"]["selected"] == ["C"]
    assert client.put("/api/me/workspace", json={"value": {"x": "y" * 30000}}, headers=a).status_code == 413


# ---- original quote files ----


def test_a_quote_file_is_kept_exactly_with_its_checksum_and_cannot_be_changed(client, engine):
    text_ = "supplier,price_usd_per_t\nArdenne,40000\n"
    r = client.post("/api/quote-files", json={"fileName": "q.csv", "text": text_, "accepted": 1, "rejected": 0, "mappingVersion": "quote-template v2"}, headers=ANALYST)
    assert r.status_code == 201
    meta = r.json()
    assert meta["sha256"] == hashlib.sha256(text_.encode()).hexdigest() and meta["uploadedBy"] == "Analyst"
    back = client.get(f"/api/quote-files/{meta['id']}/content", headers=ANALYST)
    assert back.text == text_ and back.headers["x-content-sha256"] == meta["sha256"]
    assert [f["fileName"] for f in client.get("/api/quote-files", headers=ADMIN).json()] == ["q.csv"]
    assert client.post("/api/quote-files", json={"fileName": "q.csv", "text": text_, "accepted": 1, "rejected": 0, "mappingVersion": "v"}, headers=VIEWER).status_code == 403
    with engine.begin() as c:
        for sql in ("UPDATE quote_file SET file_name = 'x'", "DELETE FROM quote_file"):
            with pytest.raises(DBAPIError):
                with c.begin_nested():
                    c.execute(text(sql))


# ---- the decision ----


def draft(client, h, **body):
    return client.put("/api/decision/draft", json=body, headers=h)


def ready(client, recorder=ANALYST):
    draft(client, recorder, recommendId="A", rationale="Lowest overall score with an acceptable cost.")
    assert client.post("/api/decision/submit", headers=recorder).status_code == 200


def test_a_decision_needs_a_rationale_before_review(client):
    assert client.post("/api/decision/submit", headers=ANALYST).status_code == 409
    draft(client, ANALYST, recommendId="A", rationale="short")
    assert client.post("/api/decision/submit", headers=ANALYST).status_code == 409
    draft(client, ANALYST, rationale="A full sentence about why.")
    r = client.post("/api/decision/submit", headers=ANALYST).json()
    assert r["draft"]["submitted"] and r["draft"]["recordedBy"] == "Analyst"


def test_the_person_who_recorded_it_cannot_review_it(client):
    ready(client)
    r = client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=ANALYST)
    assert r.status_code == 403
    other = who("analyst", "risk.analyst.b", "Risk Analyst B")
    r = client.post("/api/decision/review", json={"outcome": "confirmed", "comment": "ok"}, headers=other)
    assert r.status_code == 200 and r.json()["draft"]["review"]["by"] == "Risk Analyst B"
    assert client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=STEWARD).status_code == 409  # already reviewed


def test_repeating_the_same_draft_does_not_reopen_a_submitted_review(client):
    ready(client)
    draft(client, ANALYST, recommendId="A", rationale="Lowest overall score with an acceptable cost.")
    d = client.get("/api/decision", headers=ANALYST).json()["draft"]
    assert d["submitted"] is True and d["review"] is None


def test_returning_needs_a_comment_and_changing_the_draft_reopens_the_review(client):
    ready(client)
    other = who("manager", "procurement.manager", "Procurement Manager")
    assert client.post("/api/decision/review", json={"outcome": "returned"}, headers=other).status_code == 422
    assert client.post("/api/decision/review", json={"outcome": "returned", "comment": "weights?"}, headers=other).status_code == 200
    d = client.get("/api/decision", headers=ANALYST).json()["draft"]
    assert d["review"]["outcome"] == "returned" and d["submitted"] is False
    draft(client, ANALYST, rationale="Reworded with the weights explained.")
    assert client.get("/api/decision", headers=ANALYST).json()["draft"]["review"] is None


def test_a_pack_needs_a_confirmed_review_and_an_issued_pack_never_changes(client, engine):
    pack = {"requirement": {"form": "APT"}, "ranked": [{"name": "A"}]}
    assert client.post("/api/decision/issue", json={"data": pack}, headers=ANALYST).status_code == 409
    ready(client)
    assert client.post("/api/decision/issue", json={"data": pack}, headers=ANALYST).status_code == 409  # submitted, not reviewed
    other = who("manager", "procurement.manager", "Procurement Manager")
    client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=other)
    r = client.post("/api/decision/issue", json={"data": pack}, headers=ANALYST)
    assert r.status_code == 201
    packs = r.json()["packs"]
    assert [p["version"] for p in packs] == [1] and packs[0]["issuedBy"] == "Analyst" and packs[0]["reviewedBy"] == "Procurement Manager"
    client.post("/api/decision/reset", headers=ANALYST)  # a new decision; the pack stays
    ready(client)
    client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=other)
    r = client.post("/api/decision/issue", json={"data": {"ranked": []}}, headers=ANALYST)
    assert [p["version"] for p in r.json()["packs"]] == [1, 2] and r.json()["packs"][0]["data"] == pack
    with engine.begin() as c:
        for sql in ("UPDATE issued_pack SET issued_by = 'x'", "DELETE FROM issued_pack"):
            with pytest.raises(DBAPIError):
                with c.begin_nested():
                    c.execute(text(sql))


def test_decision_access_follows_the_screen(client):
    assert client.get("/api/decision", headers=VIEWER).status_code == 403
    assert client.get("/api/decision").status_code == 401
    assert client.get("/api/decision", headers=MANAGER).status_code == 200


def test_every_decision_step_is_in_the_audit_trail(client):
    ready(client)
    client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=who("manager", "procurement.manager", "Procurement Manager"))
    client.post("/api/decision/issue", json={"data": {}}, headers=ANALYST)
    events = [e["event"] for e in client.get("/api/audit?ref=decision", headers=ADMIN).json()]
    assert events == ["decision.issued", "decision.reviewed", "decision.submitted", "decision.drafted"]
