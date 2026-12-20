"""Turn a stored live answer into the shape the screens already read. Screen copy stays as it is."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

LICENCE_NOT_STATED = "Licence not stated"

INDICATOR_MAP = {
    "mine_share": "mine_production_share",
    "reserve_years": "reserve_years",
    "feedstock_reliance": "feedstock_import_reliance",
    "export_controls": "export_controls",
    "organised_violence": "organised_violence",
}
INDICATOR_LABEL = {
    "mine_production_share": "Supply share",
    "reserve_years": "Reserve years",
    "feedstock_import_reliance": "Import reliance",
    "export_controls": "Export controls",
    "organised_violence": "Conflict",
}


def _licence(v: Any) -> Any:
    return LICENCE_NOT_STATED if v is None else v


def _walk_licence(o: Any) -> None:
    if isinstance(o, dict):
        if "licence" in o and o["licence"] is None:
            o["licence"] = LICENCE_NOT_STATED
        for v in o.values():
            _walk_licence(v)
    elif isinstance(o, list):
        for v in o:
            _walk_licence(v)


def _stringify_figures(o: Any) -> None:
    if isinstance(o, dict):
        if "value" in o and "method" in o and isinstance(o["value"], (int, float)) and not isinstance(o["value"], bool):
            o["value"] = str(o["value"])
        for v in o.values():
            _stringify_figures(v)
    elif isinstance(o, list):
        for v in o:
            _stringify_figures(v)


def _map_indicator(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    return INDICATOR_MAP.get(raw, raw)


def _adapt_ingredient(ing: dict) -> None:
    mapped = _map_indicator(ing.get("indicator"))
    if mapped:
        ing["indicator"] = mapped
    if not ing.get("name") and mapped in INDICATOR_LABEL:
        ing["name"] = INDICATOR_LABEL[mapped]
    tax = ing.get("taxonomy")
    if isinstance(tax, dict):
        reg = tax.get("register")
        if isinstance(reg, list):
            for row in reg:
                if isinstance(row, dict) and "code" in row and "level1" not in row:
                    row["level1"] = row.get("code")
                    row["level2"] = row.get("name")


def _adapt_score_row(row: dict, meta: dict) -> None:
    if "computed_at" not in row or row.get("computed_at") in (None, ""):
        month = meta.get("month") or row.get("month")
        if month:
            row["computed_at"] = month if "T" in str(month) else f"{month}-01T00:00:00Z"
    cov = row.get("coverage")
    if isinstance(cov, dict) and isinstance(cov.get("missing"), list):
        missing = []
        for item in cov["missing"]:
            if isinstance(item, str):
                mapped = _map_indicator(item) or item
                missing.append({"indicator": mapped, "reason": row.get("missing_reason") or "not_available"})
            elif isinstance(item, dict):
                mapped = _map_indicator(item.get("indicator"))
                if mapped:
                    item = {**item, "indicator": mapped}
                missing.append(item)
        cov["missing"] = missing
    for ing in row.get("ingredients") or []:
        if isinstance(ing, dict):
            _adapt_ingredient(ing)


def _c04_series(data: Any) -> None:
    if not isinstance(data, list):
        return
    for row in data:
        if isinstance(row, dict) and "licence" in row:
            row["licence"] = _licence(row.get("licence"))


def _c05_release(meta: dict) -> None:
    if meta.get("release"):
        return
    sources = meta.get("sources") if isinstance(meta.get("sources"), list) else []
    for src in sources:
        if isinstance(src, dict) and src.get("latest_release"):
            meta["release"] = src["latest_release"]
            return


def _null_figure(reason: str, unit: str | None = None) -> dict:
    fig = {"value": None, "method": None, "missing_reason": reason, "confidence": None, "source": None, "stale": False}
    if unit:
        fig["unit"] = unit
    return fig


def _c03_unpublished(doc: dict) -> None:
    """Screens read meta.total.tungsten_t. An unpublished live answer has no total; keep it null with the answer's reason."""
    meta = doc.get("meta") if isinstance(doc.get("meta"), dict) else {}
    if doc.get("data") is None:
        doc["data"] = []
    if meta.get("direction") and not isinstance(meta.get("total"), dict):
        reason = meta.get("unavailable_reason") or "not_yet_published"
        meta["total"] = {"tungsten_t": _null_figure(reason, "t_w"), "unit_value": _null_figure(reason)}
        doc["meta"] = meta


def _c07_history(doc: dict) -> None:
    data = doc.get("data")
    if not (isinstance(data, list) and data and all(isinstance(r, dict) for r in data)):
        return
    if not all(isinstance(r.get("subject"), dict) and r.get("month") for r in data):
        return
    subjects = {r["subject"].get("id") for r in data}
    months = {r.get("month") for r in data}
    if len(subjects) != 1 or len(months) < 2:
        return
    newest_first = sorted(data, key=lambda r: str(r.get("month") or ""), reverse=True)
    first = newest_first[0]
    doc["data"] = {
        "id": first.get("id"),
        "subject": first.get("subject"),
        "methodology_version": first.get("methodology_version") or (doc.get("meta") or {}).get("methodology_version"),
        "months": newest_first,
    }


def _c07_methodology(doc: dict) -> None:
    data = doc.get("data")
    if not (isinstance(data, list) and data and all(isinstance(r, dict) and "version" in r and "status" in r for r in data)):
        return
    country = next((r for r in data if r.get("subject") == "country"), data[0])
    doc["data"] = country


def adapt_envelope(product: str, doc: dict) -> dict:
    """A copy of the stored answer, in the shape the screens already read."""
    out = deepcopy(doc)
    data, meta = out.get("data"), out.get("meta") if isinstance(out.get("meta"), dict) else {}
    _stringify_figures(out)
    _walk_licence(out)
    if product == "c03":
        _c03_unpublished(out)
        data, meta = out.get("data"), out.get("meta") if isinstance(out.get("meta"), dict) else {}
    if product == "c04":
        _c04_series(data)
    if product == "c05":
        _c05_release(meta)
    if product == "c07":
        _c07_history(out)
        _c07_methodology(out)
        data, meta = out.get("data"), out.get("meta") if isinstance(out.get("meta"), dict) else {}
        rows = data if isinstance(data, list) else [data] if isinstance(data, dict) else []
        for row in rows:
            if isinstance(row, dict) and ("ingredients" in row or "coverage" in row):
                _adapt_score_row(row, meta)
        if isinstance(data, dict) and isinstance(data.get("months"), list):
            for m in data["months"]:
                if isinstance(m, dict):
                    _adapt_score_row(m, meta)
    out["meta"] = meta
    return out
