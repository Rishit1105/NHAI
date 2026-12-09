"""A DPR against the other DPRs PRAMAAN has read: cost per km, cost per m² of carriageway, and rates far from everyone else's.

Comparisons use the median and the median absolute deviation (MAD), so one unusual DPR does not move the yardstick. A rate is
reported when its modified z-score (Iglewicz and Hoaglin) is 3.5 or more and it is at least 25 % from the median, which is a statistical flag, not a rate analysis: it
says the rate is far from what the other DPRs pay, not that it is wrong. With synthetic DPRs the peers are synthetic too.
"""
from __future__ import annotations

import re
from statistics import median

MIN_PEERS = 4
Z_FLAG = 3.5
GAP = 0.25          # and at least this far from the median, so a tight group does not flag a 5 % difference


def _key(desc: str, unit: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (desc or "").lower()).strip() + "|" + (unit or "")


def mad_z(x: float, xs: list[float]) -> float | None:
    """modified z-score of x against xs; None when xs has no spread"""
    if len(xs) < 2:
        return None
    m = median(xs)
    d = median(abs(v - m) for v in xs)
    if d == 0:
        return None if x == m else float("inf") if x > m else float("-inf")
    return 0.6745 * (x - m) / d


def profile(cid: str, review: dict, lanes: int | None) -> dict | None:
    ex = review["extracted"]
    t = ((ex.get("cost_estimate") or {}).get("totals") or {}).get("civil")
    e = (ex.get("schedule_b") or {}).get("extent") or {}
    w = ((ex.get("schedule_b") or {}).get("paved_width_open") or {}).get("value")
    if not t or not e.get("to") or e["to"] <= e["from"]:
        return None
    m = e["to"] - e["from"]
    return {"cid": cid, "name": review["package"]["name"].split("·")[0].strip(), "civil": t["amount"], "km": m / 1000, "lanes": lanes, "width": w,
            "crore_per_km": t["amount"] / 1e7 / (m / 1000), "per_sqm": t["amount"] / (m * w) if w else None,
            "crore_per_lane_km": t["amount"] / 1e7 / (m / 1000) / lanes if lanes else None, "ev": t["ev"]}


def rates(review: dict) -> dict[str, dict]:
    """one rate per item and unit for a DPR (the median, if it is billed more than once), with where it is"""
    f = ((review["extracted"].get("cost_estimate") or {}).get("file"))
    seen: dict[str, list] = {}
    for b in ((review["extracted"].get("cost_estimate") or {}).get("boq") or []):
        for i in b.get("items") or []:
            if i.get("rate") and i["rate"] > 0 and i.get("desc"):
                seen.setdefault(_key(i["desc"], i.get("unit_std") or i.get("unit")), []).append((b["sheet"], i))
    out = {}
    for k, hits in seen.items():
        r = median(i["rate"] for _, i in hits)
        sheet, i = min(hits, key=lambda h: abs(h[1]["rate"] - r))
        out[k] = {"desc": i["desc"], "unit": i.get("unit_std") or i.get("unit"), "rate": r, "qty": sum(x["qty"] or 0 for _, x in hits),
                  "ev": {"doc": "cost_estimate", "doc_title": str(f).rsplit(".", 1)[0], "file": f, "page": None, "sheet": sheet, "cell": i["cells"]["rate"],
                         "table": f"Workbook sheet '{sheet}'", "row_text": f"{i['code']} | {i['desc']} | {i['unit']} | {i['qty']} | {i['rate']}", "boxes": [], "label": f"{sheet}, item {i['code']}"}}
    return out


def compare(me: dict, others: list[dict], my_rates: dict, peer_rates: list[dict]) -> dict:
    out = {"me": {k: v for k, v in me.items()}, "peers": len(others), "metrics": [], "outliers": [], "items_compared": 0}
    for key, label, unit in (("crore_per_km", "Civil cost per km", "₹ Cr/km"), ("crore_per_lane_km", "Civil cost per lane-km", "₹ Cr/lane-km"), ("per_sqm", "Civil cost per m² of carriageway", "₹/m²")):
        xs = [o[key] for o in others if o.get(key)]
        if me.get(key) and len(xs) >= MIN_PEERS:
            z = mad_z(me[key], xs)
            rank = sum(v < me[key] for v in xs) / len(xs)
            out["metrics"].append({"key": key, "label": label, "unit": unit, "value": me[key], "median": median(xs), "low": min(xs), "high": max(xs),
                                   "z": None if z is None else round(z, 2), "share_below": round(rank, 3),
                                   "peers": sorted(({"cid": o["cid"], "name": o["name"], "value": o[key]} for o in others if o.get(key)), key=lambda p: p["value"])})
    for k, r in my_rates.items():
        xs = [p[k]["rate"] for p in peer_rates if k in p]
        if len(xs) < MIN_PEERS:
            continue
        out["items_compared"] += 1
        z = mad_z(r["rate"], xs)
        m = median(xs)
        if z is not None and abs(z) >= Z_FLAG and m and abs(r["rate"] / m - 1) >= GAP:
            out["outliers"].append({**r, "median": m, "low": min(xs), "high": max(xs), "peers": len(xs), "z": None if abs(z) == float("inf") else round(z, 1),
                                    "times": round(r["rate"] / m, 2) if m else None, "money": round((r["rate"] - m) * r["qty"])})
    out["outliers"].sort(key=lambda o: -abs(o["money"]))
    return out
