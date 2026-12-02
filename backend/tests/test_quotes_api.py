"""Quotes: the original file, the row results, the load log, and shared visibility."""

import base64
import hashlib

QUOTE = {"priceUsdPerT": 40000, "freightUsd": 60000, "tariffPct": 0, "leadWeeks": 8, "quotedOn": "2026-11-20"}


def who(role, id_=None, name=None):
    return {"X-Actor-Id": id_ or f"u-{role}", "X-Actor-Name": name or role.title(), "X-Actor-Role": role}


ANALYST, MANAGER, VIEWER = (who(r) for r in ("analyst", "manager", "viewer"))


def commit(client, headers=ANALYST, **over):
    body = {
        "fileName": "quotes.csv",
        "text": "supplier,price_usd_per_t\nArdenne,40000\n",
        "rows": [
            {"line": 2, "raw": {"supplier": "Ardenne"}, "status": "accepted", "messages": [], "supplierId": "A", "quote": QUOTE},
            {"line": 3, "raw": {"supplier": "Nobody"}, "status": "rejected", "messages": ["Supplier “Nobody” is not in the registry or Supplier Master."], "candidates": []},
        ],
    }
    body.update(over)
    return client.post("/api/quotes/commit", json=body, headers=headers)


def test_a_commit_stores_the_file_the_rows_and_the_log(client):
    saved = commit(client)
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["log"] == [{
        "at": body["log"][0]["at"], "by": "Analyst", "file": "quotes.csv", "accepted": 1, "rejected": 1,
    }]
    assert body["quotes"]["A"]["priceUsdPerT"] == 40000
    assert body["meta"]["A"]["file"] == "quotes.csv" and body["meta"]["A"]["by"] == "Analyst"
    stored = client.get(f"/api/quotes/files/{body['fileId']}", headers=VIEWER).json()
    assert stored["accepted"] == 1 and stored["rejected"] == 1
    assert stored["rows"][1]["status"] == "rejected" and stored["rows"][0]["supplierId"] == "A"
    content = client.get(f"/api/quotes/files/{body['fileId']}/content", headers=ANALYST)
    assert content.text == "supplier,price_usd_per_t\nArdenne,40000\n"
    assert content.headers["x-content-sha256"] == hashlib.sha256(content.content).hexdigest()


def test_an_xlsx_upload_is_kept_byte_for_byte(client):
    raw = b"PK\x03\x04not-really-a-workbook"
    saved = commit(client, fileName="book.xlsx", text=None, contentBase64=base64.b64encode(raw).decode())
    assert saved.status_code == 200, saved.text
    content = client.get(f"/api/quotes/files/{saved.json()['fileId']}/content", headers=ANALYST)
    assert content.content == raw
    assert content.headers["content-type"].startswith("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


def test_two_users_see_the_same_quotes_and_a_removal(client):
    assert commit(client).status_code == 200
    other = who("steward", "u-steward-b", "Data Steward")
    assert client.get("/api/quotes", headers=other).json()["quotes"]["A"]["priceUsdPerT"] == 40000
    removed = client.post("/api/quotes/remove", json={"id": "A"}, headers=other)
    assert removed.status_code == 200
    entry = removed.json()["log"][0]
    assert entry["file"] == "–" and entry["note"] == "Removed the quote for A; price falls back to the indicative reference"
    assert client.get("/api/quotes", headers=ANALYST).json()["quotes"]["A"] is None


def test_roles_without_import_or_config_edit_cannot_load_quotes(client):
    assert commit(client, headers=VIEWER).status_code == 403
    assert commit(client, headers=MANAGER).status_code == 403
    assert client.post("/api/quotes/commit", json={}).status_code == 401
    assert client.get("/api/quotes").status_code == 401


def test_a_bad_quote_row_is_rejected(client):
    refused = commit(client, rows=[{"line": 2, "raw": {"supplier": "A"}, "status": "accepted", "supplierId": "A", "quote": {**QUOTE, "priceUsdPerT": -1}}])
    assert refused.status_code == 422
    assert client.get("/api/quotes", headers=ANALYST).json()["version"] == 0


def test_reset_clears_quotes_and_logs_the_same_note(client):
    commit(client)
    reset = client.post("/api/quotes/reset", headers=who("admin"))
    assert reset.status_code == 200
    assert reset.json()["quotes"] == {} and reset.json()["log"][0]["note"] == "Reset to the preloaded representative sample"
