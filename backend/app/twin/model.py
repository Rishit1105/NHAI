"""Digital-twin corridor model: geometry, cross-section segments, structures and work packages.

NH-753B is built from the DPR itself (Schedule B TCS table, structure lists, design alignment & profile).
Other corridors use real OSM geometry with a parametric (clearly labelled) layout of sections/structures.
"""
from __future__ import annotations

import json
import math
import random
import re
from functools import lru_cache
from pathlib import Path

from ..config import DATA, SAMPLES, UPLOADS

CORR_DIR = DATA / "corridors"

# Pavement build-up used for quantities (a typical flexible crust, for illustration)
LAYERS = [
    {"key": "clearing", "label": "Clearing & grubbing", "unit": "m²", "color": "#9a8f6a"},
    {"key": "embankment", "label": "Embankment / earthwork", "unit": "m³", "color": "#b08a5a"},
    {"key": "subgrade", "label": "Subgrade (500 mm)", "unit": "m³", "color": "#c7a678"},
    {"key": "gsb", "label": "GSB (200 mm)", "unit": "m³", "color": "#b9b3a6"},
    {"key": "wmm", "label": "Reinforced WMM (250 mm)", "unit": "m³", "color": "#9e9e9a"},
    {"key": "dbm", "label": "DBM (50 mm)", "unit": "m³", "color": "#4a4d52"},
    {"key": "bc", "label": "BC (50 mm)", "unit": "m³", "color": "#2f3236"},
    {"key": "drain", "label": "Drains & protection", "unit": "m", "color": "#8da2b5"},
    {"key": "furniture", "label": "Markings, barriers & signs", "unit": "m", "color": "#e8c547"},
]
THICK = {"subgrade": 0.5, "gsb": 0.2, "wmm": 0.25, "dbm": 0.05, "bc": 0.05}
STRUCT_STAGES = ["Foundation", "Substructure", "Superstructure", "Finishing"]
STRETCH = 500.0  # metres per work package


def list_corridors() -> list[dict]:
    out = []
    for f in sorted(CORR_DIR.glob("*.json")):
        d = json.loads(f.read_text("utf-8"))
        out.append({k: v for k, v in d.items() if k != "points"})
    order = ["nh753b", "nh275", "ne4", "ne1", "ne3", "ne2", "nh48", "nh44", "nh66", "nh16"]
    out.sort(key=lambda c: order.index(c["id"]) if c["id"] in order else 99)
    return out


@lru_cache(maxsize=16)
def load_corridor(cid: str) -> dict:
    return json.loads((CORR_DIR / f"{cid}.json").read_text("utf-8"))


def _interp(points, ch, key):
    lo, hi = 0, len(points) - 1
    if ch <= points[0]["ch"]:
        return points[0][key]
    if ch >= points[-1]["ch"]:
        return points[-1][key]
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if points[mid]["ch"] <= ch:
            lo = mid
        else:
            hi = mid
    a, b = points[lo], points[hi]
    t = (ch - a["ch"]) / max(1e-9, b["ch"] - a["ch"])
    return a[key] + (b[key] - a[key]) * t


def _seg_kind(tcs: str, desc: str) -> str:
    d = (desc or "").lower()
    if tcs.startswith("TCS-13"):
        return "flyover"
    if tcs.startswith(("TCS-8", "TCS-9")):
        return "rs_approach"
    if tcs in ("TCS-5", "TCS-6") or "cutting" in d:
        return "cutting"
    if tcs.startswith("TCS-7") or "built-up" in d:
        return "builtup"
    if tcs in ("TCS-10", "TCS-11A", "TCS-11B"):
        return "service"
    if tcs == "TCS-12" or "depressed" in d:
        return "depressed"
    if "> 3m" in d:
        return "high_embankment"
    return "standard"


