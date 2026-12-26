"""A person's decision on one of Credibl's own possible matches lapses back to "Needs review" when Credibl's hit changes.

Run after C-09 is stored. One audit row for each decision that lapses, in the same transaction as the removal of the decision.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import chain, clock
from ..models import HitReview
from . import c09
from .read import latest_answers

AREA = "Sanctions screening"


def lapse_hit_reviews(session: Session) -> int:
    """Lapse every decision whose company's hit set no longer matches what was decided on. Returns how many lapsed."""
    reviews = session.scalars(select(HitReview).order_by(HitReview.id)).all()
    if not reviews:
        return 0
    entities: dict[str, dict] = {}
    version = None
    for env in latest_answers(session, "c09"):
        version = env.get("dataset_version") or version
        data = env.get("data")
        for e in data if isinstance(data, list) else [data]:
            if isinstance(e, dict) and e.get("entity_id"):
                entities[e["entity_id"]] = e
    if not entities:
        return 0  # nothing stored to compare with: a decision is not lapsed on silence
    now = clock.now()
    n = 0
    for r in reviews:
        e = entities.get(r.entity_id)
        if e is not None and r.hit_fingerprint is not None and c09.entity_fingerprint(e) == r.hit_fingerprint:
            continue
        if e is not None and r.hit_fingerprint is None:
            continue  # decided before fingerprints were kept: left as it is
        why = "the company is no longer in Credibl's answer" if e is None else "Credibl's list entries for the company changed (another entry, or a changed entry or score)"
        chain.append(
            session, at=now.isoformat(), by="Credibl update", area=AREA, action=f"Lapsed to Needs review: {r.entity_id} / {r.designation_key}",
            detail=f"Was {r.state} by {r.decided_by} ({r.decided_role or 'role not kept'}) on {r.decided_at.date().isoformat()}, reason: {r.reason}; {why}; dataset {r.dataset_version or 'not given'} -> {version or 'not given'}",
        )
        session.delete(r)
        n += 1
    session.flush()
    return n
