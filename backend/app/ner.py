"""Engineering entities in DPR text: chainages, code references, clauses, quantities with units, pavement layers,
structure types and lane configurations. Rules, not a trained model: each pattern is written out here and measured on a
hand-labelled set in tests/data/ner_gold.jsonl (sentences written for the test, not taken from any DPR).
"""
from __future__ import annotations

import re
from collections import Counter

from .ingest.chainage import fmt_ch

NUM = r"\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?"
UNITS = {
    "km/h": "km/h", "kmph": "km/h", "km": "km", "mm": "mm", "cm": "cm", "m": "m", "mpa": "MPa", "kn": "kN", "%": "%", "cum": "m³", "m3": "m³", "m³": "m³",
    "sqm": "m²", "m2": "m²", "m²": "m²", "ha": "ha", "hectares": "ha", "hectare": "ha", "msa": "msa", "pcu": "PCU", "pcus": "PCU", "nos": "nos", "nos.": "nos",
    "tonnes": "t", "tonne": "t", "t": "t", "crore": "crore", "cr": "crore", "lakh": "lakh", "lakhs": "lakh",
}
PATTERNS = [
    ("CHAINAGE", re.compile(r"(?<![\d.+])(?:km\s*)?(\d{1,3})\s*\+\s*(\d{3}(?:\.\d+)?)(?!\d|\.\d)", re.I)),
    ("CODE", re.compile(r"\bIRC\s*[:\s]\s*(?:SP\s*[:\s]\s*)?\d+(?:\s*[-–]\s*(?:19|20)\d{2})?|\bMoRTH(?:'s)?\s+(?:Specifications?(?:\s+for\s+Road\s+and\s+Bridge\s+Works)?|Circular)"
                        r"|\bIS\s*[:\s]\s*\d{3,5}(?:\s*\(Part\s+[IVX\d]+\))?(?:\s*[-–:]\s*(?:19|20)\d{2})?|\bSchedule\s+[A-H]\b")),
    ("CLAUSE", re.compile(r"\b(?:Cl(?:ause)?\.?|Para(?:graph)?\.?|Section|Table|Fig(?:ure)?\.?|Annex(?:ure)?)\s*(?:\d+(?:\.\d+)*[A-Za-z]?|[A-Z]-?\d+(?:\.\d+)*)\b")),
    ("MONEY", re.compile(rf"(?:Rs\.?|INR|₹)\s*({NUM})\s*(crore|cr\b|lakhs?)?", re.I)),
    ("QUANTITY", re.compile(rf"(?<![\w.+])({NUM})\s*(km/h|kmph|km|mm|cm|MPa|kN|m³|m3|m²|m2|cum|sqm|hectares?|ha|msa|PCUs?|nos\.?|tonnes?|crore|lakhs?|%|m|t)(?![\w²³])", re.I)),
    ("LAYER", re.compile(r"\b(DBM|SDBC|BC|WMM|GSB|PQC|DLC|CTB|CTSB|SMA|tack coat|prime coat|Dense Bituminous Macadam|Bituminous Concrete|Wet Mix Macadam|Granular Sub-?base|Pavement Quality Concrete|Dry Lean Concrete)\b", re.I)),
    ("STRUCTURE", re.compile(r"\b((?:LVUP|SVUP|VUP|PUP|ROB|RUB)s?|flyovers?|interchanges?|toll plaza|underpass(?:es)?|(?:major|minor)\s+bridges?|(?:box|pipe|slab|HPC)\s+culverts?|culverts?)\b", re.I)),
    ("LANES", re.compile(r"\b(?:(two|four|six|eight|2|4|6|8)[- ]?lan(?:e|ing|ed)|([2468])L)\b", re.I)),
]
PRIORITY = {t: i for i, (t, _) in enumerate(PATTERNS)}
LAYER_NAMES = {"dense bituminous macadam": "DBM", "bituminous concrete": "BC", "wet mix macadam": "WMM", "granular sub-base": "GSB", "granular subbase": "GSB",
               "pavement quality concrete": "PQC", "dry lean concrete": "DLC"}
WORDS = {"two": 2, "four": 4, "six": 6, "eight": 8}


def _num(s: str) -> float:
    return float(s.replace(",", ""))


def _f(v: float) -> str:
    """a number as written, without exponents or trailing zeros"""
    return f"{v:,.3f}".rstrip("0").rstrip(".")


ACRO = {"vup", "lvup", "svup", "pup", "rob", "rub", "hpc"}