@lru_cache(maxsize=16)
def build_model(cid: str) -> dict:
    c = load_corridor(cid)
    pts = c["points"]
    ch0, ch1 = pts[0]["ch"], pts[-1]["ch"]
    rnd = random.Random(cid)
    segments, structures, side_roads = [], [], []

    rev = None
    try:
        rev = _review_cache(cid)
    except Exception:
        rev = None
    if rev and rev["extracted"].get("schedule_b", {}).get("tcs"):
        b = rev["extracted"].get("schedule_b", {})
        for t in b.get("tcs", []):
            segments.append({"from": t["from"], "to": min(t["to"], ch1), "tcs": t["tcs"], "desc": t["desc"], "kind": _seg_kind(t["tcs"], t["desc"])})
        def add(kind, items, label, span_key=None):
            for s in items:
                spans = s.get("spans") or []
                L = s.get(span_key) if span_key else None
                structures.append({"id": f"{kind}-{int(s['ch'])}", "kind": kind, "label": label, "ch": s["ch"],
                                   "spans": spans, "length": L or sum(n * x for n, x in spans) or 12.0,
                                   "clearance": s.get("vertical_clearance"), "source": s["ev"]["table"]})
        add("vup", b.get("vup", []), "VUP")
        add("lvup", b.get("lvup", []), "LVUP")
        add("pup", b.get("pup", []), "PUP")
        add("flyover", [{**f, "spans": f["spans"]} for f in b.get("flyovers", [])], "Flyover", "span_sum")
        add("major_bridge", b.get("new_major_bridges", []), "Major bridge", "total_length")
        add("minor_bridge", b.get("new_minor_bridges", []) + [x for x in b.get("recon_bridges", []) if "Existing" not in x["ev"]["row_text"]],
            "Minor bridge", "total_length")
        add("box_culvert", b.get("new_box_culverts", []) + b.get("recon_culverts", []), "Box culvert", "total_span")
        add("pipe_culvert", b.get("new_pipe_culverts", []), "Pipe culvert", "total_span")
        for key, label in (("service_roads", "Service road"), ("slip_roads", "Slip road")):
            for x in b.get(key, []):
                side_roads.append({"kind": key, "label": label, "from": x["from"], "to": x["to"], "lhs": bool(x["lhs"]), "rhs": bool(x["rhs"]),
                                   "width": x["width"] if (x["width"] or 0) < 15 else 5.5})
        layout = ("Derived from the synthetic DPR" if cid != "nh753b" else "Derived from DPR") + ": Schedule B TCS table, §2.8 side roads, §2.9 & §7 structure lists"
    else:
        # parametric layout on real geometry
        L = ch1 - ch0
        x = ch0
        kinds = ["standard", "standard", "high_embankment", "cutting", "standard", "builtup", "service", "depressed"]
        while x < ch1:
            ln = rnd.choice([400, 600, 800, 1000, 1200, 1500])
            k = rnd.choice(kinds)
            segments.append({"from": x, "to": min(ch1, x + ln), "tcs": f"TYP-{kinds.index(k) + 1}", "desc": k.replace("_", " ").title(), "kind": k})
            x += ln
        def place(kind, label, every, length_rng):
            y = ch0 + rnd.uniform(0.3, 1.0) * every
            while y < ch1 - 300:
                structures.append({"id": f"{kind}-{int(y)}", "kind": kind, "label": label, "ch": round(y),
                                   "spans": [], "length": round(rnd.uniform(*length_rng), 1), "clearance": None, "source": "parametric"})
                y += every * rnd.uniform(0.6, 1.4)
        place("vup", "VUP", 3500, (20, 25))
        place("lvup", "LVUP", 4500, (12, 15))
        place("minor_bridge", "Minor bridge", 5000, (20, 50))
        place("box_culvert", "Box culvert", 1200, (2, 6))
        place("pipe_culvert", "Pipe culvert", 2500, (1.2, 1.2))
        if L > 40000:
            place("major_bridge", "Major bridge", 30000, (90, 240))
            place("flyover", "Flyover", 25000, (240, 480))
        layout = "Parametric layout (illustrative) on real OSM alignment"
        # RS-wall approaches around grade-separated structures
        for s in structures:
            if s["kind"] in ("vup", "lvup", "flyover"):
                half = 250 if s["kind"] != "flyover" else s["length"] / 2 + 250
                segments.append({"from": s["ch"] - half, "to": s["ch"] + half, "tcs": "TYP-RS", "desc": "RS wall approach", "kind": "rs_approach", "overlay": True})
            if s["kind"] in ("vup",):
                side_roads.append({"kind": "slip_roads", "label": "Slip road", "from": s["ch"] - 300, "to": s["ch"] + 300, "lhs": True, "rhs": True, "width": 7.0})

    structures.sort(key=lambda s: s["ch"])
    # work packages
    stretches = []
    x = ch0
    i = 0
    while x < ch1 - 1:
        y = min(ch1, x + STRETCH)
        mid = (x + y) / 2
        frl = _interp(pts, mid, "frl")
        gnd = _interp(pts, mid, "ground")
        h = max(0.6, min(6.0, frl - gnd)) if frl is not None and gnd is not None else 1.5
        width = 26.0
        ln = y - x
        q = {"clearing": ln * 40, "embankment": ln * width * h * 0.9, "subgrade": ln * 20 * THICK["subgrade"],
             "gsb": ln * 19 * THICK["gsb"], "wmm": ln * 18.6 * THICK["wmm"], "dbm": ln * 18 * THICK["dbm"],
             "bc": ln * 18 * THICK["bc"], "drain": ln * 2, "furniture": ln * 2}
        kind = next((s["kind"] for s in segments if not s.get("overlay") and s["from"] <= mid < s["to"]), "standard")
        stretches.append({"id": f"S{i:03d}", "from": x, "to": y, "kind": kind, "emb_height": round(h, 2), "qty": {k: round(v, 1) for k, v in q.items()}})
        x = y
        i += 1
    return {"id": cid, "meta": {k: v for k, v in c.items() if k != "points"}, "layout_source": layout,
            "segments": segments, "structures": structures, "side_roads": side_roads, "stretches": stretches,
            "layers": LAYERS, "struct_stages": STRUCT_STAGES}


