"""The Audit log screen: one hash-chained table.

Reads are the roles that can open the screen. A client still records an event for a store that has not moved
to the server yet (commodity packs, taxonomy, access, feeds). The slice 1 routers append their own events
in the same transaction as the change and do not use this route.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import chain, clock
from ..access_rule import require_access
from ..auth import CAPABILITY, Actor, current_actor, require_role
from ..deps import get_session

router = APIRouter(prefix="/api", tags=["audit"])
READ = require_role("analyst", "steward", "admin")  # SCREEN_VIEW for MS18
API = Depends(require_access("api"))
EXPORT = Depends(require_access("export"))


class AuditIn(BaseModel):
    area: str = Field(min_length=1, max_length=80)
    action: str = Field(min_length=1, max_length=200)
    detail: str = Field(default="", max_length=2000)
    clientId: str | None = Field(default=None, max_length=80)


# Stores that still live in the browser. Slices 3 to 5 remove this endpoint as those stores move to the server.
CLIENT_AREAS = {
    "Commodity packs": "pack.edit",
    "Taxonomy": "taxonomy.edit",
    "Access": "access.manage",
    "Credibl feeds": "feed.simulate",
    "Saved comparisons": "comparison.save",
    "Watchlist": "watch.edit",
    "Performance check": "config.edit",
    "Risk event": "event.run",
}


def _filters(area: str, who: str, text: str) -> tuple[str | None, str | None, str | None]:
    return area.strip() or None, who.strip() or None, text.strip() or None


@router.get("/audit.csv", dependencies=[EXPORT])
def export_csv(
    area: str = "",
    who: str = "",
    text: str = "",
    session: Session = Depends(get_session),
    _actor: Actor = Depends(READ),
) -> Response:
    rows, _total = chain.search(session, area=_filters(area, who, text)[0], who=_filters(area, who, text)[1], text_=_filters(area, who, text)[2], limit=1000, offset=0)
    return Response(content=chain.csv_text(rows), media_type="text/csv")


@router.get("/audit/verify", dependencies=[API])
def verify(session: Session = Depends(get_session), _actor: Actor = Depends(READ)) -> dict:
    return chain.verify(session)


@router.get("/audit/log", dependencies=[API])
def list_events(
    area: str = "",
    who: str = "",
    text: str = "",
    limit: int = Query(default=1000, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_session),
    _actor: Actor = Depends(READ),
) -> dict:
    area_, who_, text_ = _filters(area, who, text)
    rows, total = chain.search(session, area=area_, who=who_, text_=text_, limit=limit, offset=offset)
    return {"rows": [chain.row_out(row) for row in rows], "total": total}


@router.post("/audit", status_code=201, dependencies=[API])
def record(body: AuditIn, session: Session = Depends(get_session), actor: Actor = Depends(current_actor)) -> dict:
    """Records an event for a store that is still in the browser.

    Slices 3 to 5 remove this endpoint as those stores move to the server.
    """
    area = body.area.strip()
    action = body.action.strip()
    capability = CLIENT_AREAS.get(area)
    if capability is None or not action:
        raise HTTPException(422, "An audit event needs an area and what changed.")
    allowed = CAPABILITY[capability]
    if not actor.has(*allowed):
        raise HTTPException(403, f"Requires one of: {', '.join(allowed)}")
    row = chain.append(
        session, at=clock.now().isoformat(), by=actor.name, area=area, action=action, detail=body.detail,
        client_id=body.clientId or None,
    )
    session.commit()
    return chain.row_out(row)
