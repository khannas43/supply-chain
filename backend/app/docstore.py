"""Shared JSON documents for the prototype stores that moved onto the server."""

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from . import clock
from .models import AppDoc


def read(session: Session, key: str) -> tuple[dict | None, int]:
    row = session.get(AppDoc, key)
    if row is None:
        return None, 0
    return row.value, row.version


def insert_first(session: Session, model, **values) -> bool:
    """Insert the first copy of a document. False when somebody else's got there first: SELECT ... FOR UPDATE on a row
    that does not exist locks nothing, so two first saves both arrive here."""
    return session.execute(insert(model).values(**values).on_conflict_do_nothing().returning(model.key)).first() is not None


def write(session: Session, key: str, value: dict, actor_name: str) -> int:
    now = clock.now()
    row = session.get(AppDoc, key, with_for_update=True)
    if row is None:
        if insert_first(session, AppDoc, key=key, value=value, version=1, updated_at=now, updated_by=actor_name):
            return 1
        row = session.get(AppDoc, key, with_for_update=True)
    row.value = value
    row.version = row.version + 1
    row.updated_at = now
    row.updated_by = actor_name
    return row.version