_REV: dict[str, dict] = {}


class NoDpr(KeyError):
    """there is no DPR package for this id"""


def engine_version() -> str:
    """fingerprint of the code and the active rule pack, so a cached review is dropped when either changes"""
    from ..rules.packs import fingerprint
    f = fingerprint()
    return _code_version() + (f"-{f}" if f else "")


@lru_cache(maxsize=1)
def _code_version() -> str:
    import hashlib
    app = Path(__file__).resolve().parents[1]
    files = [app / "pipeline.py", app / "dprgen.py", app / "dprdraw.py", app / "dprboq.py", app / "coverage.py"] + [f for d in ("rules", "extract", "ingest", "drawings") for f in sorted((app / d).glob("*.py"))]
    return hashlib.sha1(b"".join(f.read_bytes() for f in files)).hexdigest()[:12]


def has_sample() -> bool:
    """the confidential NH-753B sample is only on machines whose owner was given it"""
    return SAMPLES.exists() and any(p.suffix.lower() in (".pdf", ".xlsx") for p in SAMPLES.rglob("*"))


def is_upload(cid: str) -> bool:
    return bool(re.fullmatch(r"up-[0-9a-f]{10}", cid))


def is_synthetic(cid: str) -> bool:
    from .. import dprgen
    return dprgen.split(cid)[0] in dprgen.PROFILES


def package_folder(cid: str) -> Path | None:
    """where a DPR package's source files are"""
    if cid == "nh753b":
        return SAMPLES
    if is_upload(cid):
        return UPLOADS / cid[3:]
    if is_synthetic(cid):
        from .. import dprgen
        return dprgen.folder_of(cid)
    return None


def upload_ids() -> list[str]:
    return [f"up-{p.parent.name}" for p in UPLOADS.glob("*/review.json") if is_upload(f"up-{p.parent.name}")]


def review_path(cid: str = "nh753b"):
    return UPLOADS / cid[3:] / "review.json" if is_upload(cid) else DATA / "cache" / f"review_{cid}.json"


def save_review(cid: str, r: dict):
    text = json.dumps({**r, "engine": engine_version()}, default=str, ensure_ascii=False)
    review_path(cid).write_text(text, "utf-8")
    _REV[cid] = json.loads(text)


def _review_cache(cid: str = "nh753b"):
    """The appraisal of a DPR: the real sample for NH-753B, an uploaded package, or a generated (synthetic) package."""
    if cid in _REV:
        return _REV[cid]
    if not has_dpr(cid):
        raise NoDpr(cid)
    p = review_path(cid)
    if p.exists():
        r = json.loads(p.read_text("utf-8"))
        if is_upload(cid) or r.get("engine") == engine_version():
            _REV[cid] = r
            return r
    save_review(cid, fresh_review(cid))
    return _REV[cid]


def fresh_review(cid: str) -> dict:
    """review a DPR from its files, ignoring any cached review (a synthetic package is generated first if needed)"""
    from ..pipeline import run_review
    if cid == "nh753b":
        return run_review()
    from .. import dprgen
    folder = dprgen.folder_of(cid)
    base, revised = dprgen.split(cid)
    if not dprgen.is_current(cid):
        dprgen.generate(cid)
    c = load_corridor(base)
    name = ("Revision 1 · " if revised else "") + f"{c['name'].replace(chr(0xfffd), '-')} ({c.get('lanes', '')}) · synthetic DPR generated by PRAMAAN"
    return run_review(folder, cid=cid, name=name)


def has_dpr(cid: str) -> bool:
    if cid == "nh753b":
        return has_sample()
    if is_upload(cid):
        return review_path(cid).exists()
    return is_synthetic(cid)


def geometry(cid: str, step: float = 20.0) -> dict:
    """Densified centreline with design FRL and ground, plus lon/lat for tile alignment."""
    c = load_corridor(cid)
    pts = c["points"]
    ch0, ch1 = pts[0]["ch"], pts[-1]["ch"]
    n = int((ch1 - ch0) // step) + 1
    out = []
    for k in range(n + 1):
        ch = min(ch1, ch0 + k * step)
        out.append([round(ch, 1), round(_interp(pts, ch, "lon"), 7), round(_interp(pts, ch, "lat"), 7),
                    round(_interp(pts, ch, "frl"), 2), round(_interp(pts, ch, "ground"), 2)])
    lat0 = sum(p["lat"] for p in pts) / len(pts)
    lon0 = sum(p["lon"] for p in pts) / len(pts)
    return {"id": cid, "origin": [lon0, lat0], "fields": ["ch", "lon", "lat", "frl", "ground"], "points": out,
            "bbox": [min(p["lon"] for p in pts), min(p["lat"] for p in pts), max(p["lon"] for p in pts), max(p["lat"] for p in pts)]}
