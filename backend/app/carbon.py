"""Embodied carbon of the main road materials in the BOQ, and what recycling could save.

Factors: UK Government GHG Conversion Factors for Company Reporting 2026, full set, sheet "Material use" (DESNZ, published 11 June
2026, Open Government Licence v3.0). They are cradle-to-gate, for the UK. Indian cement and steel are made with a more
carbon-heavy grid, so the true figure here is likely higher. Densities are PRAMAAN's assumptions and are shown with the result.

Only BOQ items measured in cubic metres of a material that has a factor are counted. Everything else is listed as not counted,
with its cost, so the reader can see how much of the work the figure covers.
"""
from __future__ import annotations

import re

SOURCE = {"name": "UK Government GHG Conversion Factors for Company Reporting 2026, full set, sheet Material use", "publisher": "Department for Energy Security and Net Zero",
          "published": "11 June 2026", "licence": "Open Government Licence v3.0",
          "url": "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026"}
# kg CO2e per tonne: (primary material, closed-loop recycled source)
FACTORS = {"Aggregates": (7.80307, 3.22398), "Asphalt": (39.21249, 28.68398), "Concrete": (118.80307, None)}
# tonnes per cubic metre, assumed
DENSITY = {"Aggregates": 2.2, "Asphalt": 2.4, "Concrete": 2.4, "Stone": 2.0}
KINDS = [  # (pattern, material, density key)
    (r"bituminous|asphalt|\bdbm\b|\bbc\b|\bsdbc\b", "Asphalt", "Asphalt"),       # "bituminous concrete" is asphalt
    (r"concrete|\bpqc\b|\bdlc\b|\bpcc\b", "Concrete", "Concrete"),
    (r"granular sub-?base|wet mix macadam|\bgsb\b|\bwmm\b|aggregate", "Aggregates", "Aggregates"),
    (r"stone pitching|boulder", "Aggregates", "Stone"),
]
RECYCLE = {"Asphalt": "Reclaimed asphalt in the bituminous layers", "Aggregates": "Recycled aggregate in the granular layers"}


def material(desc: str) -> tuple[str, str] | None:
    d = (desc or "").lower()
    if any(k in d for k in ("paver", "kerb", "dismantl", "scarif", "removal of")):    # taking a road up uses no new material
        return None
    return next(((m, k) for rx, m, k in KINDS if re.search(rx, d)), None)


def estimate(ex: dict, length_m: float | None = None, lanes: int | None = None) -> dict | None:
    ce = ex.get("cost_estimate") or {}
    bills = ce.get("boq") or []
    if not bills:
        return None
    counted, left, old = [], [], 0.0
    for b in bills:
        for it in b.get("items") or []:
            unit = (it.get("unit_std") or it.get("unit") or "").lower()
            m = material(it.get("desc"))
            ev = {"doc": "cost_estimate", "doc_title": ce["file"].rsplit(".", 1)[0], "file": ce["file"], "sheet": b["sheet"], "cell": f"A{it['row']},B{it['row']},C{it['row']},D{it['row']}",
                  "table": "Bill of quantities", "row_text": f"{it['code']} | {it['desc']}"}
            if re.search(r"dismantl|scarif", (it.get("desc") or "").lower()) and re.search(r"bitumin|asphalt", (it.get("desc") or "").lower()) and unit in ("cum", "m3"):
                old += it.get("qty") or 0
            if m and unit in ("cum", "m3") and it.get("qty"):
                t = it["qty"] * DENSITY[m[1]]
                counted.append({"bill": b["sheet"], "code": it["code"], "desc": it["desc"], "qty": it["qty"], "unit": "cum", "material": m[0], "density": DENSITY[m[1]],
                                "tonnes": round(t), "co2_t": round(t * FACTORS[m[0]][0] / 1000, 1), "evidence": ev})
            else:
                left.append({"bill": b["sheet"], "desc": it["desc"], "unit": it.get("unit"), "amount": it.get("amount") or 0, "evidence": ev})
    total = sum(x["co2_t"] for x in counted)
    by = []
    for name, (f, _) in FACTORS.items():
        rows = [x for x in counted if x["material"] == name]
        if rows:
            by.append({"material": name, "tonnes": sum(x["tonnes"] for x in rows), "co2_t": round(sum(x["co2_t"] for x in rows), 1), "factor": f})
    amount = lambda rows: sum((x.get("amount") or 0) for x in rows)      # noqa: E731
    paid = {(x["bill"], x["desc"]) for x in counted}
    cover = sum(it.get("amount") or 0 for b in bills for it in b["items"] if (b["sheet"], it["desc"]) in paid)
    whole = cover + amount(left)
    km = (length_m or 0) / 1000
    return {"co2_t": round(total, 1), "per_km": round(total / km, 1) if km else None, "per_lane_km": round(total / km / lanes, 1) if km and lanes else None,
            "by_material": by, "items": sorted(counted, key=lambda x: -x["co2_t"]),
            "left": sorted([x for x in left if x["amount"]], key=lambda x: -x["amount"])[:12], "left_count": len(left),
            "covered_share": round(cover / whole, 3) if whole else None,
            "recycle": [{"material": m, "label": RECYCLE[m], "tonnes": x["tonnes"], "primary": FACTORS[m][0], "recycled": FACTORS[m][1],
                         "available": round(old * DENSITY["Asphalt"]) if m == "Asphalt" and old else None}
                        for x in by if (m := x["material"]) in RECYCLE and FACTORS[m][1] is not None],
            "factors": [{"material": k, "primary": v[0], "recycled": v[1], "density": DENSITY[k]} for k, v in FACTORS.items()], "source": SOURCE}


def saving(tonnes: float, share: float, primary: float, recycled: float) -> float:
    """t CO2e saved by replacing a share of the material with its recycled form"""
    return tonnes * share * (primary - recycled) / 1000
