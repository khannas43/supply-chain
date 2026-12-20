"""Access rule on every data route: matrix, refusals, audit, and wheat-only isolation."""

import pytest
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AppUser, Customer, CustomerCommodity
from tests.identities import who

ADMIN = who("admin", "platform.admin", "Platform Admin")
ANALYST = who("analyst", "risk.analyst.a", "Risk Analyst A")

# Handwritten. Do not replace this table with a loop over SCREEN_VIEW or check_access.
# Roles per channel: screen and api -> viewer, analyst, manager, steward, admin;
# export and alert -> analyst, manager, steward, admin (not viewer).
EXPECTED = {
    ('viewer', 'pilot', 'tungsten', 'screen', True): (True, 'Executive Viewer at Pilot client, entitled to tungsten.'),
    ('viewer', 'pilot', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'tungsten', 'export', True): (False, 'Executive Viewer cannot export a decision pack.'),
    ('viewer', 'pilot', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'tungsten', 'alert', True): (False, 'Executive Viewer cannot receive a watchlist notification.'),
    ('viewer', 'pilot', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'tungsten', 'api', True): (True, 'Executive Viewer at Pilot client, entitled to tungsten.'),
    ('viewer', 'pilot', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'wheat', 'screen', True): (False, 'Pilot client is not entitled to wheat.'),
    ('viewer', 'pilot', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'wheat', 'export', True): (False, 'Pilot client is not entitled to wheat.'),
    ('viewer', 'pilot', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'wheat', 'alert', True): (False, 'Pilot client is not entitled to wheat.'),
    ('viewer', 'pilot', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('viewer', 'pilot', 'wheat', 'api', True): (False, 'Pilot client is not entitled to wheat.'),
    ('viewer', 'pilot', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'tungsten', 'screen', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('viewer', 'grain-co', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'tungsten', 'export', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('viewer', 'grain-co', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'tungsten', 'alert', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('viewer', 'grain-co', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'tungsten', 'api', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('viewer', 'grain-co', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'wheat', 'screen', True): (True, 'Executive Viewer at Grain Co, entitled to wheat.'),
    ('viewer', 'grain-co', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'wheat', 'export', True): (False, 'Executive Viewer cannot export a decision pack.'),
    ('viewer', 'grain-co', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'wheat', 'alert', True): (False, 'Executive Viewer cannot receive a watchlist notification.'),
    ('viewer', 'grain-co', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('viewer', 'grain-co', 'wheat', 'api', True): (True, 'Executive Viewer at Grain Co, entitled to wheat.'),
    ('viewer', 'grain-co', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'tungsten', 'screen', True): (True, 'Risk Analyst at Pilot client, entitled to tungsten.'),
    ('analyst', 'pilot', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'tungsten', 'export', True): (True, 'Risk Analyst at Pilot client, entitled to tungsten.'),
    ('analyst', 'pilot', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'tungsten', 'alert', True): (True, 'Risk Analyst at Pilot client, entitled to tungsten.'),
    ('analyst', 'pilot', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'tungsten', 'api', True): (True, 'Risk Analyst at Pilot client, entitled to tungsten.'),
    ('analyst', 'pilot', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'wheat', 'screen', True): (False, 'Pilot client is not entitled to wheat.'),
    ('analyst', 'pilot', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'wheat', 'export', True): (False, 'Pilot client is not entitled to wheat.'),
    ('analyst', 'pilot', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'wheat', 'alert', True): (False, 'Pilot client is not entitled to wheat.'),
    ('analyst', 'pilot', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('analyst', 'pilot', 'wheat', 'api', True): (False, 'Pilot client is not entitled to wheat.'),
    ('analyst', 'pilot', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'tungsten', 'screen', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('analyst', 'grain-co', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'tungsten', 'export', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('analyst', 'grain-co', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'tungsten', 'alert', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('analyst', 'grain-co', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'tungsten', 'api', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('analyst', 'grain-co', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'wheat', 'screen', True): (True, 'Risk Analyst at Grain Co, entitled to wheat.'),
    ('analyst', 'grain-co', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'wheat', 'export', True): (True, 'Risk Analyst at Grain Co, entitled to wheat.'),
    ('analyst', 'grain-co', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'wheat', 'alert', True): (True, 'Risk Analyst at Grain Co, entitled to wheat.'),
    ('analyst', 'grain-co', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('analyst', 'grain-co', 'wheat', 'api', True): (True, 'Risk Analyst at Grain Co, entitled to wheat.'),
    ('analyst', 'grain-co', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'tungsten', 'screen', True): (True, 'Procurement Manager at Pilot client, entitled to tungsten.'),
    ('manager', 'pilot', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'tungsten', 'export', True): (True, 'Procurement Manager at Pilot client, entitled to tungsten.'),
    ('manager', 'pilot', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'tungsten', 'alert', True): (True, 'Procurement Manager at Pilot client, entitled to tungsten.'),
    ('manager', 'pilot', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'tungsten', 'api', True): (True, 'Procurement Manager at Pilot client, entitled to tungsten.'),
    ('manager', 'pilot', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'wheat', 'screen', True): (False, 'Pilot client is not entitled to wheat.'),
    ('manager', 'pilot', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'wheat', 'export', True): (False, 'Pilot client is not entitled to wheat.'),
    ('manager', 'pilot', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'wheat', 'alert', True): (False, 'Pilot client is not entitled to wheat.'),
    ('manager', 'pilot', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('manager', 'pilot', 'wheat', 'api', True): (False, 'Pilot client is not entitled to wheat.'),
    ('manager', 'pilot', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'tungsten', 'screen', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('manager', 'grain-co', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'tungsten', 'export', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('manager', 'grain-co', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'tungsten', 'alert', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('manager', 'grain-co', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'tungsten', 'api', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('manager', 'grain-co', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'wheat', 'screen', True): (True, 'Procurement Manager at Grain Co, entitled to wheat.'),
    ('manager', 'grain-co', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'wheat', 'export', True): (True, 'Procurement Manager at Grain Co, entitled to wheat.'),
    ('manager', 'grain-co', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'wheat', 'alert', True): (True, 'Procurement Manager at Grain Co, entitled to wheat.'),
    ('manager', 'grain-co', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('manager', 'grain-co', 'wheat', 'api', True): (True, 'Procurement Manager at Grain Co, entitled to wheat.'),
    ('manager', 'grain-co', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'tungsten', 'screen', True): (True, 'Data Steward at Pilot client, entitled to tungsten.'),
    ('steward', 'pilot', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'tungsten', 'export', True): (True, 'Data Steward at Pilot client, entitled to tungsten.'),
    ('steward', 'pilot', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'tungsten', 'alert', True): (True, 'Data Steward at Pilot client, entitled to tungsten.'),
    ('steward', 'pilot', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'tungsten', 'api', True): (True, 'Data Steward at Pilot client, entitled to tungsten.'),
    ('steward', 'pilot', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'wheat', 'screen', True): (False, 'Pilot client is not entitled to wheat.'),
    ('steward', 'pilot', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'wheat', 'export', True): (False, 'Pilot client is not entitled to wheat.'),
    ('steward', 'pilot', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'wheat', 'alert', True): (False, 'Pilot client is not entitled to wheat.'),
    ('steward', 'pilot', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('steward', 'pilot', 'wheat', 'api', True): (False, 'Pilot client is not entitled to wheat.'),
    ('steward', 'pilot', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'tungsten', 'screen', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('steward', 'grain-co', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'tungsten', 'export', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('steward', 'grain-co', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'tungsten', 'alert', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('steward', 'grain-co', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'tungsten', 'api', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('steward', 'grain-co', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'wheat', 'screen', True): (True, 'Data Steward at Grain Co, entitled to wheat.'),
    ('steward', 'grain-co', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'wheat', 'export', True): (True, 'Data Steward at Grain Co, entitled to wheat.'),
    ('steward', 'grain-co', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'wheat', 'alert', True): (True, 'Data Steward at Grain Co, entitled to wheat.'),
    ('steward', 'grain-co', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('steward', 'grain-co', 'wheat', 'api', True): (True, 'Data Steward at Grain Co, entitled to wheat.'),
    ('steward', 'grain-co', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'tungsten', 'screen', True): (True, 'Platform Admin at Pilot client, entitled to tungsten.'),
    ('admin', 'pilot', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'tungsten', 'export', True): (True, 'Platform Admin at Pilot client, entitled to tungsten.'),
    ('admin', 'pilot', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'tungsten', 'alert', True): (True, 'Platform Admin at Pilot client, entitled to tungsten.'),
    ('admin', 'pilot', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'tungsten', 'api', True): (True, 'Platform Admin at Pilot client, entitled to tungsten.'),
    ('admin', 'pilot', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'wheat', 'screen', True): (False, 'Pilot client is not entitled to wheat.'),
    ('admin', 'pilot', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'wheat', 'export', True): (False, 'Pilot client is not entitled to wheat.'),
    ('admin', 'pilot', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'wheat', 'alert', True): (False, 'Pilot client is not entitled to wheat.'),
    ('admin', 'pilot', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('admin', 'pilot', 'wheat', 'api', True): (False, 'Pilot client is not entitled to wheat.'),
    ('admin', 'pilot', 'wheat', 'api', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'tungsten', 'screen', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('admin', 'grain-co', 'tungsten', 'screen', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'tungsten', 'export', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('admin', 'grain-co', 'tungsten', 'export', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'tungsten', 'alert', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('admin', 'grain-co', 'tungsten', 'alert', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'tungsten', 'api', True): (False, 'Grain Co is not entitled to tungsten.'),
    ('admin', 'grain-co', 'tungsten', 'api', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'wheat', 'screen', True): (True, 'Platform Admin at Grain Co, entitled to wheat.'),
    ('admin', 'grain-co', 'wheat', 'screen', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'wheat', 'export', True): (True, 'Platform Admin at Grain Co, entitled to wheat.'),
    ('admin', 'grain-co', 'wheat', 'export', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'wheat', 'alert', True): (True, 'Platform Admin at Grain Co, entitled to wheat.'),
    ('admin', 'grain-co', 'wheat', 'alert', False): (False, 'The account is disabled.'),
    ('admin', 'grain-co', 'wheat', 'api', True): (True, 'Platform Admin at Grain Co, entitled to wheat.'),
    ('admin', 'grain-co', 'wheat', 'api', False): (False, 'The account is disabled.'),
}


ROLES = ("viewer", "analyst", "manager", "steward", "admin")
CUSTOMERS = (("pilot", "Pilot client", "tungsten"), ("grain-co", "Grain Co", "wheat"))
CHANNELS = ("screen", "export", "alert", "api")
COMMODITIES = ("tungsten", "wheat")


def username(role, customer_id, active):
    return f"mx.{role}.{customer_id}.{'on' if active else 'off'}"


def display(role, customer_id, active):
    return f"Mx {role} {customer_id} {'on' if active else 'off'}"


@pytest.fixture
def probe_on(monkeypatch):
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def plant_matrix(engine):
    with Session(engine) as session:
        if session.get(Customer, "grain-co") is None:
            session.add(Customer(id="grain-co", name="Grain Co"))
            session.add(CustomerCommodity(customer_id="grain-co", commodity="wheat"))
        for role in ROLES:
            for customer_id, _name, _entitled in CUSTOMERS:
                for active in (True, False):
                    uid = username(role, customer_id, active)
                    if session.get(AppUser, uid) is None:
                        session.add(AppUser(
                            username=uid, name=display(role, customer_id, active),
                            role=role, customer_id=customer_id, scope=None, active=active,
                        ))
        session.commit()


def plant_wheat_admin(engine):
    with Session(engine) as session:
        if session.get(Customer, "grain-co") is None:
            session.add(Customer(id="grain-co", name="Grain Co"))
            session.add(CustomerCommodity(customer_id="grain-co", commodity="wheat"))
        if session.get(AppUser, "wheat.admin") is None:
            session.add(AppUser(
                username="wheat.admin", name="Wheat Admin", role="admin",
                customer_id="grain-co", scope=None, active=True,
            ))
        session.commit()


def probe(client, uid, name, role, commodity, channel):
    return client.get(
        "/api/test/access-probe",
        params={"commodity": commodity, "channel": channel},
        headers={"X-Actor-Id": uid, "X-Actor-Name": name, "X-Actor-Role": role},
    )


def refused_rows(client):
    body = client.get("/api/audit/log", params={"area": "Access", "text": "Refused"}, headers=ANALYST).json()
    return [row for row in body["rows"] if str(row["action"]).startswith("Refused:")]


# Every gated data route, with the channel applied to it. Wheat-only users must get 403 on each
# when the request carries no commodity (default tungsten).
TUNGSTEN_ROUTES = (
    ("GET", "/api/settings", None),
    ("PUT", "/api/settings", {}),
    ("GET", "/api/quotes", None),
    ("PUT", "/api/quotes", {"quotes": {}, "meta": {}, "log": []}),
    ("POST", "/api/quotes/commit", {}),
    ("POST", "/api/quotes/remove", {"id": "A"}),
    ("POST", "/api/quotes/reset", {}),
    ("GET", "/api/quotes/files", None),
    ("GET", "/api/quotes/files/1", None),
    ("GET", "/api/quotes/files/1/content", None),
    ("GET", "/api/decision", None),
    ("PUT", "/api/decision/draft", {}),
    ("POST", "/api/decision/submit", {}),
    ("POST", "/api/decision/review", {"outcome": "confirmed"}),
    ("POST", "/api/decision/issue", {"data": {}}),
    ("POST", "/api/decision/reset", {}),
    ("GET", "/api/readiness", None),
    ("PUT", "/api/readiness", {"items": [], "log": []}),
    ("GET", "/api/master", None),
    ("PUT", "/api/master", {"records": {}}),
    ("GET", "/api/review", None),
    ("PUT", "/api/review", {"items": []}),
    ("GET", "/api/audit/log", None),
    ("GET", "/api/audit/verify", None),
    ("GET", "/api/audit.csv", None),
    ("POST", "/api/audit", {"area": "Access", "action": "x"}),
    ("GET", "/api/access", None),
    ("GET", "/api/sources", None),
    ("GET", "/api/runs", None),
    ("GET", "/api/quarantine", None),
    ("POST", "/api/quarantine/Q-0031/replay", {"correction": "x"}),
    ("GET", "/api/dead-letter", None),
    ("GET", "/api/pipeline/queue", None),
    ("POST", "/api/sources/src-policy/enabled", {"enabled": False}),
    ("GET", "/api/external-data", None),
    ("GET", "/api/evidence/EV-AL-T-003/raw", None),
    ("GET", "/api/credibl/health", None),
    ("GET", "/api/credibl/answers/c02", None),
    ("GET", "/api/credibl/figures?product=c02", None),
)


def test_matrix_matches_the_handwritten_table(client, seeded, probe_on):
    plant_matrix(seeded)
    for role, customer_id, commodity, channel, active in EXPECTED:
        uid = username(role, customer_id, active)
        name = display(role, customer_id, active)
        allowed, reason = EXPECTED[(role, customer_id, commodity, channel, active)]
        response = probe(client, uid, name, role, commodity, channel)
        if allowed:
            assert response.status_code == 200, (role, customer_id, commodity, channel, active, response.text)
        else:
            assert response.status_code == 403, (role, customer_id, commodity, channel, active, response.text)
            assert response.json()["detail"] == reason


def test_an_unlisted_user_is_refused(client, probe_on):
    before = len(refused_rows(client))
    response = probe(client, "ghost", "Ghost", "analyst", "tungsten", "api")
    assert response.status_code == 403 and response.json()["detail"] == "Unknown user."
    rows = refused_rows(client)
    assert len(rows) == before + 1
    row = rows[0]
    assert row["area"] == "Access" and row["action"] == "Refused: read the data through the api"
    assert row["detail"] == "ghost, tungsten: Unknown user." and row["by"] == "Ghost"


def test_scope_header_is_ignored_in_favour_of_the_database(client, probe_on):
    headers = {
        **ADMIN,
        "X-Actor-Scope": "wheat",
    }
    response = client.get("/api/test/access-probe", params={"commodity": "tungsten", "channel": "api"}, headers=headers)
    assert response.status_code == 200, response.text


def test_a_refusal_writes_exactly_one_audit_event_that_survives_the_failed_request(client, probe_on):
    before = refused_rows(client)
    response = probe(client, "executive.viewer", "Executive Viewer", "viewer", "tungsten", "export")
    assert response.status_code == 403
    assert response.json()["detail"] == "Executive Viewer cannot export a decision pack."
    rows = refused_rows(client)
    assert len(rows) == len(before) + 1
    row = rows[0]
    assert row["area"] == "Access" and row["action"] == "Refused: export a decision pack"
    assert row["detail"] == "executive.viewer, tungsten: Executive Viewer cannot export a decision pack."
    assert row["by"] == "Executive Viewer"
    later = client.get("/api/audit/log", params={"area": "Access", "text": "Refused: export a decision pack"}, headers=ANALYST)
    assert later.status_code == 200
    assert any(r["id"] == row["id"] for r in later.json()["rows"])


def test_a_success_writes_no_access_refusal(client, probe_on):
    before = len(refused_rows(client))
    response = probe(client, "platform.admin", "Platform Admin", "admin", "tungsten", "api")
    assert response.status_code == 200, response.text
    assert len(refused_rows(client)) == before


def test_a_request_with_no_sign_in_is_401_and_writes_nothing(client, probe_on):
    before = len(refused_rows(client))
    response = client.get("/api/test/access-probe", params={"commodity": "tungsten", "channel": "api"})
    assert response.status_code == 401
    assert len(refused_rows(client)) == before


def test_access_check_agrees_with_the_dependency_and_writes_nothing(client, seeded, probe_on):
    plant_matrix(seeded)
    samples = (
        ("viewer", "pilot", "tungsten", "api", True),
        ("viewer", "pilot", "tungsten", "export", True),
        ("admin", "grain-co", "tungsten", "api", True),
        ("analyst", "pilot", "wheat", "screen", True),
        ("steward", "grain-co", "wheat", "alert", False),
    )
    before = len(refused_rows(client))
    answers = {}
    for role, customer_id, commodity, channel, active in samples:
        uid = username(role, customer_id, active)
        allowed, reason = EXPECTED[(role, customer_id, commodity, channel, active)]
        checked = client.get(
            "/api/access/check",
            params={"user": uid, "commodity": commodity, "channel": channel},
            headers=ADMIN,
        )
        assert checked.status_code == 200, checked.text
        assert checked.json() == {"allowed": allowed, "reason": reason}
        answers[(role, customer_id, commodity, channel, active)] = (allowed, reason)
    assert len(refused_rows(client)) == before
    for role, customer_id, commodity, channel, active in samples:
        uid = username(role, customer_id, active)
        name = display(role, customer_id, active)
        allowed, reason = answers[(role, customer_id, commodity, channel, active)]
        probed = probe(client, uid, name, role, commodity, channel)
        if allowed:
            assert probed.status_code == 200
        else:
            assert probed.status_code == 403 and probed.json()["detail"] == reason


def test_a_wheat_only_user_cannot_read_any_tungsten_route(client, seeded):
    plant_wheat_admin(seeded)
    headers = who("admin", "wheat.admin", "Wheat Admin")
    for method, path, body in TUNGSTEN_ROUTES:
        kwargs = {"headers": headers}
        if body is not None:
            kwargs["json"] = body
        response = client.request(method, path, **kwargs)
        assert response.status_code == 403, (method, path, response.status_code, response.text)
        assert "tungsten" in response.json()["detail"]
