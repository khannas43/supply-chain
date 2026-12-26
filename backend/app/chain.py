"""The Audit log hash chain.

hash = sha256(prev_hash|id|at|by|area|action|detail). The first event's prev_hash is 'start'.
Appends take an advisory lock so two writes cannot fork the chain. The caller commits.
"""

from __future__ import annotations

from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from .models import AuditChain

LOCK = 8242002
EDITED = "EDITED OUTSIDE THE APP"

# What the pilot set-up looked like on 9 November. Reset puts these back so the log is not empty.
SEEDS = (
    ("2026-11-09T09:00:00.000Z", "Platform Admin", "Commodity packs", "Tungsten: version 1 published", "Initial pack for the pilot"),
    ("2026-11-09T09:10:00.000Z", "Risk Analyst A", "Taxonomy", "Taxonomy version 1 published", "Illustrative taxonomy for the pilot (drafted by Platform Admin)"),
    ("2026-11-09T09:20:00.000Z", "Platform Admin", "Access", "Pilot client: entitlement set", "none → tungsten"),
)

# Original detail of a row the test tamper endpoint edited, so undo can put it back. One API process.
_originals: dict[int, str] = {}


def seal(prev: str, id_: int | str, at: str, by: str, area: str, action: str, detail: str) -> str:
    import hashlib

    raw = f"{prev}|{id_}|{at}|{by}|{area}|{action}|{detail}"
    return hashlib.sha256(raw.encode()).hexdigest()


def lock(session: Session) -> None:
    """The chain's advisory lock, held until the transaction ends. Take it before touching any chain row: two writers that
    take the rows and the lock in opposite orders deadlock."""
    session.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": LOCK})


def append(session: Session, *, at: str, by: str, area: str, action: str, detail: str, client_id: str | None = None) -> AuditChain:
    """Add one event onto the chain. Holds the lock until the caller's transaction ends.

    A client id that was already appended is returned as it stands, so a navigation that
    sends the same event twice does not fork or duplicate the chain.
    """
    lock(session)
    if client_id:
        found = session.scalar(select(AuditChain).where(AuditChain.client_id == client_id))
        if found is not None:
            return found
    prev = session.execute(text("SELECT hash FROM audit_chain ORDER BY id DESC LIMIT 1 FOR UPDATE")).scalar() or "start"
    # The id is part of the hash, so it is taken before the insert. An update afterwards would be rejected.
    new_id = session.scalar(text("SELECT nextval('audit_chain_id_seq')"))
    row = AuditChain(
        id=new_id, at=at, by_user=by, area=area, action=action, detail=detail, prev_hash=prev,
        hash=seal(prev, new_id, at, by, area, action, detail), client_id=client_id,
    )
    session.add(row)
    session.flush()
    return row


def quote_event(session: Session, entry: dict) -> None:
    """One quote log line, in the words the Audit log screen used to build."""
    file = entry.get("file") or ""
    action = entry.get("note") or "Quotes loaded"
    detail = "" if file == "–" else f"{file}: {entry.get('accepted', 0)} accepted, {entry.get('rejected', 0)} rejected"
    append(session, at=entry["at"], by=entry["by"], area="Quotes", action=action, detail=detail)


def allow_change(session: Session) -> None:
    """Let this transaction change a row. A superuser skips the trigger; otherwise the trigger's own bypass is set.

    Only the test reset and the tamper demonstration call this.
    """
    superuser = session.scalar(text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user"))
    if superuser:
        session.execute(text("SET LOCAL session_replication_role = 'replica'"))
        return
    session.execute(text("SELECT set_config('audit.bypass', 'on', true)"))


def wipe(session: Session) -> None:
    """Remove every chain row. Goes through the superuser path because the app role cannot delete."""
    allow_change(session)
    session.execute(text("DELETE FROM audit_chain"))
    _originals.clear()


def reseed(session: Session) -> None:
    for at, by, area, action, detail in SEEDS:
        append(session, at=at, by=by, area=area, action=action, detail=detail)


def row_out(row: AuditChain) -> dict:
    return {
        "id": str(row.id),
        "at": row.at,
        "by": row.by_user,
        "area": row.area,
        "action": row.action,
        "detail": row.detail,
        "prev": row.prev_hash,
        "hash": row.hash,
    }


def search(session: Session, *, area: str | None, who: str | None, text_: str | None, limit: int, offset: int) -> tuple[list[AuditChain], int]:
    query = select(AuditChain)
    if area:
        query = query.where(AuditChain.area == area)
    if who:
        query = query.where(AuditChain.by_user.ilike(f"%{who}%"))
    if text_:
        like = f"%{text_}%"
        query = query.where(or_(AuditChain.action.ilike(like), AuditChain.detail.ilike(like)))
    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    rows = list(session.scalars(query.order_by(AuditChain.id.desc()).limit(limit).offset(offset)))
    return rows, total


def verify(session: Session) -> dict:
    """Walk oldest first, the same way the prototype's verifyChain does. rows here are newest first."""
    rows = list(session.scalars(select(AuditChain).order_by(AuditChain.id.desc())))
    for i in range(len(rows) - 1, -1, -1):
        row = rows[i]
        prev = rows[i + 1].hash if i + 1 < len(rows) else "start"
        if row.prev_hash != prev and i < len(rows) - 1:
            return _broken(rows, i, "an earlier event was removed or replaced")
        if row.hash != seal(row.prev_hash or prev, row.id, row.at, row.by_user, row.area, row.action, row.detail):
            return _broken(rows, i, "its content differs from when it was recorded")
    return {"ok": True, "checked": len(rows), "broken_at": None, "reason": None}


def _broken(rows: list[AuditChain], i: int, reason: str) -> dict:
    return {"ok": False, "checked": len(rows) - 1 - i, "broken_at": str(rows[i].id), "reason": reason}


def csv_text(rows: list[AuditChain]) -> str:
    def cell(value: str) -> str:
        return '"' + value.replace('"', '""') + '"'

    lines = ["When,Who,Area,What changed,Detail"]
    for row in rows:
        lines.append(",".join(cell(v) for v in (row.at, row.by_user, row.area, row.action, row.detail)))
    return "\n".join(lines)


def tamper(session: Session) -> dict:
    """Edit one stored row without recomputing its seal, the way a change outside the app would."""
    count = session.scalar(select(func.count()).select_from(AuditChain)) or 0
    if count == 0:
        append(session, at="2026-11-09T09:00:00+00:00", by="Platform Admin", area="Access", action="Demonstration row", detail="seeded so a change can be shown")
        session.flush()
    rows = list(session.scalars(select(AuditChain).order_by(AuditChain.id.desc())))
    target = rows[1] if len(rows) > 1 else rows[0]
    _originals.setdefault(target.id, target.detail)
    allow_change(session)
    session.execute(text("UPDATE audit_chain SET detail = :d WHERE id = :id"), {"d": EDITED, "id": target.id})
    return {"ok": True, "id": str(target.id)}


def undo_tamper(session: Session) -> bool:
    if not _originals:
        return False
    allow_change(session)
    for id_, detail in _originals.items():
        session.execute(text("UPDATE audit_chain SET detail = :d WHERE id = :id"), {"d": detail, "id": id_})
    _originals.clear()
    return True
