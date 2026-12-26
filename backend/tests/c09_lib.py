"""Shared pieces of the C-09 tests: a scripted Credibl that answers entity-matches, and the answers it gives. No network."""

import json

import httpx

from app.credibl.client import CallBudget
from tests.credibl_helpers import BASE, Server, build, env, ok, problem

PATH = "/v1/commodities/tungsten/entity-matches"
NO = {"status": "no_match", "coverage": "complete", "hits": [], "listed_kinds": []}
POSSIBLE = {"status": "possible_match", "coverage": "complete", "listed_kinds": [],
            "hits": [{"list_id": "uk_sanctions_list", "match_basis": "name", "match_score": "0.85", "decision": "needs_review", "counts": True}]}
LISTED = {"status": "listed", "coverage": "complete", "listed_kinds": ["asset_freeze"],
          "hits": [{"list_id": "uk_sanctions_list", "match_basis": "identifier", "match_score": "1.00", "decision": "confirmed", "counts": True}]}


def cand(entity_id, name="Some Company Ltd", score="0.90", basis="name", decision="needs_review", conflict=False, screening=None):
    return {"entity_id": entity_id, "name": name, "country": "CN", "decision": decision, "match_basis": basis, "match_score": score,
            "conflict": conflict, "conflict_fields": [], "missing_reason": None, "screening": screening or NO}


def result(qid, query, candidates, own=None):
    own = own or NO
    return {"id": qid, "query": {"country": None, "lei": None, "name": None, "registration": None, "supplier_ref": None, **query},
            "candidates": candidates, "candidates_truncated": False, "query_screening": own,
            "result": {"basis": "query", "entities": [], "screening": own}}


class Matcher:
    """A fake Credibl: answers each query from `script` by the query's id. Records the bodies it received."""

    def __init__(self, script):
        self.script, self.bodies = script, []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        assert request.method == "POST" and request.url.path == PATH
        body = json.loads(request.content)
        self.bodies.append(body)
        return ok(env([self.script[q["id"]] for q in body["queries"]], dataset_version="c09_entities@2"))


def client_for(script):
    server = Server(data=Matcher(script))
    c, _ = build(server)
    return c, server


def use(client_obj):
    """Make the C-09 router use this client. Returns a function that undoes it."""
    from app.main import app
    from app.routers.c09 import credibl_client

    app.dependency_overrides[credibl_client] = lambda: client_obj
    return lambda: app.dependency_overrides.pop(credibl_client, None)
