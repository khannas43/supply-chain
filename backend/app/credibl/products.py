"""The Credibl products this build knows: their source rows, switches, cadence and what a poll asks for.

Replay keeps the fixed sample parameters. Live (http) uses latest year, rolling months, and every page.
C-09 (sanctions and entities) reads the entity list; matching your own suppliers is a POST made on request (see c09.py and routers/c09.py).
C-08 (export controls), C-11 (sea routes) and C-12 (site hazards) are read-only lists with a methodology note (24 Dec). Each answer carries
its own dataset version and sources, so the pack and the source-health screen can name them. None of them feeds a score or a rank.
"""

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Callable

from ..config import Settings

PROVIDER = "credibl"
COMMODITY = "tungsten"
C = f"/v1/commodities/{COMMODITY}"


@dataclass(frozen=True)
class Req:
    path: str
    params: tuple[tuple[str, str], ...] = ()
    limit: int | None = None
    pages: int | None = None  # replay only: the saved answers hold just this many pages of the list; in http mode every read follows next_cursor to the end

    @property
    def p(self) -> dict:
        return dict(self.params)


def _checks_of_current(answer_json: dict) -> list[Req]:
    """After the version list: the checks of the current version."""
    cur = next((v for v in answer_json.get("data", []) if isinstance(v, dict) and v.get("status") == "current"), None)
    return [Req(f"{C}/versions/{cur['version']}/checks")] if cur and cur.get("version") else []


def stop_after(req: Req, mode: str) -> int | None:
    """Pages to read before stopping. Only replay (mode sample) is limited, because page 2 was never saved; a live read always goes to the end."""
    return req.pages if mode == "sample" else None


@dataclass(frozen=True)
class Product:
    key: str  # the short name used in settings: health, c01, c02 ...
    source_id: str
    name: str
    policy_hours: int
    default_minutes: int
    plan: tuple[Req, ...] = ()
    follow: Callable[[str, dict], list[Req]] | None = None
    supported: bool = True
    follow_all: Callable[[list[dict]], list[Req]] | None = None  # live and replay: asked once, after every planned question is answered


def _follow(path: str, doc: dict) -> list[Req]:
    return _checks_of_current(doc) if path == f"{C}/versions" else []


C03_PRODUCTS = ("concentrate", "apt", "ferro_tungsten", "metal")  # the C-01 forms C-03 covers for tungsten
PARTNER_CAP = 250  # requests in one C-03 read; above it only the largest importers are followed
PARTNER_COVER = 0.95
_PARTNER_KEY = re.compile(rf"direction=imports&product=({'|'.join(C03_PRODUCTS)})&year=\d{{4}}")


def is_partner_path(path: str) -> bool:
    return path.startswith(f"{C}/trade/countries/") and path.endswith("/partners")


def _tonnes(row: dict) -> float:
    try:
        return float((row.get("imports_t") or {}).get("value"))
    except (TypeError, ValueError):
        return 0.0


def _largest(rows: list[dict]) -> list[dict]:
    """The largest importers that together cover PARTNER_COVER of the reported imports."""
    total, got, out = sum(map(_tonnes, rows)), 0.0, []
    for r in sorted(rows, key=_tonnes, reverse=True):
        if got >= total * PARTNER_COVER:
            break
        out.append(r)
        got += _tonnes(r)
    return out


def c03_partner_requests(docs: list[dict]) -> list[Req]:
    """Each importer's partner list, for the product and year its dependency answer gave. Never a year of our own."""
    groups = []
    for doc in docs:
        meta = doc.get("meta") or {}
        rows = [r for r in (doc.get("data") or []) if isinstance(r, dict) and r.get("country")]
        if meta.get("product") and meta.get("year") and rows:
            groups.append((str(meta["product"]), str(meta["year"]), rows))
    fixed = len(C03_PRODUCTS) + 3  # dependency per product, world, one country, coverage
    if fixed + sum(len(rows) for _, _, rows in groups) > PARTNER_CAP:
        groups = [(p, y, _largest(rows)) for p, y, rows in groups]
    return [Req(f"{C}/trade/countries/{r['country']}/partners", (("direction", "imports"), ("product", p), ("year", y))) for p, y, rows in groups for r in rows]


