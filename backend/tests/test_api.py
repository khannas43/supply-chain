from tests.identities import who

ANALYST = who("analyst", name="Risk Analyst A")


def actor(role):
    return who(role)


def test_alert_list_and_filters(client):
    all_ = client.get("/api/alerts", headers=ANALYST).json()
    assert {a["id"] for a in all_} == {"AL-T-003", "AL-T-004", "AL-T-001", "AL-T-002"}
    assert [a["id"] for a in client.get("/api/alerts?commodity=tungsten&severity=critical", headers=ANALYST).json()] == ["AL-T-001"]
    assert [a["id"] for a in client.get("/api/alerts?mode=replay", headers=ANALYST).json()] == ["AL-T-002"]
    assert client.get("/api/alerts?severity=urgent", headers=ANALYST).status_code == 422


def test_alert_shape_matches_the_frontend_type(client):
    a = client.get("/api/alerts/AL-T-003", headers=ANALYST).json()
    assert a["ruleVersion"] == "tungsten-export-policy v1.0"
    assert a["assessmentStatus"] == "partial" and a["severity"] == "high" and a["confidence"] == "medium"
    assert a["exposedNodeIds"] == ["t-supx", "t-milly", "t-plantz", "t-prodp"]
    assert a["exposed"] == {"value": 100.0, "unit": "t", "horizon": "30 days"}
    assert a["daysOfCover"] == 6.0
    assert set(a["evidence"]) == {"id", "source", "objectKey", "sha256", "publishedAt", "ingestedAt"}


def test_alert_without_assessment_has_no_exposure(client):
    a = client.get("/api/alerts/AL-T-004", headers=ANALYST).json()
    assert a["exposed"] is None and a["daysOfCover"] is None


def test_unknown_alert_is_404(client):
    assert client.get("/api/alerts/nope", headers=ANALYST).status_code == 404
    assert client.get("/api/alerts/nope/assessment", headers=ANALYST).status_code == 404


def test_assessment_is_partial_while_the_assumption_awaits_approval(client):
    r = client.get("/api/alerts/AL-T-003/assessment", headers=ANALYST).json()
    assert r["version"] == 1
    assert r["calc"]["coverDays"] == 6.0
    assert r["calc"]["atRisk"] is None and r["calc"]["gapDays"] is None and r["calc"]["incrementalCost"] is None
    assert r["calc"]["reason"] == "The disruption assumption is awaiting approval."
    assert r["assumption"]["status"] == "proposed" and r["assumption"]["proposedBy"]["id"] == "u-analyst-a"
    assert r["referenceOption"]["id"] == "O-T-5"
    assert r["missing"] and r["paths"][0]["classification"] == "potential"


def test_tungsten_assessment_uses_the_approved_assumption(client):
    r = client.get("/api/alerts/AL-T-001/assessment", headers=ANALYST).json()
    assert r["version"] == 2
    assert r["calc"] == {"coverDays": 45.0, "atRisk": 10.8, "gapDays": 15.0, "incrementalCost": 86400.0, "reason": None}
    assert [v["v"] for v in r["versions"]] == [1, 2]
    assert r["inputs"]["currency"] == "USD" and r["inputs"]["usableStock"] == 9.0


def test_alert_with_no_assessment_returns_404_for_assessment(client):
    assert client.get("/api/alerts/AL-T-002/assessment", headers=ANALYST).status_code == 404


def test_network_nodes(client):
    nodes = client.get("/api/network/nodes?commodity=tungsten", headers=ANALYST).json()
    assert len(nodes) == 13 and all(n["commodity"] == "tungsten" for n in nodes)
    assert client.get("/api/network/nodes?commodity=wheat", headers=ANALYST).status_code == 422  # no longer a commodity


def test_traverse_endpoint(client):
    r = client.get("/api/network/traverse?focus=t-milly&depth=3", headers=ANALYST).json()
    assert r["totalReachable"] == 6 and r["truncated"] is False
    assert r["cycleEdgeIds"] == ["e3", "e4"]
    levels = {n["node"]["id"]: n["level"] for n in r["nodes"]}
    assert levels["t-supx"] == -1 and levels["t-prodp"] == 2
    edge = next(e for e in r["edges"] if e["id"] == "e1")
    assert edge["from"] == "t-supx" and edge["to"] == "t-milly" and edge["confidence"] == "medium"


