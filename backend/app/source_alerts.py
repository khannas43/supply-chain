"""In-app alerts on Source health (D-02).

A Credibl source that is switched on raises an alert for the Data Steward and the Platform Admin when it turns stale (its last usable answer is older than its
policy, or the supplier's own answer says it is stale) or when its product degrades (the supplier's answer says so). One open alert per source and kind; it clears
when the condition ends. The alert only tells the people; it changes no score and removes nothing.
"""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import audit, clock, sources as source_health
from .models import CreditblResponse, Source, SourceAlert

ACTOR = "Source health"
AUDIENCE = ("steward", "admin")  # Data Steward and Platform Admin
AUDIENCE_LABEL = "Data Steward and Platform Admin"


def _newest_flags(session: Session, source_id: str) -> tuple[bool, bool]:
    """Whether the newest stored answers of a source say stale, and whether they say degraded. Read from the newest page 1 of each question."""
    rows = session.scalars(
        select(CreditblResponse).where(CreditblResponse.source_id == source_id, CreditblResponse.page == 1)
        .order_by(CreditblResponse.path, CreditblResponse.params_key, CreditblResponse.fetched_at.desc(), CreditblResponse.id.desc())
    ).all()
    seen: set[tuple[str, str]] = set()
    stale = degraded = False
    for r in rows:
        key = (r.path, r.params_key)
        if key in seen:
            continue
        seen.add(key)
        stale = stale or bool(r.stale)
        degraded = degraded or bool(r.degraded)
    return stale, degraded


def conditions(session: Session, now: datetime) -> dict[tuple[str, str], str]:
    """The (source, kind) pairs that are in alert now, with the words for each. Only Credibl sources that are switched on."""
    out: dict[tuple[str, str], str] = {}
    for src in session.scalars(select(Source).where(Source.provider == "credibl", Source.enabled.is_(True)).order_by(Source.id)):
        if src.last_attempt is None and src.last_usable is None:
            continue  # never polled: nothing has gone stale yet
        age = source_health.hours_since(src.last_usable, now)
        flags_stale, flags_degraded = _newest_flags(session, src.id)
        if age is not None and age > src.policy_hours:
            out[(src.id, "stale")] = f"{src.name}: last usable answer {round(age)} hours ago; the limit is {src.policy_hours} hours."
        elif flags_stale:
            out[(src.id, "stale")] = f"{src.name}: the supplier's newest answer says a source behind it is stale."
        if flags_degraded:
            out[(src.id, "degraded")] = f"{src.name}: the supplier's newest answer says the product is degraded."
    return out


def sync(session: Session, now: datetime | None = None) -> dict[str, list[str]]:
    """Open an alert for each new condition and clear the ones that ended. The caller commits."""
    at = now or clock.now()
    live = conditions(session, at)
    raised: list[str] = []
    cleared: list[str] = []
    open_rows = {(a.source_id, a.kind): a for a in session.scalars(select(SourceAlert).where(SourceAlert.cleared_at.is_(None)))}
    for key, detail in live.items():
        if key in open_rows:
            open_rows[key].detail = detail
            continue
        session.add(SourceAlert(source_id=key[0], kind=key[1], detail=detail, raised_at=at))
        audit.record(session, ACTOR, "source.alert.raised", key[0], f"{key[1]}; for the {AUDIENCE_LABEL}. {detail}")
        raised.append(f"{key[0]}:{key[1]}")
    for key, row in open_rows.items():
        if key not in live:
            row.cleared_at = at
            audit.record(session, ACTOR, "source.alert.cleared", key[0], f"{key[1]}: the condition ended")
            cleared.append(f"{key[0]}:{key[1]}")
    session.flush()
    return {"raised": raised, "cleared": cleared}