PRODUCTS: tuple[Product, ...] = (
    Product("health", "src-credibl-health", "Credibl platform health", 72, 1440, (Req("/v1/health"),)),
    Product("c01", "src-credibl-c01_commodity_reference", "Credibl C-01 Commodity reference", 504, 10080,
            (Req("/v1/commodities"), Req(C), Req(f"{C}/versions"), Req(f"{C}/forms"), Req(f"{C}/forms/apt"),
             Req(f"{C}/codes", (("system", "hs6"),)),
             Req(f"{C}/convert", (("value", "20"), ("from", "t_product"), ("to", "mtu_wo3"), ("grade", "0.65")))), _follow),  # built to draft v0.1, check on first live call
    Product("c02", "src-credibl-c02_country_supply", "Credibl C-02 Country supply", 72, 1440,
            (Req(f"{C}/countries", (("year", "2025"),)), Req(f"{C}/countries", (("year", "2021"),)),
             Req(f"{C}/countries/CN"),  # built to draft v0.1, check on first live call; Country view still reads the list
             Req(f"{C}/production", (("from", "2021"), ("to", "2025"))),
             Req(f"{C}/concentration", (("from", "2021"), ("to", "2025"))), Req(f"{C}/reserves"), Req(f"{C}/editions"))),
    Product("c03", "src-credibl-c03_trade_flows", "Credibl C-03 Trade flows", 72, 1440,
            (Req(f"{C}/trade/countries/US/partners", (("direction", "imports"), ("product", "apt"), ("year", "2025"))),
             Req(f"{C}/trade/countries/CN/partners", (("direction", "imports"), ("product", "concentrate"), ("year", "2025"))),
             Req(f"{C}/trade/countries/CN"),
             Req(f"{C}/trade/dependency", (("product", "apt"), ("year", "2025"), ("source", "CN")), 8, 1),
             Req(f"{C}/trade/world", (("product", "concentrate"), ("direction", "exports"), ("year", "2025")), 10),
             Req(f"{C}/trade/coverage", (("country", "CN"),))), follow_all=c03_partner_requests),
    Product("c04", "src-credibl-c04_price_references", "Credibl C-04 Price references", 72, 1440,
            (Req(f"{C}/prices"), Req(f"{C}/prices/eu_import_uv_ferro_tungsten", (("from", "2026-07"), ("to", "2026-09"))),
             Req(f"{C}/prices/eu_import_uv_tungstates", (("from", "2025-10"), ("to", "2025-12"))),
             Req(f"{C}/prices/eu_import_uv_ferro_tungsten/volatility", (("to", "2026-09"),)))),
    Product("c05", "src-credibl-c05_registry", "Credibl C-05 Producer and asset registry", 72, 1440,
            (Req(f"{C}/sites"), Req(f"{C}/sites/summary"),
             Req(f"{C}/sites/gb-hemerdon"), Req(f"{C}/sites/kr-sangdong"),  # built to draft v0.1, check on first live call
             Req(f"{C}/sites/cn-shizhuyuan"), Req(f"{C}/sites/vn-nui-phao-refinery"))),
    Product("c07", "src-credibl-c07_risk_scores", "Credibl C-07 Risk scores", 72, 1440,
            (Req(f"{C}/scores/countries"), Req(f"{C}/scores/methodology"), Req(f"{C}/scores/producers"),
             Req(f"{C}/scores/history", (("subject", "country:CN"),)), Req(f"{C}/scores/history", (("subject", "country:RU"),)),
             Req(f"{C}/scores/countries/CN"), Req(f"{C}/scores/countries/RU"), Req(f"{C}/scores/countries/KR"))),  # live answered 404 for the two producer-score detail paths
    Product("c09", "src-credibl-c09_entities", "Credibl C-09 Sanctions and entities", 72, 1440, (Req(f"{C}/entities", pages=1),)),  # live follows next_cursor to the end; replay serves the pages that were saved
    Product("c08", "src-credibl-c08_export_controls", "Credibl C-08 Export controls", 72, 1440,
            (Req(f"{C}/export-controls/notices"), Req(f"{C}/export-controls/measures"), Req(f"{C}/export-controls/methodology"))),
    Product("c11", "src-credibl-c11_sea_routes", "Credibl C-11 Sea routes", 72, 1440,
            (Req(f"{C}/sea-routes/lanes"), Req(f"{C}/sea-routes/chokepoints"), Req(f"{C}/sea-routes/methodology"))),
    Product("c12", "src-credibl-c12_site_hazard", "Credibl C-12 Site hazard", 72, 1440,
            (Req(f"{C}/site-hazards"), Req(f"{C}/site-hazards/methodology"))),
)
BY_KEY = {p.key: p for p in PRODUCTS}
SOURCE_IDS = tuple(p.source_id for p in PRODUCTS)


def enabled(settings: Settings, p: Product) -> bool:
    return p.supported and bool(getattr(settings, f"credibl_{p.key}_enabled", False))


def minutes(settings: Settings, p: Product) -> int:
    return max(1, int(getattr(settings, f"credibl_{p.key}_minutes", p.default_minutes)))


def latest_supply_year(*, now: datetime, editions: dict | None = None) -> int:
    """Latest year the C-02 editions cover, or the year before `now` when editions are not stored yet."""
    years: list[int] = []
    for row in (editions or {}).get("data") or []:
        if isinstance(row, dict):
            years.extend(int(y) for y in (row.get("covers_years") or []) if str(y).isdigit() or isinstance(y, int))
    return max(years) if years else now.year - 1