def test_traverse_limits_and_validation(client):
    assert client.get("/api/network/traverse?focus=t-milly&limit=2", headers=ANALYST).json()["truncated"] is True
    assert client.get("/api/network/traverse?focus=t-milly&depth=9", headers=ANALYST).status_code == 422
    assert client.get("/api/network/traverse?focus=t-milly&direction=sideways", headers=ANALYST).status_code == 422
    assert client.get("/api/network/traverse?focus=ghost", headers=ANALYST).status_code == 404


def test_disposition_is_recorded_and_audited(client, seeded):
    r = client.post("/api/alerts/AL-T-003/disposition", json={"disposition": "confirmed", "rationale": " Policy verified "}, headers=ANALYST)
    assert r.status_code == 200 and r.json()["disposition"] == "confirmed"
    assert client.get("/api/alerts/AL-T-003", headers=ANALYST).json()["disposition"] == "confirmed"
    from sqlalchemy import text

    with seeded.connect() as c:
        row = c.execute(text("SELECT actor, event, ref, detail FROM audit_event WHERE event = 'alert.disposition'")).one()
    assert tuple(row) == ("Risk Analyst A", "alert.disposition", "AL-T-003", "new -> confirmed: Policy verified")


def test_disposition_needs_a_signed_in_analyst(client):
    body = {"disposition": "monitor", "rationale": "watch"}
    assert client.post("/api/alerts/AL-T-003/disposition", json=body).status_code == 401
    for role in ("viewer", "manager", "steward", "admin"):
        assert client.post("/api/alerts/AL-T-003/disposition", json=body, headers=actor(role)).status_code == 403, role
    assert client.get("/api/alerts/AL-T-003", headers=ANALYST).json()["disposition"] == "new"


def test_disposition_validation(client):
    url = "/api/alerts/AL-T-003/disposition"
    assert client.post(url, json={"disposition": "new", "rationale": "x"}, headers=ANALYST).status_code == 422
    assert client.post(url, json={"disposition": "monitor", "rationale": "   "}, headers=ANALYST).status_code == 422
    assert client.post(url, json={"disposition": "monitor"}, headers=ANALYST).status_code == 422
    assert client.post("/api/alerts/none/disposition", json={"disposition": "monitor", "rationale": "x"}, headers=ANALYST).status_code == 404


AS_OF = "asOf=2026-11-09T09:00:00Z"


def test_overview_for_tungsten(client):
    r = client.get(f"/api/overview?commodity=tungsten&{AS_OF}", headers=ANALYST).json()
    assert r["activeAlerts"] == 4 and r["alertsBySeverity"] == {"critical": 1, "high": 1, "medium": 1, "low": 1}
    assert r["assessedAlerts"] == 2
    assert r["actions"] == {"open": 0, "inProgress": 2, "review": 2, "done": 0}
    assert r["lastAssessmentAt"].startswith("2026-11-07T15:00")
    assert [(p["day"], p["count"]) for p in r["trend"]][-3:] == [("2026-11-07", 1), ("2026-11-08", 2), ("2026-11-09", 0)]
    assert len(r["trend"]) == 7


def test_overview_excludes_dismissed_alerts(client):
    client.post("/api/alerts/AL-T-004/disposition", json={"disposition": "dismissed", "rationale": "noise"}, headers=ANALYST)
    r = client.get(f"/api/overview?commodity=tungsten&{AS_OF}", headers=ANALYST).json()
    assert r["activeAlerts"] == 3 and r["alertsBySeverity"] == {"critical": 1, "high": 1, "low": 1}


def test_source_freshness_states(client):
    by_id = {s["id"]: s for s in client.get(f"/api/sources?{AS_OF}", headers=ANALYST).json()}
    assert by_id["src-policy"]["state"] == "fresh"
    assert by_id["src-logistics"]["state"] == "stale" and by_id["src-logistics"]["hoursSinceUsable"] == 24.9
    assert by_id["src-import"]["policyHours"] == 168
    assert {s["id"] for s in client.get(f"/api/sources?commodity=tungsten&{AS_OF}", headers=ANALYST).json()} == {"src-policy", "src-logistics", "src-price", "src-import"}


def test_failing_and_paused_sources_never_read_as_fresh(client, seeded):
    from sqlalchemy import text

    with seeded.begin() as c:
        c.execute(text("UPDATE source SET last_error = 'Timeout after 30 s' WHERE id = 'src-policy'"))
        c.execute(text("UPDATE source SET enabled = false WHERE id = 'src-price'"))
    by_id = {s["id"]: s["state"] for s in client.get(f"/api/sources?{AS_OF}", headers=ANALYST).json()}
    assert by_id["src-policy"] == "failing" and by_id["src-price"] == "paused"
