"""C-09 rules: what the app may call confirmed, what a person decides, and that sanctions stay a flag."""

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.credibl import c09
from app.models import AuditChain, SupplierMatch
from tests.c09_lib import LISTED, POSSIBLE, cand, client_for, result, use
from tests.identities import who

ENTITY = {"entity_id": "cn-x", "identifiers": [{"scheme": "lei", "value": "300300F6U0BRZBO9OS65", "status": "lapsed"}, {"scheme": "cn_uscc", "value": "91430000MA4L0001XY"}]}


# ---- pure rules ----
def test_an_equal_lei_confirms():
    assert c09.classify(cand("cn-x", score="0.20", basis="name"), {"lei": "300300f6u0brzbo9os65"}, ENTITY) == c09.CONFIRMED_ID


def test_an_equal_registration_number_confirms():
    assert c09.classify(cand("cn-x", score="0.30"), {"registration": "cn_uscc:91430000MA4L0001XY"}, ENTITY) == c09.CONFIRMED_ID


def test_a_name_at_0_85_needs_review():
    assert c09.classify(cand("cn-x", score="0.85"), {"name": "Some Company"}, None) == c09.NEEDS_REVIEW


def test_a_name_below_0_85_is_not_shown():
    assert c09.classify(cand("cn-x", score="0.84"), {"name": "Some Company"}, None) is None


def test_a_perfect_name_is_still_only_a_possible_match():
    """CHANGED-proof: a name alone never confirms, whatever the score and whatever Credibl printed as its decision."""
    got = c09.classify(cand("cn-x", score="1.00", basis="exact_name", decision="confirmed"), {"name": "Some Company Ltd"}, None)
    assert got == c09.NEEDS_REVIEW and got != c09.CONFIRMED_ID


def test_a_different_identifier_does_not_confirm():
    assert c09.classify(cand("cn-x", score="0.50"), {"lei": "AAAAAAAAAAAAAAAAAAAA"}, ENTITY) is None


def test_decisions():
    assert c09.decide(c09.NEEDS_REVIEW, "confirm") == c09.CONFIRMED_PERSON
    assert c09.decide(c09.NEEDS_REVIEW, "reject") == c09.REJECTED
    assert c09.decide(c09.REJECTED, "reopen") == c09.NEEDS_REVIEW
    for bad in ((c09.CONFIRMED_ID, "reject"), (c09.NEEDS_REVIEW, "reopen"), (c09.REJECTED, "reject"), (c09.CONFIRMED_PERSON, "confirm")):
        with pytest.raises(ValueError):
            c09.decide(*bad)


def test_not_screened_is_never_clear():
    assert c09.flag_of(None) == "not_screened"
    assert c09.flag_of({"status": "no_match"}) == "clear"
    assert c09.flag_of({"status": "possible_match"}) == "needs_check"
    assert c09.flag_of({"status": "listed"}) == "listed"


def test_a_check_holds_at_most_100_and_needs_a_name_or_identifier():
    with pytest.raises(ValueError):
        c09.build_queries([{"id": str(i), "name": "x"} for i in range(101)])
    with pytest.raises(ValueError):
        c09.build_queries([{"id": "1"}])
    assert len(c09.build_queries([{"id": str(i), "name": "x"} for i in range(100)])) == 100


# ---- through the API ----
def check(client, role="analyst", suppliers=None):
    return client.post("/api/c09/check", json={"suppliers": suppliers or [{"id": "S1", "name": "Some Company", "country": "CN"}]}, headers=who(role))


def audit_rows(engine, area="Sanctions screening"):
    with Session(engine) as s:
        return [(r.by_user, r.action, r.detail) for r in s.scalars(select(AuditChain).where(AuditChain.area == area).order_by(AuditChain.id))]


def test_a_possible_match_is_shown_as_needs_review_never_confirmed(client):
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="0.85", basis="name", decision="confirmed")], POSSIBLE)})[0])
    try:
        body = check(client).json()
    finally:
        undo()
    [m] = body["matches"]
    assert m["state"] == "needs_review", "a name match must wait for a person"
    assert body["screenings"]["S1"]["screening"]["status"] == "possible_match"


def test_a_name_only_match_is_not_confirmed_even_when_credibl_says_confirmed(client):
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="1.00", basis="exact_name", decision="confirmed")])})[0])
    try:
        [m] = check(client).json()["matches"]
    finally:
        undo()
    assert m["state"] != "confirmed_identifier" and m["state"] == "needs_review"


