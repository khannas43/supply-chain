"""First live Credibl call helpers. Refuses before any request when http credentials are missing."""

from ..config import Settings
from .errors import ConfigError


def refuse_if_unready(settings: Settings) -> None:
    if settings.credibl_mode != "http":
        raise ConfigError("CREDIBL_MODE=http is required for the first live call; no request was sent")
    missing = [n for n, v in (("CREDIBL_BASE_URL", settings.credibl_base_url), ("CREDIBL_CLIENT_ID", settings.credibl_client_id), ("CREDIBL_CLIENT_SECRET", settings.credibl_client_secret)) if not v]
    if missing:
        raise ConfigError(f"CREDIBL_MODE=http needs {', '.join(missing)}; no request was sent")
