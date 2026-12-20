"""An issued pack keeps the Credibl versions it was issued with after a newer answer is stored."""
from datetime import timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.credibl.seed_samples import ingest_replay_samples
from app.models import CreditblResponse
from tests.identities import who
from tests.test_workspace import ready

ANALYST = who("analyst")
STEWARD = who("steward")
C = "/v1/commodities/tungsten"


def seed(engine):
    with Session(engine) as s:
        ingest_replay_samples(s, Settings(credibl_mode="replay", auth_mode="dev"))


def test_issued_pack_keeps_credibl_versions_after_a_newer_answer(seeded, client):
    seed(seeded)
    ready(client)
    other = who("manager", "procurement.manager", "Procurement Manager")
    client.post("/api/decision/review", json={"outcome": "confirmed"}, headers=other)
    stamp = [
        {"product": "C-07", "dataset": "c07_risk_scores@1", "fetchedAt": "2026-11-09T09:00:00+00:00", "methodology": "c07.1"},
        {"product": "C-02", "dataset": "c02_country_supply@1", "fetchedAt": "2026-11-09T09:00:00+00:00"},
    ]
    r = client.post("/api/decision/issue", json={"data": {"crediblVersions": stamp, "ranked": []}}, headers=ANALYST)
    assert r.status_code == 201, r.text
    assert r.json()["packs"][0]["data"]["crediblVersions"] == stamp

    with Session(seeded) as s:
        old = s.scalars(
            select(CreditblResponse)
            .where(CreditblResponse.product == "c07", CreditblResponse.path == f"{C}/scores/countries")
            .order_by(CreditblResponse.fetched_at.desc())
        ).first()
        assert old is not None
        s.add(
            CreditblResponse(
                source_id=old.source_id,
                product=old.product,
                path=old.path,
                params=old.params,
                params_key=old.params_key,
                read_id=uuid4().hex,
                page=1,
                dataset_version="c07_risk_scores@99",
                methodology_version=old.methodology_version,
                checksum=old.checksum,
                status_code=old.status_code,
                mode=old.mode,
                ingestion_id=old.ingestion_id,
                fetched_at=old.fetched_at + timedelta(days=1),
                last_checked_at=old.last_checked_at,
                stale=False,
                degraded=False,
            )
        )
        s.commit()

    packs = client.get("/api/decision", headers=ANALYST).json()["packs"]
    assert packs[0]["data"]["crediblVersions"] == stamp
    live = client.get("/api/credibl/answers", params={"product": "c07", "path": f"{C}/scores/countries"}, headers=STEWARD)
    assert live.status_code == 200, live.text
    assert live.json()["dataset_version"] == "c07_risk_scores@99"