def rolling_months(now: datetime, n: int = 3) -> tuple[str, str]:
    """The last `n` complete calendar months before `now`, as YYYY-MM from and to."""
    y, m = now.year, now.month - 1
    if m == 0:
        y, m = y - 1, 12
    end = f"{y:04d}-{m:02d}"
    for _ in range(n - 1):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return f"{y:04d}-{m:02d}", end


def live_plan(product: Product, *, now: datetime, editions: dict | None = None) -> tuple[Req, ...]:
    """Live requests: latest year, rolling months, every page (pages is never set)."""
    year = latest_supply_year(now=now, editions=editions)
    start, end = year - 4, year
    frm, to = rolling_months(now)
    y = str(year)
    if product.key == "health":
        return (Req("/v1/health"),)
    if product.key == "c01":
        return product.plan
    if product.key == "c02":
        years = sorted({year, *range(2021, year)})
        countries = tuple(Req(f"{C}/countries", (("year", str(yy)),)) for yy in years)
        return countries + (
            Req(f"{C}/countries/CN"),  # built to draft v0.1, check on first live call
            Req(f"{C}/production", (("from", str(start)), ("to", str(end)))),
            Req(f"{C}/concentration", (("from", str(start)), ("to", str(end)))),
            Req(f"{C}/reserves"),
            Req(f"{C}/editions"),
        )
    if product.key == "c03":  # no year: Credibl answers with the newest it serves
        return tuple(Req(f"{C}/trade/dependency", (("product", p), ("source", "CN"))) for p in C03_PRODUCTS) + (
            Req(f"{C}/trade/world", (("product", "concentrate"), ("direction", "exports"))),
            Req(f"{C}/trade/countries/CN"),
            Req(f"{C}/trade/coverage", (("country", "CN"),)),
        )
    if product.key == "c04":
        return (
            Req(f"{C}/prices"),
            Req(f"{C}/prices/eu_import_uv_ferro_tungsten", (("from", frm), ("to", to))),
            Req(f"{C}/prices/eu_import_uv_tungstates", (("from", frm), ("to", to))),
            Req(f"{C}/prices/eu_import_uv_ferro_tungsten/volatility", (("to", to),)),
        )
    return product.plan


def plan_for(product: Product, mode: str, *, now: datetime, editions: dict | None = None) -> tuple[Req, ...]:
    """Replay and http use the live plan; mock keeps the saved-sample plan.

    A stub product used by a test keeps the plan the test gave it.
    """
    if mode == "simulated":
        return product.plan
    registered = BY_KEY.get(product.key)
    if registered is None or product.plan != registered.plan:
        return product.plan
    if mode in ("sample", "live"):
        return live_plan(product, now=now, editions=editions)
    return product.plan


def known_paths(product: Product, *, now: datetime) -> set[str]:
    paths = {r.path for r in product.plan} | {r.path for r in live_plan(product, now=now)}
    if product.key == "c01":
        paths.add(f"{C}/versions")  # follow-up checks sit under /versions/{version}/checks
    return paths


def path_allowed(product: Product, path: str, *, now: datetime) -> bool:
    if path in known_paths(product, now=now):
        return True
    if product.key == "c01" and path.startswith(f"{C}/versions/") and path.endswith("/checks"):
        return True
    # Prefixes for draft v0.1 item paths: a stored answer is served; a missing one is 404, never a sample.
    if product.key == "c03" and is_partner_path(path):
        return True
    if product.key == "c02" and path.startswith(f"{C}/countries/") and path != f"{C}/countries":
        return True
    if product.key == "c05" and path.startswith(f"{C}/sites/") and path != f"{C}/sites/summary":
        return True
    if product.key == "c09" and path.startswith(f"{C}/entities/") and (rest := path[len(f"{C}/entities/"):]) and "/" not in rest:
        return True  # one company: a stored answer is served, a missing one is 404
    if product.key == "c05" and path == f"{C}/publications":
        return True  # the registry's published versions, read with the health poll
    # One notice, one measure, one lane, one site: a stored answer is served, a missing one is 404.
    if product.key == "c08" and (path.startswith(f"{C}/export-controls/notices/") or path.startswith(f"{C}/export-controls/measures/")):
        return True
    if product.key == "c11" and (path.startswith(f"{C}/sea-routes/lanes/") or path.startswith(f"{C}/sea-routes/chokepoints/")):
        return True
    if product.key == "c12" and path.startswith(f"{C}/site-hazards/") and path != f"{C}/site-hazards/methodology":
        return True
    if product.key == "c07" and (path.startswith(f"{C}/scores/countries/") or path.startswith(f"{C}/scores/producers/")):
        return True
    return False
