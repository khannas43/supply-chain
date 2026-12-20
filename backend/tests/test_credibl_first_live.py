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