def test_an_identifier_match_is_confirmed_by_identifier(client):
    undo = use(client_for({"S1": result("S1", {"lei": "300300F6U0BRZBO9OS65"}, [cand("cn-x", score="1.00", basis="identifier", decision="confirmed")])})[0])
    try:
        [m] = check(client, suppliers=[{"id": "S1", "lei": "300300F6U0BRZBO9OS65"}]).json()["matches"]
    finally:
        undo()
    assert m["state"] == "confirmed_identifier"


def test_a_listed_supplier_stays_in_the_list(client):
    """Sanctions are a flag, never a removal: a listed supplier is still returned, with its result, and nothing is deleted."""
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [], LISTED), "S2": result("S2", {"name": "Other"}, [])})[0])
    try:
        body = check(client, suppliers=[{"id": "S1", "name": "Some Company"}, {"id": "S2", "name": "Other"}]).json()
    finally:
        undo()
    assert set(body["screenings"]) == {"S1", "S2"}
    assert body["screenings"]["S1"]["screening"]["status"] == "listed"


def decide(client, match_id, decision="confirm", reason="Checked the registry entry", role="analyst"):
    return client.post(f"/api/c09/matches/{match_id}/decision", json={"decision": decision, "reason": reason}, headers=who(role))


@pytest.fixture
def pending(client):
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="0.90")], POSSIBLE)})[0])
    try:
        yield check(client).json()["matches"][0]["id"]
    finally:
        undo()


def test_a_decision_writes_one_audit_row_with_who_when_and_why(client, engine, pending):
    before = len(audit_rows(engine))
    r = decide(client, pending, "confirm", "Same company: registry page and address agree")
    assert r.status_code == 200, r.text
    rows = audit_rows(engine)
    assert len(rows) == before + 1, "a decision without an audit row must not exist"
    by, action, detail = rows[-1]
    assert by == "Analyst" and "Confirm match: S1 / cn-x" in action
    assert "Same company: registry page and address agree" in detail and "needs_review -> confirmed_by_person" in detail


def test_if_the_audit_row_cannot_be_written_the_decision_does_not_stand(client, engine, pending, monkeypatch):
    from app import chain

    def broken(*a, **k):
        raise RuntimeError("the chain is down")

    monkeypatch.setattr(chain, "append", broken)
    with pytest.raises(RuntimeError):
        decide(client, pending)
    with Session(engine) as s:
        assert s.get(SupplierMatch, pending).state == "needs_review" and s.get(SupplierMatch, pending).decided_by is None


def test_a_rejection_holds_until_a_person_reopens_it(client, engine, pending):
    assert decide(client, pending, "reject", "Different company, different country").json()["state"] == "rejected"
    # a new check, even with a new dataset version, does not bring it back
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="0.99")], POSSIBLE)})[0])
    try:
        [m] = check(client).json()["matches"]
    finally:
        undo()
    assert m["state"] == "rejected" and m["score"] == "0.99", "state holds; what Credibl says is refreshed"
    assert decide(client, pending, "reopen", "New evidence").json()["state"] == "needs_review"
    actions = [a for _, a, _ in audit_rows(engine)]
    assert "Reject match: S1 / cn-x" in actions and "Reopen match: S1 / cn-x" in actions


def test_the_suppliers_own_screening_updates_while_a_rejection_holds(client, pending):
    undo = use(client_for({"S1": result("S1", {"name": "Some Company"}, [cand("cn-x", score="0.99")], LISTED)})[0])
    try:
        decide(client, pending, "reject", "Different company")
        body = check(client).json()
    finally:
        undo()
    assert body["screenings"]["S1"]["screening"]["status"] == "listed"
    assert body["matches"][0]["state"] == "rejected"


def test_a_reason_is_required(client, pending):
    assert decide(client, pending, "confirm", "").status_code == 422
    assert decide(client, pending, "confirm", "ok").status_code == 422


# ---- a list entry Credibl scored as a possible match for one of its own companies ----
ENT = {"entity_id": "cn-cmoc-group", "name": "CMOC Group Limited", "screening": {**POSSIBLE, "hits": [
    {"list_id": "uk_sanctions_list", "designation_key": "uk_sanctions_list:DPR0127", "match_basis": "name", "match_score": "0.85", "decision": "needs_review", "counts": True}]}}


@pytest.fixture
def entity_stored(client, monkeypatch):
    from app.routers import c09 as router

    monkeypatch.setattr(router, "_entities", lambda session: {"cn-cmoc-group": ENT})


def hit(client, decision="confirm", reason="The UK entry is the same company", role="analyst", key="uk_sanctions_list:DPR0127", entity="cn-cmoc-group"):
    return client.post("/api/c09/hits/decision", json={"entity_id": entity, "designation_key": key, "decision": decision, "reason": reason}, headers=who(role))


