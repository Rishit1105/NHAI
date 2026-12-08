"""Numbers behind the digital twins: the DPR's pavement over its life, and the construction programme over time."""
from __future__ import annotations

from ..advisor import roughness, snc
from .sim import LAYER_KEYS, CorridorSim

TRIGGER_IRI = 3.5
IRI_NEW = 2.0


def _series(crust: dict, msa_yr: float, cbr: float, years: int) -> dict:
    sn = snc((crust.get("BC") or 0) + (crust.get("DBM") or 0), crust.get("Reinforced WMM") or crust.get("WMM") or 0, crust.get("GSB") or 0, cbr)
    alone = roughness(IRI_NEW, sn, msa_yr, years)
    return {"crust": crust, "alone": alone, "renewed": roughness(IRI_NEW, sn, msa_yr, years, renew_at=TRIGGER_IRI),
            "due": next((y for y, v in enumerate(alone) if v >= TRIGGER_IRI), None)}


def pavement(extracted: dict) -> dict | None:
    """Predicted roughness of the crust the DPR proposes, and of the least crust Schedule B allows. None if the DPR gives too little to say."""
    main = extracted.get("dpr_main") or {}
    flex = {k: v.get("mcw") for k, v in (main.get("pavement_flexible") or {}).items() if v.get("mcw")}
    msa, cbr = (main.get("msa_design") or {}).get("value"), (main.get("cbr_design") or {}).get("value")
    if not ({"BC", "DBM", "GSB"} <= flex.keys()) or not msa or not cbr:
        return None
    life = (main.get("design_life") or {}).get("value")
    years = int(life or 20)
    floor = {k: v.get("value") for k, v in (((extracted.get("schedule_b") or {}).get("pavement_min") or {}).get("flexible") or {}).items()}
    return {"msa": msa, "cbr": cbr, "years": years, "life_stated": bool(life), "trigger": TRIGGER_IRI, "start": IRI_NEW,
            "dpr": _series(flex, msa / years, cbr, years), "minimum": floor,
            "schedule_b": _series(floor, msa / years, cbr, years) if {"BC", "DBM", "GSB"} <= floor.keys() else None}


def timeline(sim: CorridorSim, steps: int = 60) -> dict:
    """Share of each road package and structure built at evenly spaced days of the simulated programme."""
    st, structs = sim.m["stretches"], sim.m["structures"]
    end = max([sim.programme] + [sim.finish(i, k) for i in range(len(st)) for k in LAYER_KEYS] + [sim.sfinish(j) for j in range(len(structs))])
    stages = sim.m["struct_stages"]
    frames = []
    for n in range(steps + 1):
        d = end * n / steps
        road = [round(sum(sim.lp(i, k, d) for k in LAYER_KEYS) / len(LAYER_KEYS), 2) for i in range(len(st))]
        frames.append({"day": round(d), "date": sim.date(d), "road": road,
                       "structures": [round(sum(sim.sp(j, g, d) for g in stages) / len(stages), 2) for j in range(len(structs))],
                       "planned": round(sim._planned(d), 3), "built": round(sum(road) / max(1, len(road)), 3)})
    return {"today": round(sim.day), "end": round(end), "frames": frames}
