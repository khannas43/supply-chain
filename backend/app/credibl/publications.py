"""The registry's published versions, read with the health poll.

A new version number raises the "Supplier data updated by Credibl (registry version N)" notice for watched suppliers (interim, until C-06).
A credential that cannot read it (403) or an answer that is not there (404) is not an error: nothing is shown on the watchlist and the C-05 row of
Source health carries one quiet note.
"""

import logging

from sqlalchemy.orm import Session

from ..collect import add_run
from .client import CreditblClient
from .errors import CreditblError, CreditblProblem
from .poll import ensure_source
from .products import BY_KEY, C
from .store import params_key, store_read

log = logging.getLogger("credibl")
PATH = f"{C}/publications"
PARAMS = {"product": "c05_registry"}


def poll_publications(session: Session, client: CreditblClient) -> str:
    """Read the published versions of the registry once. Returns 'stored', 'unchanged', 'not_available' or 'failed'."""
    product = BY_KEY["c05"]
    src = ensure_source(session, product, client.mode)
    try:
        pages = client.read(PATH, PARAMS)
    except CreditblProblem as exc:
        if exc.status in (403, 404):
            add_run(session, src.id, "ok", 0, 0, 0, f"Registry publications are not available to this credential ({exc.status}); the watchlist shows no registry notices.")
            return "not_available"
        log.warning("publications read failed: %s", exc)
        return "failed"
    except CreditblError as exc:
        log.warning("publications read failed: %s", exc)
        return "failed"
    out = store_read(session, client, src.id, "c05", pages)
    return "stored" if out.stored else "unchanged"


def registry_version(rows: list[dict]) -> int | None:
    """The newest published version number in an answer's data. None when there is none."""
    nums = [int(r["number"]) for r in rows if isinstance(r, dict) and str(r.get("number", "")).isdigit() and not r.get("revoked_on")]
    return max(nums) if nums else None
