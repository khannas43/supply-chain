"""Settings checks. The messages match validate* in frontend/src/prototype/settings.ts."""

from copy import deepcopy

DIMS = (
    ("price", "Price"),
    ("security", "Security"),
    ("logistics", "Logistics"),
    ("geo", "Geo & reg."),
)

TIER_OPTIONS = {
    "unconfirmed": "Not confirmed: show ratings only",
    "business": "Business tier: show numeric scores",
}

CAP_RULE = 2  # once this marker is stored, a comparisonLimit of 10 is never auto-coerced to null

DEFAULTS: dict = {
    "comparisonLimit": None,
    "greenBelow": 2.5,
    "redAbove": 3.5,
    "minCoverage": 0.7,
    "priceGoodPct": 0.95,
    "priceBadPct": 1.15,
    "weightMin": 0,
    "weightMax": 100,
    "weights": {"price": 30, "security": 30, "logistics": 15, "geo": 25},
    "profiles": [
        {"id": "balanced", "label": "Balanced", "weights": {"price": 25, "security": 25, "logistics": 25, "geo": 25}},
        {"id": "cost", "label": "Cost-led", "weights": {"price": 50, "security": 20, "logistics": 10, "geo": 20}},
        {"id": "security", "label": "Security-led", "weights": {"price": 15, "security": 45, "logistics": 15, "geo": 25}},
    ],
    "worldMonitorTier": "unconfirmed",
}


def defaults() -> dict:
    return deepcopy(DEFAULTS)


def _num(v: object) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _whole(v: object) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def cap_text(n: object) -> str:
    return "No cap" if n is None else str(n)


def deliberate_cap_ten(log: object) -> bool:
    if not isinstance(log, list):
        return False
    for entry in log:
        if not isinstance(entry, dict):
            continue
        if entry.get("setting") in ("Comparison limit", "Comparison cap") and entry.get("to") == "10":
            return True
    return False


def migrate_settings_doc(value: dict | None) -> tuple[dict | None, bool]:
    """Coerce a stored default 10 to no cap once, then remember that in capRule."""
    if not value:
        return value, False
    out = dict(value)
    cap_rule = int(out.get("capRule") or 0)
    if cap_rule >= CAP_RULE:
        return out, False
    if out.get("comparisonLimit") == 10 and not deliberate_cap_ten(out.get("log")):
        out["comparisonLimit"] = None
        out["capRule"] = CAP_RULE
        return out, True
    return out, False


def validate_limit(n: object) -> str | None:
    if n is None:
        return None
    if not _whole(n):
        return "Enter a whole number."
    assert isinstance(n, int)
    if n < 2:
        return "The limit must be at least 2: a comparison needs two suppliers."
    if n > 1000:
        return "The cap cannot exceed 1000."
    return None


def validate_bands(green: object, red: object) -> str | None:
    if not _num(green) or not _num(red):
        return "Enter both band values."
    assert isinstance(green, (int, float)) and isinstance(red, (int, float))
    if green < 1 or red > 5:
        return "Bands must lie between 1 and 5."
    if green >= red:
        return "Green must be below red."
    return None


def validate_coverage_fraction(frac: object) -> str | None:
    if not _num(frac):
        return "Enter a whole percentage."
    assert isinstance(frac, (int, float))
    pct = frac * 100
    if abs(pct - round(pct)) > 1e-6:
        return "Enter a whole percentage."
    whole = round(pct)
    if whole < 50 or whole > 100:
        return "The minimum must be between 50% and 100%."
    return None


def validate_price_scale(good: object, bad: object) -> str | None:
    if not _num(good) or not _num(bad):
        return "Enter both percentages."
    assert isinstance(good, (int, float)) and isinstance(bad, (int, float))
    if good <= 0 or good >= bad:
        return "The best-score level must be below the worst-score level."
    return None


def _weights(value: object) -> dict:
    return value if isinstance(value, dict) else {}


def w_outside(w: dict, lo: object, hi: object) -> list[str]:
    bad = []
    for key, short in DIMS:
        val = w.get(key)
        if not _num(val) or not (lo <= val <= hi):  # type: ignore[operator]
            bad.append(short)
    return bad


def validate_weight_range(lo: object, hi: object, defaults_w: dict, profiles: list) -> str | None:
    if not _whole(lo) or not _whole(hi):
        return "Enter whole percentages."
    assert isinstance(lo, int) and isinstance(hi, int)
    if lo < 0 or hi > 100 or lo > hi:
        return "The range must satisfy 0 ≤ least ≤ most ≤ 100."
    bad = w_outside(defaults_w, lo, hi)
    if bad:
        return f"Default weightings fall outside the range for: {', '.join(bad)}. Change them first or widen the range."
    for profile in profiles:
        label = profile.get("label") if isinstance(profile, dict) else ""
        weights = _weights(profile.get("weights") if isinstance(profile, dict) else None)
        if w_outside(weights, lo, hi):
            return f"The “{label}” profile falls outside the range. Change it first or widen the range."
    return None


def validate_weights(w: object, lo: object, hi: object) -> str | None:
    weights = _weights(w)
    if not all(_whole(weights.get(key)) for key, _ in DIMS):
        return "Weights must be whole percentages."
    total = sum(weights[key] for key, _ in DIMS)
    if total != 100:
        return f"Weights total {total}%; they must total 100%."
    bad = w_outside(weights, lo, hi)
    if bad:
        return f"Outside the allowed range of {lo}% to {hi}% for: {', '.join(bad)}."
    return None


