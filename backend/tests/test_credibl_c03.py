"""C-03 asks Credibl for its newest year and follows the importers it names (25 Dec)."""

from datetime import UTC, datetime

from app.credibl.adapt import adapt_envelope
from app.credibl.products import BY_KEY, C, C03_PRODUCTS, PARTNER_CAP, c03_partner_requests, live_plan, path_allowed
from app.credibl.read import question_ok

NOW = datetime(2026, 12, 25, 9, 0, tzinfo=UTC)


def _dep(product, year, rows):
    return {"data": [{"country": c, "imports_t": {"value": None if v is None else str(v)}} for c, v in rows], "meta": {"product": product, "year": year}}


def test_c03_asks_dependency_and_world_with_no_year_and_no_page_size():
    plan = live_plan(BY_KEY["c03"], now=NOW)
    asked = [r for r in plan if r.path.endswith(("/trade/dependency", "/trade/world"))]
    assert asked and all("year" not in r.p and r.limit is None and r.pages is None for r in asked)
    assert sorted(r.p["product"] for r in plan if r.path.endswith("/trade/dependency")) == sorted(C03_PRODUCTS)
    assert not [r for r in plan if r.path.endswith("/partners")]  # partner lists come from the answered importers


def test_c03_follow_ups_use_the_answered_product_and_year():
    reqs = c03_partner_requests([_dep("apt", 2024, [("US", 10), ("DE", None)]), _dep("metal", 2023, [("JP", 1)])])
    assert [(r.path, r.p) for r in reqs] == [
        (f"{C}/trade/countries/US/partners", {"direction": "imports", "product": "apt", "year": "2024"}),
        (f"{C}/trade/countries/DE/partners", {"direction": "imports", "product": "apt", "year": "2024"}),
        (f"{C}/trade/countries/JP/partners", {"direction": "imports", "product": "metal", "year": "2023"}),
    ]


def test_c03_takes_the_largest_importers_to_95_percent_when_over_the_cap():
    many = [("US", 900), ("JP", 60)] + [(f"A{n}", 0.1) for n in range(PARTNER_CAP)]
    reqs = c03_partner_requests([_dep("apt", 2024, many)])
    assert [r.path.split("/")[-2] for r in reqs] == ["US", "JP"]


def test_c03_an_unpublished_answer_asks_nothing_and_keeps_its_reason():
    doc = {"data": [], "meta": {"product": "apt", "year": 2025, "unavailable_reason": "not_yet_published"}}
    assert c03_partner_requests([doc]) == []
    assert adapt_envelope("c03", doc)["meta"]["unavailable_reason"] == "not_yet_published"


def test_c03_partner_questions_are_answerable():
    path = f"{C}/trade/countries/DE/partners"
    assert path_allowed(BY_KEY["c03"], path, now=NOW)
    assert question_ok("c03", path, "direction=imports&product=apt&year=2024")
    assert not question_ok("c03", path, "direction=imports&product=gold&year=2024")


def test_c02_asks_every_year_from_2021():
    years = [r.p["year"] for r in live_plan(BY_KEY["c02"], now=NOW) if r.path.endswith("/countries")]
    assert years == ["2021", "2022", "2023", "2024", "2025"]