def test_a_possible_match_on_a_company_is_decided_by_a_person_with_one_audit_row(client, engine, entity_stored):
    before = len(audit_rows(engine))
    r = hit(client, "reject", "Different company: CMC is a shipping firm")
    assert r.status_code == 200, r.text
    assert r.json()["hit_reviews"][0]["state"] == "rejected"
    rows = audit_rows(engine)
    assert len(rows) == before + 1 and "Reject list entry: cn-cmoc-group / uk_sanctions_list:DPR0127" in rows[-1][1]
    assert "needs_review -> rejected" in rows[-1][2] and "CMC is a shipping firm" in rows[-1][2]


def test_only_a_stored_waiting_entry_can_be_decided(client, entity_stored):
    assert hit(client, key="uk_sanctions_list:NOPE").status_code == 404
    assert hit(client, entity="nobody").status_code == 404


def test_the_roles_for_list_entry_decisions(client, entity_stored):
    for role in ("viewer", "manager"):
        assert hit(client, role=role).status_code == 403
    for role in ("analyst", "steward", "admin"):
        assert hit(client, "reject", role=role).status_code in (200, 409)


# ---- the decision on Credibl's own possible match: role kept, and it lapses when Credibl's hit changes ----
def _stored(monkeypatch, entity, version="c09_entities@2"):
    """What the C-09 answers hold now: the router reads them as `_entities`, the lapse reads the stored envelopes."""
    from app.credibl import c09_lapse
    from app.routers import c09 as router

    monkeypatch.setattr(router, "_entities", lambda session: {entity["entity_id"]: entity})
    monkeypatch.setattr(router, "latest_answers", lambda session, product: [{"data": [entity], "dataset_version": version}])
    monkeypatch.setattr(c09_lapse, "latest_answers", lambda session, product: [{"data": [entity], "dataset_version": version}])


def _lapse(engine):
    from app.credibl.c09_lapse import lapse_hit_reviews

    with Session(engine) as s:
        n = lapse_hit_reviews(s)
        s.commit()
    return n


def _reviews(engine):
    with Session(engine) as s:
        return s.execute(text("SELECT state, decided_by, decided_role, hit_fingerprint FROM hit_review")).all()


def test_a_decision_keeps_who_with_role_and_the_fingerprint_of_credibls_hit(client, engine, monkeypatch):
    _stored(monkeypatch, ENT)
    assert hit(client, "reject", "Different company: CMC is a shipping firm", role="steward").status_code == 200
    (state, by, role, fp), = _reviews(engine)
    assert state == "rejected" and role == "Data Steward" and fp == c09.entity_fingerprint(ENT)
    assert client.get("/api/c09/matches", headers=who("manager")).json()["hit_reviews"][0]["decided_role"] == "Data Steward"


def test_the_decision_stands_when_credibls_hit_is_the_same_even_in_a_new_dataset_version(client, engine, monkeypatch):
    _stored(monkeypatch, ENT)
    hit(client, "reject", "Different company")
    _stored(monkeypatch, ENT, version="c09_entities@3")
    before = len(audit_rows(engine))
    assert _lapse(engine) == 0 and len(_reviews(engine)) == 1 and len(audit_rows(engine)) == before


@pytest.mark.parametrize("change", ["another_entry", "changed_score", "entry_gone"])
def test_the_decision_lapses_to_needs_review_when_credibls_hit_changes_with_one_audit_row(client, engine, monkeypatch, change):
    _stored(monkeypatch, ENT)
    hit(client, "reject", "Different company")
    h0 = ENT["screening"]["hits"][0]
    hits = {"another_entry": [h0, {**h0, "designation_key": "us_csl:999", "list_id": "us_csl"}],
            "changed_score": [{**h0, "match_score": "0.97"}], "entry_gone": []}[change]
    _stored(monkeypatch, {**ENT, "screening": {**ENT["screening"], "hits": hits}}, version="c09_entities@3")
    before = len(audit_rows(engine))
    assert _lapse(engine) == 1
    assert _reviews(engine) == []  # back to Needs review: no decision stands
    rows = audit_rows(engine)
    assert len(rows) == before + 1 and "Lapsed to Needs review: cn-cmoc-group / uk_sanctions_list:DPR0127" in rows[-1][1]
    assert "c09_entities@2 -> c09_entities@3" in rows[-1][2] and "Different company" in rows[-1][2]


def test_a_confirmed_decision_lapses_the_same_way(client, engine, monkeypatch):
    _stored(monkeypatch, ENT)
    hit(client, "confirm", "Same company, the UK entry names its address")
    h0 = ENT["screening"]["hits"][0]
    _stored(monkeypatch, {**ENT, "screening": {**ENT["screening"], "hits": [{**h0, "listed_on": "2026-12-01"}]}})
    assert _lapse(engine) == 1 and _reviews(engine) == []
