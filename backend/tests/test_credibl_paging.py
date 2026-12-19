"""Credibl paging: bookmarks followed exactly, expired bookmarks restarted, pinned reads never restarted."""

import pytest

from app.credibl.errors import CreditblError, CursorExpired
from tests.credibl_helpers import Server, build, env, ok, problem


def pager(pages, expire_at=None, expire_times=0):
    """A list of 3 pages whose bookmarks are 'c2' and 'c3'. expire_at: the cursor whose first uses answer 410."""
    state = {"expired": 0, "queries": []}

    def data(r):
        q = dict(r.url.params)
        state["queries"].append(q)
        cur = q.get("cursor")
        if cur and cur == expire_at and state["expired"] < expire_times:
            state["expired"] += 1
            return problem(410, "cursor_expired", request_id="req-410")
        i = {None: 0, "c2": 1, "c3": 2}[cur]
        return ok(env([f"row{i}"], next_cursor=pages[i]))

    return Server(data), state


def test_every_page_is_read_by_following_next_cursor_exactly_as_given():
    s, st = pager(["c2", "c3", ""])
    c, _ = build(s)
    pages = c.read("/v1/rows")
    assert [p.json["data"] for p in pages] == [["row0"], ["row1"], ["row2"]] and [p.page for p in pages] == [1, 2, 3]
    assert [q.get("cursor") for q in st["queries"]] == [None, "c2", "c3"]


def test_an_empty_next_cursor_ends_the_read():
    s, st = pager(["", "", ""])
    c, _ = build(s)
    assert len(c.read("/v1/rows")) == 1


def test_the_question_is_repeated_on_every_page_with_the_limit():
    s, st = pager(["c2", "c3", ""])
    c, _ = build(s)
    c.read("/v1/rows", {"year": "2025"}, limit=10)
    assert all(q["year"] == "2025" and q["limit"] == "10" for q in st["queries"])


def test_an_expired_bookmark_restarts_from_page_one():
    s, st = pager(["c2", "c3", ""], expire_at="c3", expire_times=1)
    c, _ = build(s)
    pages = c.read("/v1/rows")
    assert len(pages) == 3 and [q.get("cursor") for q in st["queries"]] == [None, "c2", "c3", None, "c2", "c3"]


def test_restarts_stop_after_three_and_the_error_is_raised():
    s, st = pager(["c2", "c3", ""], expire_at="c2", expire_times=99)
    c, _ = build(s)
    with pytest.raises(CursorExpired):
        c.read("/v1/rows")
    assert st["queries"].count({}) == 4  # the first try and three restarts


@pytest.mark.parametrize("pin", [{"version": "1.0.0"}, {"dataset_version": "c02_country_supply@1"}, {"release": "MCS2026"}, {"as_of": "2026-01-01"}])
def test_a_pinned_read_that_gets_a_410_fails_loudly_with_the_request_id_and_never_restarts(pin):
    s, st = pager(["c2", "c3", ""], expire_at="c2", expire_times=1)
    c, _ = build(s)
    with pytest.raises(CursorExpired, match="req-410") as e:
        c.read("/v1/rows", pin)
    assert "pinned read must never expire" in str(e.value) and e.value.request_id == "req-410"
    assert st["expired"] == 1 and sum(1 for q in st["queries"] if "cursor" not in q) == 1  # one start only: no restart


def test_edition_alone_is_not_a_pin_so_it_may_restart():
    s, st = pager(["c2", "c3", ""], expire_at="c2", expire_times=1)
    c, _ = build(s)
    assert len(c.read("/v1/rows", {"edition": "usgs-2026"})) == 3


def test_a_runaway_list_is_stopped_at_the_page_cap():
    s = Server(lambda r: ok(env(["x"], next_cursor="again")))
    c, _ = build(s)
    with pytest.raises(CreditblError, match="More than 5 pages"):
        c.read("/v1/rows", max_pages=5)
    assert len(s.paths("/v1/rows")) == 5


def test_a_304_on_page_one_means_the_read_is_unchanged_and_reads_no_more():
    import httpx

    s = Server(lambda r: httpx.Response(304, headers={"ETag": '"e"'}))
    c, _ = build(s)
    pages = c.read("/v1/rows", if_none_match='"e"')
    assert len(pages) == 1 and pages[0].status == 304 and len(s.paths("/v1/rows")) == 1


def test_a_deliberate_first_page_read_stops_there_without_an_error():
    s, st = pager(["c2", "c3", ""])
    c, _ = build(s)
    pages = c.read("/v1/rows", stop_after=1)
    assert len(pages) == 1 and pages[0].next_cursor == "c2" and len(st["queries"]) == 1
