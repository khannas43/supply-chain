import logging
from contextlib import asynccontextmanager

import httpx
from fastapi import APIRouter, Depends, FastAPI
from sqlalchemy import text
from sqlalchemy.orm import Session

from .access_rule import require_access
from .config import get_settings
from .db import get_engine
from .auth import guard
from .keycloak_admin import effective_keycloak_admin_mode, log_drift_warning
from .routers import access, actions, alerts, assumptions, auditlog, authconfig, c09, credibl, dataimports, decision, external, master, network, options, overview, people, pipeline, quotes, readiness, reference, reports, review, settings, testreset, workspace, rules, simulation

router = APIRouter(prefix="/api")


@router.get("/health")
def health() -> dict:
    """Liveness only: the process is up. Dependencies are checked separately."""
    return {"status": "ok"}


@router.get("/health/db", dependencies=[Depends(require_access("api"))])
def health_db() -> dict:
    try:
        with get_engine().connect() as conn:
            postgres = conn.execute(text("SELECT split_part(version(), ' ', 2)")).scalar_one()
            postgis = conn.execute(text("SELECT postgis_version()")).scalar_one()
    except Exception as exc:  # report the failure instead of hiding it
        return {"status": "down", "detail": type(exc).__name__}
    return {"status": "ok", "postgres": postgres, "postgis": postgis}


@router.get("/health/keycloak")
def health_keycloak() -> dict:
    """Reports whether the configured realm is reachable. Not required for the API to run."""
    s = get_settings()
    url = f"{s.keycloak_internal_url}/realms/{s.keycloak_realm}/.well-known/openid-configuration"
    try:
        r = httpx.get(url, timeout=3.0)
    except httpx.HTTPError as exc:
        return {"status": "unreachable", "detail": type(exc).__name__, "url": url}
    if r.status_code == 404:
        return {"status": "realm_missing", "realm": s.keycloak_realm, "url": url}
    if r.status_code != 200:
        return {"status": "error", "http_status": r.status_code, "url": url}
    return {"status": "ok", "issuer": r.json().get("issuer"), "expected_issuer": s.keycloak_issuer}


@asynccontextmanager
async def lifespan(app: FastAPI):
    if effective_keycloak_admin_mode() != "off":
        try:
            with Session(get_engine()) as session:
                log_drift_warning(session)
        except Exception as exc:
            logging.getLogger(__name__).warning("Keycloak drift check skipped: %s", type(exc).__name__)
    from .credibl.seed_samples import ingest_on_start
    ingest_on_start()
    yield


app = FastAPI(
    title="Supply Chain Risk API",
    version="0.0.1",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    dependencies=[Depends(guard)],
    lifespan=lifespan,
)
app.include_router(router)
app.include_router(alerts.router)
app.include_router(network.router)
app.include_router(overview.router)
app.include_router(assumptions.router)
app.include_router(options.router)
app.include_router(actions.router)
app.include_router(pipeline.router)
app.include_router(rules.router)
app.include_router(dataimports.router)
app.include_router(reference.router)
app.include_router(simulation.router)
app.include_router(authconfig.router)
app.include_router(people.router)
app.include_router(external.router)
app.include_router(credibl.router)
app.include_router(c09.router)
app.include_router(reports.router)
app.include_router(workspace.router)
app.include_router(decision.router)
app.include_router(settings.router)
app.include_router(quotes.router)
app.include_router(readiness.router)
app.include_router(master.router)
app.include_router(review.router)
app.include_router(auditlog.router)
app.include_router(access.router)
app.include_router(testreset.router)
