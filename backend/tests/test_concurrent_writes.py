"""Two real connections at once: the test reset against an audit append, and two people saving a document for the first time.

Each overlap is forced, so a run does not depend on luck: one side is held just before it commits while the other goes in.
"""

import threading
import time
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app import chain, config, docstore
from app.models import AppDoc, UserDoc
from app.routers import testreset, workspace
from app.workspace_schemas import DocIn, WorkspaceIn
from tests.identities import IDS

HOLD = 0.4  # long enough for the second connection to reach the database and wait
ACTOR = SimpleNamespace(id=IDS["admin"], name="Platform Admin", role="admin")


def _in_thread(work):
    out: dict = {}

    def run():
        try:
            out["value"] = work()
        except Exception as exc:  # noqa: BLE001 - the test asserts on whatever came out
            out["error"] = exc

    t = threading.Thread(target=run)
    t.start()
    return t, out


def _overlap(engine, first, second):
    """Run ``first``, hold it just before its commit, run ``second`` meanwhile. Returns both outcomes."""
    holding = threading.Event()

    def held():
        with Session(engine) as s:
            commit = s.commit

            def slow_commit():
                s.flush()
                holding.set()
                time.sleep(HOLD)
                commit()

            s.commit = slow_commit
            return first(s)

    def other():
        assert holding.wait(10)
        with Session(engine) as s:
            return second(s)

    a, a_out = _in_thread(held)
    b, b_out = _in_thread(other)
    a.join(30)
    b.join(30)
    assert not a.is_alive() and not b.is_alive()
    return a_out, b_out


def test_reset_against_an_audit_append_never_deadlocks(seeded, monkeypatch):
    monkeypatch.setenv("TEST_ENDPOINTS", "1")
    config.get_settings.cache_clear()
    reseed = chain.reseed
    emptied = threading.Event()

    def slow_reseed(session):
        # the chain rows are deleted and not yet put back: the moment an append used to cross
        emptied.set()
        time.sleep(HOLD / 4)
        reseed(session)

    monkeypatch.setattr(chain, "reseed", slow_reseed)

    def append():
        assert emptied.wait(10)
        with Session(seeded) as s:
            chain.append(s, at="2026-11-09T10:00:00.000Z", by="Platform Admin", area="Access", action="Check run", detail="")
            s.commit()

    def reset():
        with Session(seeded) as s:
            testreset.reset_stores(s)

    with Session(seeded) as s:
        reseed(s)
        s.commit()
    for round_ in range(20):
        emptied.clear()
        a, a_out = _in_thread(reset)
        b, b_out = _in_thread(append)
        a.join(30)
        b.join(30)
        assert "error" not in a_out and "error" not in b_out, f"round {round_}: {a_out.get('error') or b_out.get('error')}"
    with Session(seeded) as s:
        assert chain.verify(s)["ok"]


def test_two_first_saves_of_a_shared_document_give_one_409(seeded):
    def save(s):
        return workspace.put_doc("readiness", DocIn(value={"items": {}}, version=0), s, ACTOR)

    a, b = _overlap(seeded, save, save)
    assert a["value"].version == 1
    assert isinstance(b.get("error"), HTTPException), b
    assert b["error"].status_code == 409 and b["error"].detail.startswith("Someone else changed readiness (version 1)")


def test_two_first_writes_of_a_server_document_both_land(seeded):
    def write(n):
        def work(s):
            version = docstore.write(s, "master", {"n": n}, f"writer {n}")
            s.commit()
            return version

        return work

    a, b = _overlap(seeded, write(1), write(2))
    assert (a.get("value"), b.get("value")) == (1, 2), (a, b)
    with Session(seeded) as s:
        row = s.get(AppDoc, "master")
        assert (row.value, row.version, row.updated_by) == ({"n": 2}, 2, "writer 2")


def test_two_first_saves_of_one_workspace_keep_the_later(seeded):
    def save(n):
        return lambda s: workspace.put_workspace(WorkspaceIn(value={"n": n}), s, ACTOR)

    a, b = _overlap(seeded, save(1), save(2))
    assert "error" not in a and "error" not in b, (a, b)
    with Session(seeded) as s:
        assert s.get(UserDoc, (ACTOR.id, "workspace")).value == {"n": 2}
