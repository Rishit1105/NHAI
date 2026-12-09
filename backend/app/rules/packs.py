"""Rule packs: YAML files that switch rules on or off, change the severity a rule raises, and set PRAMAAN's own tolerances.

What a pack can change is limited on purpose. Limits that come from IRC or MoRTH stay in the rule code next to the clause they
cite, so no pack can quietly change what a code says. A pack can only change:
  - whether a rule runs                      rules: {DRG-02: {enabled: false}}
  - the severity of what it raises           rules: {CST-01: {severity: Minor}}
  - tolerances and screening ranges that PRAMAAN set itself (PARAMS below), such as how far apart a drawing and a schedule
    chainage may be, or the rate range a BOQ item is screened against

The built-in pack "default" is generated from the code, so it always lists every rule. Packs written by an office are kept in
data/rulepacks/. The active pack is part of the engine version, so changing it re-runs every review on next use.
"""
from __future__ import annotations

import contextvars
import hashlib
import json
import re
from pathlib import Path

import yaml

from ..config import DATA

DIR = DATA / "rulepacks"
SEVERITIES = ("Critical", "Major", "Minor", "Advisory")
NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")

# key: (default, minimum, maximum, unit, what it is)
PARAMS: dict[str, tuple] = {
    "drawings.same_structure_m": (500.0, 50.0, 5000.0, "m", "A drawing and a schedule row of one kind within this distance are taken to be the same structure"),
    "drawings.chainage_tolerance_m": (10.0, 0.0, 500.0, "m", "Drawing and schedule chainages further apart than this are reported"),
    "drawings.length_tolerance_m": (0.05, 0.0, 5.0, "m", "Span and length differences larger than this are reported"),
    "boq.group_after": (5, 1, 100, "findings", "Past this many findings of one kind in a sheet, they are reported as one"),
    "boq.cost_per_sqm": ([4000, 20000], 100, 200000, "₹/m²", "Civil cost per square metre of main carriageway outside this range is reported"),
}
RATE_KEY = "boq.rates"      # {item name: [low, high]}, overriding the screening range of a BOQ item in rules/boq.py RATES

_CUR: contextvars.ContextVar[dict | None] = contextvars.ContextVar("rulepack", default=None)


class PackError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


# ------------------------------------------------------------------ reading

def rate_items() -> list[str]:
    from .boq import RATES
    return [r[0] for r in RATES]


def default() -> dict:
    from .engine import RULES
    return {"name": "default", "description": "Every rule on, at the severity in the code, with PRAMAAN's own tolerances.",
            "rules": {r.id: {"enabled": True} for r in RULES}, "params": {k: v[0] for k, v in PARAMS.items()}}


def default_yaml() -> str:
    from .boq import RATES
    from .engine import RULES
    out = ["# PRAMAAN rule pack. Copy this, change what you need, and save it under a new name.",
           "# Limits taken from IRC and MoRTH are not here: they stay in the rule code with the clause they cite.",
           "name: default", "description: Every rule on, at the severity in the code, with PRAMAAN's own tolerances.", "", "rules:"]
    for r in RULES:
        out.append(f"  {r.id}: {{enabled: true}}    # {r.title}")
    out += ["", "params:"]
    for k, (v, lo, hi, unit, what) in PARAMS.items():
        out.append(f"  # {what} ({unit}; {lo} to {hi})")
        out.append(f"  {k}: {json.dumps(v)}")
    out += ["  # Screening rate ranges for BOQ items, in rupees per unit. Set by PRAMAAN, not a schedule of rates.", f"  {RATE_KEY}:"]
    for name, _, _, unit, lo, hi in RATES:
        out.append(f"    {name}: [{lo}, {hi}]    # per {unit}")
    return "\n".join(out) + "\n"


def parse(text: str) -> dict:
    try:
        d = yaml.safe_load(text)
    except yaml.YAMLError as e:
        m = getattr(e, "problem_mark", None)
        raise PackError([f"line {m.line + 1}: {getattr(e, 'problem', None) or e}" if m else f"Not valid YAML: {e}"])
    if not isinstance(d, dict):
        raise PackError(["A pack is a set of keys: name, description, rules and params."])
    errs = validate(d)
    if errs:
        raise PackError(errs)
    return d


