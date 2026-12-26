"""Read-only Credibl answers stored by the connector. Role and commodity scope as for every other endpoint."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..access_rule import require_access
from ..auth import Actor, current_actor
from ..deps import get_session
from .. import scope
from ..credibl.products import BY_KEY
from ..credibl.read import (
    envelope_of, figures_of, latest_answers, latest_for_path, may_see_c07_numbers, c03_first_paint, question_ok, withhold_c07, world_monitor_tier,
)
from ..credibl.store import params_key

router = APIRouter(prefix="/api/credibl", tags=["credibl"], dependencies=[Depends(require_access("api"))])


def _product(product: str) -> str:
    if product not in BY_KEY or not BY_KEY[product].supported:
        raise HTTPException(404, "Unknown product")
    return product


def _scope(actor: Actor, commodity: str) -> None:
    scope.require(actor, commodity, "That commodity is outside your access")


def _c07(session: Session, actor: Actor, product: str, payload: dict) -> dict:
    if product != "c07":
        return payload
    if may_see_c07_numbers(actor.roles, world_monitor_tier(session)):
        return payload
    out = dict(payload)
    if "data" in out:
        wrapped = withhold_c07({"data": out["data"]})
        out["data"] = wrapped["data"]
    return out


@router.get("/answers")
def one_answer(
    product: str = Query(...),
    path: str = Query(...),
    params_key_q: str | None = Query(None, alias="params_key"),
    commodity: str = Query("tungsten"),
    session: Session = Depends(get_session),
    actor: Actor = Depends(current_actor),
) -> dict:
    _scope(actor, commodity)
    product = _product(product)
    if not question_ok(product, path, params_key_q):
        raise HTTPException(404, "Unknown question")
    row = latest_for_path(session, product, path, params_key_q)
    if row is None:
        raise HTTPException(404, "No Credibl answer stored yet")
    return _c07(session, actor, product, envelope_of(session, row))


@router.get("/answers/{product}")
def product_answers(
    product: str,
    path: str | None = None,
    commodity: str = Query("tungsten"),
    session: Session = Depends(get_session),
    actor: Actor = Depends(current_actor),
) -> list[dict]:
    _scope(actor, commodity)
    product = _product(product)
    # the whole-product read is the first screen's: C-03 is trimmed for it. A read by path always carries everything.
    rows = latest_answers(session, product, c03_first_paint if product == "c03" and not path else None)
    if path:
        if not question_ok(product, path, None):
            raise HTTPException(404, "Unknown question")
        rows = [r for r in rows if r["path"] == path]
    return [_c07(session, actor, product, r) for r in rows]


@router.get("/figures")
def figures(
    product: str = Query(...),
    subject: str | None = None,
    field: str | None = None,
    commodity: str = Query("tungsten"),
    session: Session = Depends(get_session),
    actor: Actor = Depends(current_actor),
) -> list[dict]:
    _scope(actor, commodity)
    product = _product(product)
    rows = figures_of(session, product, subject, field)
    if product == "c07" and not may_see_c07_numbers(actor.roles, world_monitor_tier(session)):
        for r in rows:
            r["value_text"] = None
            r["value_num"] = None
            r["missing_reason"] = r["missing_reason"] or "licence_restricted"
    return rows


@router.get("/health")
def health(
    commodity: str = Query("tungsten"),
    session: Session = Depends(get_session),
    actor: Actor = Depends(current_actor),
) -> dict:
    _scope(actor, commodity)
    row = latest_for_path(session, "health", "/v1/health", params_key({}))
    if row is None:
        row = latest_for_path(session, "health", "/v1/health")
    if row is None:
        raise HTTPException(404, "No Credibl answer stored yet")
    return envelope_of(session, row)
