"""The Credibl products this build knows: their source rows, switches, cadence and what a poll asks for.

The plan of a product is the set of requests the draft pack shows. The screens decide the real windows and subjects in a later wave.
C-09 (sanctions and entities) and C-12 (site hazard) have a source row only: nothing reads them yet.
"""

from dataclasses import dataclass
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


def _follow(path: str, doc: dict) -> list[Req]:
    return _checks_of_current(doc) if path == f"{C}/versions" else []


PRODUCTS: tuple[Product, ...] = (
    Product("health", "src-credibl-health", "Credibl platform health", 72, 1440, (Req("/v1/health"),)),
    Product("c01", "src-credibl-c01_commodity_reference", "Credibl C-01 Commodity reference", 504, 10080,
            (Req("/v1/commodities"), Req(C), Req(f"{C}/versions"), Req(f"{C}/forms"), Req(f"{C}/codes", (("system", "hs6"),))), _follow),
    Product("c02", "src-credibl-c02_country_supply", "Credibl C-02 Country supply", 72, 1440,
            (Req(f"{C}/countries", (("year", "2025"),)), Req(f"{C}/production", (("from", "2021"), ("to", "2025"))),
             Req(f"{C}/concentration", (("from", "2021"), ("to", "2025"))), Req(f"{C}/reserves"), Req(f"{C}/editions"))),
    Product("c03", "src-credibl-c03_trade_flows", "Credibl C-03 Trade flows", 72, 1440,
            (Req(f"{C}/trade/countries/US/partners", (("direction", "imports"), ("product", "apt"), ("year", "2025"))),
             Req(f"{C}/trade/countries/CN/partners", (("direction", "imports"), ("product", "concentrate"), ("year", "2025"))),
             Req(f"{C}/trade/countries/CN"),
             Req(f"{C}/trade/dependency", (("product", "apt"), ("year", "2025"), ("source", "CN")), 8, 1),
             Req(f"{C}/trade/world", (("product", "concentrate"), ("direction", "exports"), ("year", "2025")), 10),
             Req(f"{C}/trade/coverage", (("country", "CN"),)))),
    Product("c04", "src-credibl-c04_price_references", "Credibl C-04 Price references", 72, 1440,
            (Req(f"{C}/prices"), Req(f"{C}/prices/eu_import_uv_ferro_tungsten", (("from", "2026-07"), ("to", "2026-09"))),
             Req(f"{C}/prices/eu_import_uv_tungstates", (("from", "2025-10"), ("to", "2025-12"))),
             Req(f"{C}/prices/eu_import_uv_ferro_tungsten/volatility", (("to", "2026-09"),)))),
    Product("c05", "src-credibl-c05_registry", "Credibl C-05 Producer and asset registry", 72, 1440, (Req(f"{C}/sites"), Req(f"{C}/sites/summary"))),
    Product("c07", "src-credibl-c07_risk_scores", "Credibl C-07 Risk scores", 72, 1440,
            (Req(f"{C}/scores/countries"), Req(f"{C}/scores/methodology"), Req(f"{C}/scores/producers"),
             Req(f"{C}/scores/history", (("subject", "country:CN"),)), Req(f"{C}/scores/history", (("subject", "country:RU"),)))),
    Product("c09", "src-credibl-c09_entities", "Credibl C-09 Sanctions and entities", 72, 1440, supported=False),
    Product("c12", "src-credibl-c12_site_hazard", "Credibl C-12 Site hazard", 72, 1440, supported=False),
)
BY_KEY = {p.key: p for p in PRODUCTS}
SOURCE_IDS = tuple(p.source_id for p in PRODUCTS)


def enabled(settings: Settings, p: Product) -> bool:
    return p.supported and bool(getattr(settings, f"credibl_{p.key}_enabled", False))


def minutes(settings: Settings, p: Product) -> int:
    return max(1, int(getattr(settings, f"credibl_{p.key}_minutes", p.default_minutes)))