def validate(d: dict) -> list[str]:
    from .engine import RULES
    ids = {r.id for r in RULES}
    errs = []
    for k in d:
        if k not in ("name", "description", "rules", "params", "based_on", "sor"):
            errs.append(f"{k}: not a pack key (use name, description, rules, params, sor)")
    if not isinstance(d.get("name"), str) or not NAME.match(d["name"]):
        errs.append("name: lower-case letters, digits and hyphens, up to 40 characters")
    rules = d.get("rules") or {}
    if not isinstance(rules, dict):
        errs.append("rules: must map rule ids to settings")
        rules = {}
    for rid, s in rules.items():
        if rid not in ids:
            errs.append(f"rules.{rid}: no rule has this id")
            continue
        if not isinstance(s, dict):
            errs.append(f"rules.{rid}: give {{enabled: true|false}} and/or {{severity: ...}}")
            continue
        for k, v in s.items():
            if k == "enabled" and not isinstance(v, bool):
                errs.append(f"rules.{rid}.enabled: true or false")
            elif k == "severity" and v not in SEVERITIES:
                errs.append(f"rules.{rid}.severity: one of {', '.join(SEVERITIES)}")
            elif k not in ("enabled", "severity"):
                errs.append(f"rules.{rid}.{k}: only enabled and severity can be set")
    errs += _sor_errors(d.get("sor"))
    params = d.get("params") or {}
    if not isinstance(params, dict):
        return errs + ["params: must map names to values"]
    for k, v in params.items():
        if k == RATE_KEY:
            if not isinstance(v, dict):
                errs.append(f"params.{k}: map item names to [low, high]")
                continue
            known = set(rate_items())
            for item, rng in v.items():
                if item not in known:
                    errs.append(f"params.{k}.{item}: no BOQ item has this name ({', '.join(sorted(known))})")
                elif not _range(rng, 0, 10_000_000):
                    errs.append(f"params.{k}.{item}: [low, high] with 0 ≤ low < high")
            continue
        if k not in PARAMS:
            errs.append(f"params.{k}: not a setting ({', '.join(PARAMS)}, {RATE_KEY})")
            continue
        dv, lo, hi, unit, _ = PARAMS[k]
        if isinstance(dv, list):
            if not _range(v, lo, hi):
                errs.append(f"params.{k}: [low, high] between {lo} and {hi} {unit}, low below high")
        elif isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
            errs.append(f"params.{k}: a number from {lo} to {hi} {unit}")
        elif isinstance(dv, int) and not isinstance(v, int):
            errs.append(f"params.{k}: a whole number")
    return errs


UNITS = ("cum", "sqm", "m", "nos", "t", "kg", "ls", "km")


def _sor_errors(sor) -> list[str]:
    """sor: {source: 'MoRTH SOR 2024, Karnataka', tolerance: 0.15, items: [{item: ..., unit: cum, rate: 330, code: '3.01'}]}"""
    if sor is None:
        return []
    if not isinstance(sor, dict):
        return ["sor: give source, tolerance and items"]
    errs = []
    for k in sor:
        if k not in ("source", "tolerance", "items"):
            errs.append(f"sor.{k}: only source, tolerance and items")
    if not isinstance(sor.get("source"), str) or not sor["source"].strip():
        errs.append("sor.source: name the schedule of rates and its year, so every finding can cite it")
    t = sor.get("tolerance", 0.15)
    if isinstance(t, bool) or not isinstance(t, (int, float)) or not 0 <= t <= 1:
        errs.append("sor.tolerance: a share from 0 to 1, e.g. 0.15 for 15 %")
    items = sor.get("items")
    if not isinstance(items, list) or not items:
        return errs + ["sor.items: a list of {item, unit, rate}"]
    for n, it in enumerate(items, 1):
        if not isinstance(it, dict):
            errs.append(f"sor.items[{n}]: give item, unit and rate")
            continue
        if not isinstance(it.get("item"), str) or len(it["item"].strip()) < 3:
            errs.append(f"sor.items[{n}].item: the item's description")
        if it.get("unit") not in UNITS:
            errs.append(f"sor.items[{n}].unit: one of {', '.join(UNITS)}")
        r = it.get("rate")
        if isinstance(r, bool) or not isinstance(r, (int, float)) or r <= 0:
            errs.append(f"sor.items[{n}].rate: a rate above zero, in rupees per unit")
        for k in it:
            if k not in ("item", "unit", "rate", "code"):
                errs.append(f"sor.items[{n}].{k}: only item, unit, rate and code")
    return errs


