from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    # "dev": the caller's identity is read from X-Actor-* headers. For local development only;
    # it must never face a network. "keycloak": every request needs a valid access token.
    auth_mode: str = "dev"
    keycloak_client_id: str = "supplychain-web"  # the public client the browser logs in with
    keycloak_audience: str = "supplychain-api"  # the audience tokens must carry for this API
    jwks_cache_seconds: int = 300

    # Where preserved original payloads live. A Docker volume today; the EvidenceStore interface
    # lets an S3-compatible store replace it without touching the pipeline.
    evidence_dir: str = "/data/evidence"
    worker_poll_seconds: float = 1.0
    worker_max_attempts: int = 3

    # Credibl (the data supplier). CREDIBL_MODE is one of:
    #   off     (default) nothing is fetched and no Credibl source is shown
    #   mock    a few invented answers in the real shape, labelled simulated
    #   replay  the saved sample answers served through the same client code, labelled sample
    #   http    the real API (needs the base address, client id and secret; no request is sent without them)
    credibl_mode: str = "off"
    # Which Credibl account http mode talks to: sandbox (default) or production. It only changes the data label (Sandbox / Production).
    # Production opens after UAT sign-off. Anything else is read as sandbox, never as production.
    credibl_environment: str = "sandbox"
    # Credibl asked for C-07 bands only (23 Dec). Numeric scores stay off for every role until a display licence is confirmed.
    c07_show_numbers: bool = False
    credibl_base_url: str = ""

    @field_validator("credibl_environment", mode="before")
    @classmethod
    def _environment(cls, v):
        v = str(v or "").strip().lower()
        return v if v in ("sandbox", "production") else "sandbox"

    credibl_token_url: str = ""  # empty: <base address>/oauth/token
    credibl_client_id: str = ""
    credibl_client_secret: str = ""
    credibl_client_secret_file: str = ""  # a file holding the secret; read again at each token request, so a swapped secret is picked up with no restart
    credibl_token_auth: str = "form"  # how the client id and secret are sent: form body or basic
    credibl_timeout_seconds: float = 30.0
    credibl_samples_dir: str = ""  # empty: backend/seed/credibl-samples (copied from docs/ by scripts/sync-credibl-backend-samples.sh)
    # Per product: an on/off switch (every product is off by default) and how often to poll, in minutes.
    # Until the supplier states its refresh periods: health and the other data products daily, C-01 reference data weekly.
    credibl_health_enabled: bool = False
    credibl_health_minutes: int = 1440
    credibl_c01_enabled: bool = False
    credibl_c01_minutes: int = 10080
    credibl_c02_enabled: bool = False
    credibl_c02_minutes: int = 1440
    credibl_c03_enabled: bool = False
    credibl_c03_minutes: int = 1440
    credibl_c04_enabled: bool = False
    credibl_c04_minutes: int = 1440
    credibl_c05_enabled: bool = False
    credibl_c05_minutes: int = 1440
    credibl_c07_enabled: bool = False
    credibl_c07_minutes: int = 1440
    credibl_c09_enabled: bool = False
    credibl_c09_minutes: int = 1440
    credibl_c08_enabled: bool = False
    credibl_c08_minutes: int = 1440
    credibl_c11_enabled: bool = False
    credibl_c11_minutes: int = 1440
    credibl_c12_enabled: bool = False
    credibl_c12_minutes: int = 1440
    # When true, the API ingests saved replay answers at start (dev and the gate). Tests leave this off.
    credibl_seed_on_start: bool = False

    database_url: str = "postgresql+psycopg://supplychain:change-me@db:5432/supplychain"
    # POST /api/test/reset exists only when this is on. It is for the browser suites, never a deployment.
    test_endpoints: bool = False

    # Keycloak runs outside this stack (existing `citizen` instance, reached through a port-forward).
    # The API fetches keys from the internal URL; the issuer is the URL browsers use, so they can differ.
    keycloak_internal_url: str = "http://host.docker.internal:8180"
    keycloak_realm: str = "supplychain"
    keycloak_issuer: str = "http://localhost:8180/realms/supplychain"

    # "off": access writes touch the database only (default in dev). "http": sync users through Keycloak.
    keycloak_admin_mode: str = ""
    keycloak_admin_client_id: str = "supplychain-admin"
    keycloak_admin_client_secret: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