def _structure(s: str) -> str:
    s = re.sub(r"\s+", " ", s.lower())
    if s.endswith("passes"):
        s = s[:-2]
    elif s.endswith("s") and not s.endswith("ss"):
        s = s[:-1]
    return " ".join(w.upper() if w in ACRO else w for w in s.split())


def _norm(t: str, m: re.Match) -> str:
    s = m.group(0)
    if t == "CHAINAGE":
        return fmt_ch(int(m.group(1)) * 1000 + float(m.group(2)))
    if t == "CODE":
        return re.sub(r"\s*([:–-])\s*", lambda x: "-" if x.group(1) in "–-" else ":", re.sub(r"\s+", " ", s)).replace("IRC ", "IRC:").replace("SP ", "SP:")
    if t == "CLAUSE":
        return re.sub(r"\s+", " ", s)
    if t == "MONEY":
        v, u = _num(m.group(1)), (m.group(2) or "").lower()
        return f"₹{_f(v)} {'crore' if u.startswith('cr') else 'lakh' if u.startswith('lakh') else ''}".strip()
    if t == "QUANTITY":
        return f"{_f(_num(m.group(1)))} {UNITS.get(m.group(2).lower(), m.group(2))}"
    if t == "LAYER":
        return LAYER_NAMES.get(s.lower(), s.upper() if len(s) <= 5 else s.lower())
    if t == "STRUCTURE":
        return _structure(s)
    if t == "LANES":
        n = m.group(1) or m.group(2)
        return f"{WORDS.get(n.lower(), n)}-lane"
    return s


def tag(text: str) -> list[dict]:
    """entities in a piece of text, longest and highest-priority first where they overlap"""
    cands = []
    for t, rx in PATTERNS:
        for m in rx.finditer(text or ""):
            cands.append((m.start(), m.end(), t, m))
    cands.sort(key=lambda c: (PRIORITY[c[2]], -(c[1] - c[0]), c[0]))
    taken: list[tuple[int, int]] = []
    out = []
    for a, b, t, m in cands:
        if any(a < y and x < b for x, y in taken):
            continue
        taken.append((a, b))
        out.append({"type": t, "text": text[a:b], "start": a, "end": b, "norm": _norm(t, m)})
    return sorted(out, key=lambda e: e["start"])


def index(rows: list[dict], limit: int = 40) -> dict:
    """the entities of a whole DPR: per type, distinct values with how often they occur and where first"""
    seen: dict[str, Counter] = {}
    first: dict[tuple, dict] = {}
    for r in rows:
        text = " | ".join(r.get("cells") or [])
        for e in tag(text):
            seen.setdefault(e["type"], Counter())[e["norm"]] += 1
            first.setdefault((e["type"], e["norm"]), {"doc_title": r.get("doc_title"), "page": r.get("page"), "sheet": r.get("sheet")})
    return {t: {"distinct": len(c), "mentions": sum(c.values()), "top": [{"value": v, "count": n, "first": first[(t, v)]} for v, n in c.most_common(limit)]}
            for t, c in sorted(seen.items(), key=lambda x: PRIORITY[x[0]])}


def score(gold: list[dict]) -> dict:
    """precision and recall per type against hand-labelled sentences, matching on type and exact surface text"""
    per: dict[str, list[int]] = {}
    misses = []
    for g in gold:
        want = Counter((t, s) for t, s in g["entities"])
        got = Counter((e["type"], e["text"]) for e in tag(g["text"]))
        for (t, s), n in (want | got).items():
            tp = min(want[(t, s)], got[(t, s)])
            p = per.setdefault(t, [0, 0, 0])
            p[0] += tp
            p[1] += got[(t, s)] - tp
            p[2] += want[(t, s)] - tp
            if got[(t, s)] != want[(t, s)]:
                misses.append({"text": g["text"], "type": t, "span": s, "want": want[(t, s)], "got": got[(t, s)]})
    rows = {t: {"tp": tp, "fp": fp, "fn": fn, "precision": round(tp / (tp + fp), 3) if tp + fp else None, "recall": round(tp / (tp + fn), 3) if tp + fn else None}
            for t, (tp, fp, fn) in sorted(per.items())}
    TP, FP, FN = (sum(v[i] for v in per.values()) for i in range(3))
    return {"types": rows, "precision": round(TP / (TP + FP), 3), "recall": round(TP / (TP + FN), 3), "sentences": len(gold), "misses": misses}
