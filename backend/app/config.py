from functools import lru_cache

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

    # Credibl: "off" (default), "mock" (replays seed/credibl_mock.json, labelled simulated) or "http" (the real API).
    # The endpoint paths and payload shape are assumptions until Credibl sends its specification.
    credibl_mode: str = "off"
    credibl_base_url: str = ""
    credibl_token_url: str = ""
    credibl_client_id: str = ""
    credibl_client_secret: str = ""
    credibl_api_key: str = ""
    credibl_poll_minutes: int = 60
    credibl_timeout_seconds: float = 30.0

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
