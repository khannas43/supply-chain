"""Builds the client for the configured mode. No request is sent here, and http mode refuses to start without its address and secret."""

import httpx

from ..config import Settings, get_settings
from . import redact
from .auth import TokenProvider
from .client import CreditblClient
from .errors import ConfigError
from .replay import REPLAY_HEADER_NOTE, ReplayTransport, load_matches, load_mock, load_saved
from .transport import Requester

MODES = ("off", "mock", "replay", "http")
REPLAY_BASE = "http://credibl-replay.invalid"
MOCK_BASE = "http://credibl-mock.invalid"


def file_reader(path: str):
    """A function that reads the secret file each time it is called. A missing or empty file gives None, so the secret in use is kept."""
    def read() -> str | None:
        try:
            with open(path, encoding="utf-8") as f:
                return f.read().strip() or None
        except FileNotFoundError:
            return None
    return read


def get_client(settings: Settings | None = None, *, sleep=None) -> CreditblClient | None:
    s = settings or get_settings()
    mode = s.credibl_mode
    if mode not in MODES:
        raise ConfigError(f"CREDIBL_MODE must be one of {', '.join(MODES)}, not {mode!r}")
    if mode == "off":
        return None
    kw = {} if sleep is None else {"sleep": sleep}
    if mode in ("mock", "replay"):
        answers, token = load_mock() if mode == "mock" else load_saved(s.credibl_samples_dir or None)
        base = MOCK_BASE if mode == "mock" else REPLAY_BASE
        req = Requester(httpx.Client(transport=ReplayTransport(answers, token, load_matches(s.credibl_samples_dir or None) if mode == "replay" else None)), **kw)
        tokens = TokenProvider(req, base + "/oauth/token", "replay", "replay-not-a-secret", auth=s.credibl_token_auth)
        # mock answers are invented (simulated); replay answers are the data supplier's saved samples (sample): never live
        return CreditblClient(base, req, tokens, mode="simulated" if mode == "mock" else "sample", derive_etag=True,
                              header_note=REPLAY_HEADER_NOTE if mode == "replay" else "ETag derived from the checksum and Date left empty: invented answers carry no headers.")
    secret_source = file_reader(s.credibl_client_secret_file) if s.credibl_client_secret_file else None
    secret = s.credibl_client_secret or ((secret_source() if secret_source else "") or "")
    missing = [n for n, v in (("CREDIBL_BASE_URL", s.credibl_base_url), ("CREDIBL_CLIENT_ID", s.credibl_client_id), ("CREDIBL_CLIENT_SECRET", secret)) if not v]
    if missing:
        raise ConfigError(f"CREDIBL_MODE=http needs {', '.join(missing)}; no request was sent")
    redact.register(secret)
    base = s.credibl_base_url.rstrip("/")
    req = Requester(httpx.Client(timeout=s.credibl_timeout_seconds), **kw)
    tokens = TokenProvider(req, s.credibl_token_url or base + "/oauth/token", s.credibl_client_id, secret, auth=s.credibl_token_auth, secret_source=secret_source)
    return CreditblClient(base, req, tokens, mode="live")
