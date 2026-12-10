"""Code checks laid on the road in 3-D: curve radii, gradients, sight over crests, and clearance envelopes at underpasses.

Every value comes from the DPR's own curve report, profile and Schedule B, and every requirement from rules/codes.py,
so the overlay shows the same checks the rule engine makes, at the place on the road where they apply:

  radius     each horizontal curve against R = V² / 127(e + f), e from the report (≤ 7 %), f = 0.15
  grade      each grade between two PVIs against the ruling and limiting gradient for plain and rolling terrain
  crest      each summit curve's K against the SSD K of IRC:SP:23 for its speed; the sight line drawn is the stopping
             sight distance that K-value implies, from 1.2 m eye height to a 0.15 m object
  envelope   each vehicular and light-vehicle underpass, the clearance box the code asks for against the one stated
"""
from __future__ import annotations

import math

from .rules.codes import CODES

EYE, OBJ = 1.2, 0.15


def _ssd_from_k(k: float) -> float:
    # summit curve longer than the sight distance: L = A S² / (200 (√h1 + √h2)²), so K = S² / (200 (√h1 + √h2)²)
    return math.sqrt(k * 200 * (math.sqrt(EYE) + math.sqrt(OBJ)) ** 2)


def _ev(x: dict | None):
    return (x or {}).get("ev")


def radii(cr: dict, sch_b: dict | None = None) -> list[dict]:
    """Table 2.6 (desirable / absolute minimum, absolute only where Schedule B declares the stretch) and R = V² / 127(e + f),
    the same two checks as rules TEC-01 and TEC-03"""
    f = CODES["IRC73-R"]["values"]["f"]
    t = CODES["SP84-T2.6"]["values"]
    des, absm = t["plain_desirable"], t["plain_absolute"]
    b = sch_b or {}
    marks = (b.get("deficiencies") or []) + (b.get("realignments") or []) + (b.get("bypasses") or [])
    out = []
    for h in cr.get("hcr") or []:
        R, V = h.get("radius"), h.get("speed")
        if not R or R > 20000 or h.get("type") == "Line" or h.get("start") is None:
            continue
        lo, hi = h["start"], h.get("end") or h["start"]
        declared = any(m.get("from") is not None and m["from"] - 50 <= lo and hi <= m["to"] + 50 for m in marks)
        e = min(0.07, (h.get("e") or 7.0) / 100)
        speed_need = V * V / (127 * (e + f)) if V else 0
        why = []
        if R < absm:
            st = "fail"; why.append(f"below the {absm} m absolute minimum")
        elif R < des and not declared:
            st = "fail"; why.append(f"below the {des} m desirable minimum on a stretch Schedule B does not declare")
        elif R < des:
            st = "near"; why.append(f"below {des} m desirable, on a declared stretch")
        else:
            st = "pass"
        if speed_need and R + 0.5 < speed_need:
            st = "fail"; why.append(f"{V:g} km/h with e {e * 100:g} % needs {speed_need:.0f} m")
        elif st == "pass" and speed_need and R < 1.15 * speed_need:
            st = "near"; why.append(f"within 15 % of the {speed_need:.0f} m that {V:g} km/h needs")
        out.append({"kind": "radius", "from": lo, "to": hi, "value": R, "need": round(max(speed_need, des if not declared else absm)), "status": st,
                    "label": f"R {R:g} m", "detail": "; ".join(why) or f"meets {des} m and the {speed_need:.0f} m for {V:g} km/h",
                    "hand": h.get("hand"), "code": "SP84-T2.6", "ev": _ev(h)})
    return out


def grades(cr: dict) -> list[dict]:
    v = CODES["SP84-T2.8"]["values"]
    rul, lim = v["plain_ruling"], v["plain_limiting"]
    pv = [p for p in cr.get("vcr") or [] if p.get("pvi") is not None]
    out = []
    for p, q in zip(pv, pv[1:]):
        g = p.get("g_out")
        if g is None or q["pvi"] <= p["pvi"]:
            continue
        pct = round(abs(g) * 100, 2)          # the profile states grades as fractions, as rule TEC-05 reads them
        st = "fail" if pct > lim + 1e-6 else "near" if pct > rul + 1e-6 else "pass"
        out.append({"kind": "grade", "from": p["pvi"], "to": q["pvi"], "value": round(pct, 2), "need": rul, "status": st, "rise": (g or 0) > 0,
                    "label": f"{'+' if g > 0 else '−'}{pct:.2f} %", "detail": f"ruling {rul} %, limiting {lim} % (plain and rolling)", "code": "SP84-T2.8", "ev": _ev(p)})
    return out


def crests(cr: dict) -> list[dict]:
    kv = CODES["SP23"]["values"]
    out = []
    for p in cr.get("vcr") or []:
        gi, go, K = p.get("g_in"), p.get("g_out"), p.get("K")
        if gi is None or go is None or p.get("pvi") is None or gi <= go:     # a summit: the grade falls through the curve
            continue
        sp = p.get("speed") or 100
        need = (kv.get(str(int(sp))) or kv["100"])["ssd"]
        ssd = _ssd_from_k(need)
        st = "unknown" if not K else "fail" if K < need - 1e-6 else "near" if K < need * 1.1 else "pass"
        out.append({"kind": "crest", "from": p["pvi"] - ssd / 2, "to": p["pvi"] + ssd / 2, "at": p["pvi"], "value": K, "need": need, "ssd": round(ssd),
                    "length": p.get("L"), "status": st, "label": f"K {K:g}" if K else "K not stated",
                    "detail": f"{int(sp)} km/h needs K ≥ {need:g} (SSD {ssd:.0f} m)", "code": "SP23", "ev": _ev(p)})
    return out


def envelopes(structures: list[dict], sch_b: dict) -> list[dict]:
    code = CODES["SP84-2.10.2"]["values"]
    stated = (sch_b or {}).get("underpass_clearances") or {}
    out = []
    for s in structures:
        key = {"vup": "VUP", "lvup": "LVUP"}.get(s.get("kind"))
        if not key or s.get("ch") is None:
            continue
        nv, nh = code[key]
        vert = s.get("clearance") or (stated.get(key) or {}).get("vertical")
        span = max((l for _, l in s.get("spans") or []), default=None)
        st = "unknown" if vert is None and span is None else "fail" if (vert is not None and vert < nv - 1e-6) or (span is not None and span < nh - 1e-6) else "pass"
        out.append({"kind": "envelope", "from": s["ch"], "to": s["ch"], "at": s["ch"], "type": key, "need": [nv, nh], "value": [vert, span], "status": st,
                    "label": f"{key} {vert if vert is not None else '?'} × {span if span is not None else '?'} m",
                    "detail": f"needs {nv} m high, {nh} m wide", "code": "SP84-2.10.2", "id": s["id"]})
    return out


def build(ex: dict, structures: list[dict]) -> dict:
    cr = ex.get("curve_report") or {}
    items = radii(cr, ex.get("schedule_b")) + grades(cr) + crests(cr) + envelopes(structures, ex.get("schedule_b") or {})
    count = {}
    for i in items:
        c = count.setdefault(i["kind"], {"pass": 0, "near": 0, "fail": 0, "unknown": 0})
        c[i["status"]] += 1
    return {"items": items, "count": count, "codes": {k: {"code": CODES[k]["code"], "clause": CODES[k]["clause"], "title": CODES[k]["title"]}
                                                      for k in ("SP84-T2.6", "IRC73-R", "SP84-T2.8", "SP23", "SP84-2.10.2")},
            "eye": EYE, "object": OBJ, "terrain": cr.get("terrain")}
