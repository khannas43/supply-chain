"""The first-live-call refuses without credentials and sends nothing."""

import pytest

from app.config import Settings
from app.credibl.errors import ConfigError
from app.credibl.first_live import refuse_if_unready


def test_first_live_refuses_without_credentials_and_sends_nothing():
    with pytest.raises(ConfigError, match="no request was sent"):
        refuse_if_unready(Settings(credibl_mode="http"))
    with pytest.raises(ConfigError, match="CREDIBL_CLIENT_SECRET"):
        refuse_if_unready(Settings(credibl_mode="http", credibl_base_url="https://x", credibl_client_id="i"))
    refuse_if_unready(Settings(credibl_mode="http", credibl_base_url="https://x", credibl_client_id="i", credibl_client_secret="s"))


def test_first_live_refuses_when_mode_is_not_http():
    with pytest.raises(ConfigError, match="no request was sent"):
        refuse_if_unready(Settings(credibl_mode="replay"))


def test_first_live_kit_includes_convert_and_country_cn():
    from datetime import UTC, datetime
    from pathlib import Path
    from app.credibl.products import BY_KEY, C, live_plan
    now = datetime(2026, 11, 9, 9, 0, tzinfo=UTC)
    assert any(r.path == f"{C}/convert" for r in live_plan(BY_KEY["c01"], now=now))
    assert any(r.path == f"{C}/countries/CN" for r in live_plan(BY_KEY["c02"], now=now))
    kit = Path(__file__).resolve().parents[2] / "scripts" / "credibl-first-live.py"
    if kit.exists():
        text = kit.read_text()
        assert "/convert" in text and "/countries/CN" in text