def sor_from_csv(text: str, source: str, tolerance: float = 0.15) -> dict:
    """a CSV with columns item, unit, rate (and code, if any) as a pack's sor section; raises PackError"""
    import csv
    import io
    rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))
    if not rows:
        raise PackError(["The CSV has no rows. Give a header row: item, unit, rate (and code)."])
    low = [{(k or "").strip().lower(): (v or "").strip() for k, v in r.items()} for r in rows]
    miss = [c for c in ("item", "unit", "rate") if c not in low[0]]
    if miss:
        raise PackError([f"The CSV needs the column(s) {', '.join(miss)}."])
    items, errs = [], []
    for n, r in enumerate(low, 2):
        try:
            rate = float(r["rate"].replace(",", ""))
        except ValueError:
            errs.append(f"row {n}: rate '{r['rate']}' is not a number")
            continue
        it = {"item": r["item"], "unit": r["unit"].lower(), "rate": rate}
        if r.get("code"):
            it["code"] = r["code"]
        items.append(it)
    sor = {"source": source, "tolerance": tolerance, "items": items}
    errs += _sor_errors(sor)
    if errs:
        raise PackError(errs[:20])
    return sor


def sor() -> dict | None:
    return current().get("sor")


def _range(v, lo, hi) -> bool:
    return (isinstance(v, list) and len(v) == 2 and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v)
            and lo <= v[0] < v[1] <= hi)


# ------------------------------------------------------------------ storing

def path(name: str) -> Path:
    if not NAME.match(name or ""):
        raise PackError(["name: lower-case letters, digits and hyphens, up to 40 characters"])
    return DIR / f"{name}.yaml"


def names() -> list[str]:
    return ["default"] + sorted(p.stem for p in DIR.glob("*.yaml") if p.stem != "default") if DIR.exists() else ["default"]


def text_of(name: str) -> str:
    if name == "default":
        return default_yaml()
    p = path(name)
    if not p.exists():
        raise KeyError(name)
    return p.read_text("utf-8")


def save(text: str) -> dict:
    d = parse(text)
    if d["name"] == "default":
        raise PackError(["name: 'default' is built in. Give your pack another name."])
    DIR.mkdir(parents=True, exist_ok=True)
    path(d["name"]).write_text(text, "utf-8")
    return d


def load(name: str) -> dict:
    return default() if name == "default" else parse(text_of(name))


def active_name() -> str:
    from .. import db
    n = db.get_setting("rulepack", "default")
    return n if n == "default" or path(n).exists() else "default"


def activate(name: str):
    from .. import db
    load(name)                 # refuse a pack that does not load
    db.set_setting("rulepack", name)


def fingerprint() -> str:
    """'' for the default pack, so the engine version does not change until another pack is chosen"""
    n = active_name()
    return "" if n == "default" else hashlib.sha1(text_of(n).encode()).hexdigest()[:8]


# ------------------------------------------------------------------ using, while rules run

def current() -> dict:
    p = _CUR.get()
    return p if p is not None else default()


def use(pack: dict | None):
    return _CUR.set(pack)


def reset(token):
    _CUR.reset(token)


def param(key: str):
    v = (current().get("params") or {}).get(key)
    return PARAMS[key][0] if v is None else v


def rate_range(item: str, lo: float, hi: float) -> tuple[float, float]:
    v = ((current().get("params") or {}).get(RATE_KEY) or {}).get(item)
    return (v[0], v[1]) if v else (lo, hi)


def setting(rule_id: str) -> dict:
    return (current().get("rules") or {}).get(rule_id) or {}
