"""C-09 sanctions screening: the rules this app applies to what Credibl answers.

Credibl scores the candidates; these rules decide what the app may call confirmed.
- An equal LEI or registration number confirms a match. Nothing else does.
- A name that scores 0.85 or more is a possible match that needs a person. It is never confirmed by name alone, whatever the score and
  whatever `decision` Credibl printed.
- A person's confirm or reject is a decision. A rejection holds until a person reopens it.
- Sanctions are a flag, never a removal: nothing here drops a supplier from a list or a ranking.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

NAME_THRESHOLD = Decimal("0.85")
MAX_QUERIES = 100  # per call, and each query counts as one call against the limit

# match states
CONFIRMED_ID = "confirmed_identifier"
NEEDS_REVIEW = "needs_review"
CONFIRMED_PERSON = "confirmed_by_person"
REJECTED = "rejected"
STATES = (CONFIRMED_ID, NEEDS_REVIEW, CONFIRMED_PERSON, REJECTED)
DECISIONS = ("confirm", "reject", "reopen")

# screening results as Credibl names them, and the words and flags this app shows
RESULT_WORDS = {"no_match": "No match", "possible_match": "Possible match", "listed": "Listed", "not_screened": "Not screened"}
FLAGS = {"no_match": "clear", "possible_match": "needs_check", "listed": "listed", "not_screened": "not_screened"}


def flag_of(screening: dict | None) -> str:
    """clear, needs_check, listed or not_screened. A missing result is not screened, never clear."""
    status = (screening or {}).get("status")
    return FLAGS.get(status, "not_screened")


def _score(v) -> Decimal | None:
    try:
        return Decimal(str(v))
    except (InvalidOperation, ValueError, TypeError):
        return None


def _norm_id(v) -> str:
    return "".join(str(v or "").split()).upper()


def identifiers_equal(query: dict, entity: dict | None) -> bool:
    """True when the LEI or the registration number we sent equals one the company holds. `registration` is scheme:number."""
    if not entity:
        return False
    held = [(str(i.get("scheme") or "").lower(), _norm_id(i.get("value"))) for i in entity.get("identifiers") or [] if isinstance(i, dict)]
    lei = _norm_id(query.get("lei"))
    if lei and any(s == "lei" and v == lei for s, v in held):
        return True
    reg = str(query.get("registration") or "")
    if ":" in reg:
        scheme, number = reg.split(":", 1)
        scheme, number = scheme.strip().lower(), _norm_id(number)
        if number and any(s == scheme and v == number for s, v in held):
            return True
    return False


def classify(candidate: dict, query: dict, entity: dict | None = None) -> str | None:
    """The state a candidate starts in, or None when it is too weak to show.

    Confirmed only by an equal identifier: ours compared with the company's, or Credibl's `match_basis` of identifier with no conflict.
    A name is never enough. The `decision` Credibl printed is not used.
    """
    if identifiers_equal(query, entity):
        return CONFIRMED_ID
    if candidate.get("match_basis") == "identifier" and not candidate.get("conflict"):
        return CONFIRMED_ID
    score = _score(candidate.get("match_score"))
    if score is not None and score >= NAME_THRESHOLD:
        return NEEDS_REVIEW
    return None


def decide(state: str, decision: str) -> str:
    """The state after a person's decision. Raises ValueError when the decision does not apply.

    confirm and reject apply to a possible match (or a rejected one, to change one's mind); reopen only to a rejected one.
    An identifier-confirmed match is not a person's to change here.
    """
    if decision not in DECISIONS:
        raise ValueError("Unknown decision")
    if decision == "reopen":
        if state != REJECTED:
            raise ValueError("Only a rejected match can be reopened")
        return NEEDS_REVIEW
    if state == CONFIRMED_ID:
        raise ValueError("A match confirmed by an identifier is not changed by a decision")
    if state == CONFIRMED_PERSON and decision == "confirm":
        raise ValueError("Already confirmed")
    if state == REJECTED and decision == "reject":
        raise ValueError("Already rejected")
    return CONFIRMED_PERSON if decision == "confirm" else REJECTED


def is_confirmed(state: str) -> bool:
    return state in (CONFIRMED_ID, CONFIRMED_PERSON)


def build_queries(suppliers: list[dict]) -> list[dict]:
    """The queries sent to Credibl for a selection: our id, the name, the country and the identifiers we hold. Nothing else leaves the app."""
    if not 1 <= len(suppliers) <= MAX_QUERIES:
        raise ValueError(f"Check between 1 and {MAX_QUERIES} suppliers at a time")
    out = []
    for s in suppliers:
        q: dict = {"id": str(s["id"])}
        name = str(s.get("name") or "").strip()
        lei = str(s.get("lei") or "").strip()
        reg = str(s.get("registration") or "").strip()
        if name:
            q["name"] = name
        if lei:
            q["lei"] = lei
        if reg:
            q["registration"] = reg
        if len(q) == 1:
            raise ValueError(f"Supplier {s['id']} has no name or identifier to check")
        if s.get("country"):
            q["country"] = str(s["country"]).strip()
        out.append(q)
    return out


def sites_of(entity: dict | None) -> list[str]:
    """The C-05 site ids a company operates or owns, from its C-09 roles."""
    return sorted({str(r["site_id"]) for r in (entity or {}).get("roles") or [] if isinstance(r, dict) and r.get("site_id")})


def entity_fingerprint(entity: dict | None) -> str:
    """A short fingerprint of every list entry Credibl gives for a company: which list, which entry, how it matched, how well, and the entry's dates and measures.

    A person's decision on a company's possible match stands only while this stays the same. Another entry, a changed score or a changed entry makes it a different hit.
    """
    import hashlib
    import json

    hits = []
    for h in ((entity or {}).get("screening") or {}).get("hits") or []:
        measures = sorted(str(((m.get("measure_text") or {}).get("text")) or m.get("kind") or "") for m in h.get("measures") or [])
        hits.append([h.get("list_id"), h.get("designation_key"), h.get("match_basis"), str(h.get("match_score")), h.get("listed_on"), h.get("ends_on"), measures])
    return hashlib.sha256(json.dumps(sorted(hits, key=str), sort_keys=True, default=str).encode()).hexdigest()[:32]