def validate_profiles(ps: object, lo: object, hi: object) -> str | None:
    if not isinstance(ps, list):
        return "Every profile needs a name."
    labels: set[str] = set()
    for profile in ps:
        if not isinstance(profile, dict):
            return "Every profile needs a name."
        name = str(profile.get("label", "")).strip()
        if not name:
            return "Every profile needs a name."
        if name.lower() in labels:
            return f"Two profiles are called “{name}”."
        labels.add(name.lower())
        err = validate_weights(profile.get("weights"), lo, hi)
        if err:
            return f"{name}: {err}"
    return None


def validate_tier(tier: object) -> str | None:
    if tier not in TIER_OPTIONS:
        return "Choose a licence tier."
    return None


def normalize(body: dict) -> dict:
    profiles = []
    for profile in body.get("profiles") or []:
        if not isinstance(profile, dict):
            profiles.append(profile)
            continue
        profiles.append({**profile, "label": str(profile.get("label", "")).strip()})
    return {**body, "profiles": profiles}


def validate_change(old: dict, new: dict) -> str | None:
    """Check a save the way the screen does: a new range is judged against the weights already stored."""
    err = validate_limit(new.get("comparisonLimit"))
    if err:
        return err
    err = validate_bands(new.get("greenBelow"), new.get("redAbove"))
    if err:
        return err
    err = validate_coverage_fraction(new.get("minCoverage"))
    if err:
        return err
    err = validate_price_scale(new.get("priceGoodPct"), new.get("priceBadPct"))
    if err:
        return err
    err = validate_tier(new.get("worldMonitorTier"))
    if err:
        return err
    if (new.get("weightMin"), new.get("weightMax")) != (old.get("weightMin"), old.get("weightMax")):
        err = validate_weight_range(new.get("weightMin"), new.get("weightMax"), _weights(old.get("weights")), old.get("profiles") or [])
        if err:
            return err
    if new.get("weights") != old.get("weights"):
        err = validate_weights(new.get("weights"), new.get("weightMin"), new.get("weightMax"))
        if err:
            return err
    return validate_profiles(new.get("profiles"), new.get("weightMin"), new.get("weightMax"))


def _w_text(w: dict) -> str:
    return " · ".join(f"{short} {w[key]}%" for key, short in DIMS)


def _pct_round(frac: float) -> str:
    return str(int(round(frac * 100)))


def _pct_exact(frac: float) -> str:
    pct = frac * 100
    rounded = round(pct)
    if abs(pct - rounded) < 1e-8:
        return str(int(rounded))
    return f"{pct:.8f}".rstrip("0").rstrip(".")


def change_entries(old: dict, new: dict) -> list[dict]:
    entries: list[dict] = []

    def add(setting: str, frm: str, to: str) -> None:
        entries.append({"setting": setting, "from": frm, "to": to})

    if old["comparisonLimit"] != new["comparisonLimit"]:
        add("Comparison cap", cap_text(old["comparisonLimit"]), cap_text(new["comparisonLimit"]))
    if old["greenBelow"] != new["greenBelow"]:
        add("Green below", str(old["greenBelow"]), str(new["greenBelow"]))
    if old["redAbove"] != new["redAbove"]:
        add("Red above", str(old["redAbove"]), str(new["redAbove"]))
    if old["minCoverage"] != new["minCoverage"]:
        add("Minimum data to rank", f"{_pct_round(old['minCoverage'])}%", f"{_pct_exact(new['minCoverage'])}%")
    if old["priceGoodPct"] != new["priceGoodPct"]:
        add("Price score 1 at or below", f"{_pct_round(old['priceGoodPct'])}% of reference", f"{_pct_exact(new['priceGoodPct'])}% of reference")
    if old["priceBadPct"] != new["priceBadPct"]:
        add("Price score 5 at or above", f"{_pct_round(old['priceBadPct'])}% of reference", f"{_pct_exact(new['priceBadPct'])}% of reference")
    if old["weightMin"] != new["weightMin"] or old["weightMax"] != new["weightMax"]:
        add("Buyer weight range", f"{old['weightMin']}% to {old['weightMax']}%", f"{new['weightMin']}% to {new['weightMax']}%")
    if old["worldMonitorTier"] != new["worldMonitorTier"]:
        add("World Monitor display tier", TIER_OPTIONS[old["worldMonitorTier"]], TIER_OPTIONS[new["worldMonitorTier"]])
    if any(old["weights"][key] != new["weights"][key] for key, _ in DIMS):
        add("Default weightings", _w_text(old["weights"]), _w_text(new["weights"]))

    before = {p["id"]: p for p in old["profiles"]}
    for profile in new["profiles"]:
        prev = before.pop(profile["id"], None)
        if prev is None:
            add(f"Weighting profile “{profile['label']}”", "not present", _w_text(profile["weights"]))
        elif prev["label"] != profile["label"] or any(prev["weights"][key] != profile["weights"][key] for key, _ in DIMS):
            add(f"Weighting profile “{profile['label']}”", f"{prev['label']}: {_w_text(prev['weights'])}", _w_text(profile["weights"]))
    for prev in before.values():
        add(f"Weighting profile “{prev['label']}”", _w_text(prev["weights"]), "removed")
    return entries


def tunables_of(value: dict | None) -> dict:
    base = defaults()
    if not value:
        return base
    migrated, _ = migrate_settings_doc(value)
    value = migrated if migrated is not None else value
    for key in base:
        if key in value:
            base[key] = value[key]
    return base
