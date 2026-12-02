"""Shared JSON documents for the prototype stores that moved onto the server."""

from sqlalchemy.orm import Session

from . import clock
from .models import AppDoc


def read(session: Session, key: str) -> tuple[dict | None, int]:
    row = session.get(AppDoc, key)
    if row is None:
        return None, 0
    return row.value, row.version


def write(session: Session, key: str, value: dict, actor_name: str) -> int:
    now = clock.now()
    row = session.get(AppDoc, key, with_for_update=True)
    if row is None:
        session.add(AppDoc(key=key, value=value, version=1, updated_at=now, updated_by=actor_name))
        return 1
    row.value = value
    row.version = row.version + 1
    row.updated_at = now
    row.updated_by = actor_name
    return row.version
