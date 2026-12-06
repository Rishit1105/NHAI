"""Decision support for building, repairing or reconstructing a highway part.

Not a black box: every recommendation is computed from engineering relations and comes back with its reasons.
  * Pavement design: IRC:37-2018 performance equations (fatigue, rutting) checked with a simplified mechanistic
    response (Odemark equivalent thickness + Boussinesq), iterating the bituminous thickness until both lives
    exceed the design traffic. A screening tool: final designs are verified in IITPAVE.
  * Materials: binder, mix, sub-base, subgrade treatment and embankment choices from IRC / MoRTH rules.
  * Alternatives: flexible vs rigid (IRC:58 screening thickness) on initial and 30-year life-cycle cost.
  * Maintenance: condition-based decision tree (IRC:82, IRC:81/IRC:115, IRC:SP:81, IRC:SP:83).
  * Prediction: HDM-4 style roughness progression, do-nothing vs treated, and the year the next intervention falls due.
Unit rates are indicative (₹, 2025 order of magnitude) and should be replaced with the state SOR.
"""
from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, Field

from .twin.model import build_model, list_corridors


class AdvisorIn(BaseModel):
    purpose: Literal["new", "rehab", "repair"] = "new"
    msa: float | None = Field(None, description="design traffic, million standard axles; computed from cvpd if empty")
    cvpd: float = 4500
    growth: float = 0.05
    design_life: int = 20
    lanes: int = 4
    cbr: float = 8
    max_temp: float = 40
    rainfall: float = 1100
    terrain: Literal["plain", "rolling", "hilly"] = "plain"
    water_table: float = 3.0
    flood_prone: bool = False
    emb_height: float = 2.0
    aggregates_scarce: bool = False
    flyash_km: float = 500
    rap_available: bool = False
    # existing condition (rehab / repair)
    iri: float = 2.2
    cracking: float = 2
    rutting: float = 4
    ravelling: float = 1
    potholes: float = 0
    deflection: float = 0.42
    age: float = 4


RATE = {  # ₹ per m³ unless noted, indicative
    "BC": 11500, "DBM": 9800, "WMM": 2600, "GSB": 2000, "CTB": 3900, "PQC": 7600, "DLC": 4800,
    "subgrade": 650, "embankment": 480, "stabilise": 950, "micro_m2": 165, "crack_m": 85, "patch_m2": 950,
}


# ------------------------------------------------------------------------------------ traffic & response
def design_msa(x: AdvisorIn) -> float:
    if x.msa:
        return x.msa
    vdf = 1.5 if x.cvpd < 150 else 3.5 if x.cvpd < 1500 else 4.5
    if x.terrain == "hilly":
        vdf *= 0.8
    D = 0.75 if x.lanes <= 2 else 0.6 if x.lanes <= 4 else 0.45  # lane distribution, IRC:37-2018 cl. 4.5
    A = x.cvpd * (1 + x.growth) ** 2  # two years to opening
    r, n = x.growth, x.design_life
    return 365 * A * ((1 + r) ** n - 1) / r * D * vdf / 1e6


def subgrade_mr(cbr: float) -> float:
    return 10 * cbr if cbr <= 5 else 17.6 * cbr ** 0.64  # IRC:37-2018 eq. 6.1/6.2


def _bous(p: float, a: float, z: float, E: float, nu: float = 0.35):
    """axis-of-load strains in a half-space (Boussinesq)"""
    R = math.sqrt(a * a + z * z)
    sz = p * (1 - z ** 3 / R ** 3)
    sr = p / 2 * ((1 + 2 * nu) - 2 * (1 + nu) * z / R + z ** 3 / R ** 3)
    ez = (sz - 2 * nu * sr) / E
    er = ((1 - nu) * sr - nu * sz) / E
    return ez, er


def response(h_bit: float, h_gran: float, E_bit: float, cbr: float, ctb: float = 0):
    """tensile strain under the bituminous layer and vertical strain on the subgrade, standard axle (80 kN dual)"""
    Es = subgrade_mr(cbr)
    Eg = 0.2 * max(150.0, h_gran) ** 0.45 * Es  # IRC:37-2018 eq. 7.1
    if ctb:
        Eg = max(Eg, 5000 * 0.3)  # cracked cement-treated base, conservative
    p, a1 = 0.56, math.sqrt(20000 / (math.pi * 0.56))  # one wheel
    a2 = math.sqrt(40000 / (math.pi * 0.56))  # equivalent single wheel for deep points
    he1 = 0.9 * h_bit * (E_bit / Eg) ** (1 / 3)
    _, er = _bous(p, a1, he1, Eg)
    et = abs(min(er, -1e-6)) * 1.12  # dual-wheel interaction
    he = 0.9 * (h_bit * (E_bit / Es) ** (1 / 3) + (h_gran + ctb) * (Eg / Es) ** (1 / 3))
    w = min(1.0, max(0.0, math.log(max(he, 155) / 155) / math.log(620 / 155)))
    ez1, _ = _bous(p, a1, he, Es)
    ez2, _ = _bous(p, a2, he, Es)
    ev = ez1 * (1 - w) + ez2 * w
    return et, ev, Es, Eg


def lives(et: float, ev: float, E_bit: float, msa: float):
    rel90 = msa > 20
    C = 10 ** (4.84 * (11.5 / (3.5 + 11.5) - 0.69))
    kf = 0.5161 if rel90 else 1.6064
    Nf = kf * C * 1e-4 * (1 / et) ** 3.89 * (1 / E_bit) ** 0.854 / 1e6
    Nr = (1.41e-8 if rel90 else 4.1656e-8) * (1 / ev) ** 4.5337 / 1e6
    return Nf, Nr


# ------------------------------------------------------------------------------------ materials
def binders(x: AdvisorIn, msa: float):
    out = []
    dbm = "VG-40" if (msa > 30 or x.max_temp > 38) else "VG-30"
    out.append({"item": "DBM binder", "choice": dbm, "clause": "IS 73:2013 · IRC:111",
                "why": f"{'Heavy traffic ({:.0f} msa)'.format(msa) if msa > 30 else 'Traffic {:.0f} msa'.format(msa)} and maximum air temperature {x.max_temp:.0f} °C: "
                       + ("the stiffer VG-40 resists rutting in the binder course." if dbm == "VG-40" else "VG-30 gives enough stiffness with better low-temperature cracking resistance.")})
    mod = msa > 50 or x.max_temp > 42 or (x.rainfall > 2000 and msa > 20)
    bc = "PMB-40 (or CRMB-60)" if mod else dbm
    reason = []
    if msa > 50: reason.append(f"very heavy traffic ({msa:.0f} msa)")
    if x.max_temp > 42: reason.append(f"pavement temperatures above 60 °C (air {x.max_temp:.0f} °C)")
    if x.rainfall > 2000 and msa > 20: reason.append(f"high rainfall ({x.rainfall:.0f} mm) with heavy traffic")
    out.append({"item": "Wearing course binder", "choice": bc, "clause": "IRC:SP:53 · MoRTH 507",
                "why": ("Modified binder for " + ", ".join(reason) + ": better rutting, fatigue and stripping resistance.") if mod else f"Unmodified {bc} is adequate at this traffic and temperature."})
    if x.rainfall > 1500 or x.water_table < 1.5:
        out.append({"item": "Anti-stripping", "choice": "Hydrated lime 2% or approved anti-stripping agent", "clause": "MoRTH 500 · retained stability ≥ 80%",
                    "why": f"Rainfall {x.rainfall:.0f} mm/year{' and a shallow water table' if x.water_table < 1.5 else ''}: moisture damage is the main threat to bituminous mixes."})
    return out


def base_materials(x: AdvisorIn, msa: float):
    out = []
    drainage = x.rainfall > 1000 or x.water_table < 1.0 or x.flood_prone
    out.append({"item": "Granular sub-base", "choice": "GSB Grade I/III (drainage layer, open-graded)" if drainage else "GSB Grade II/IV (close-graded)",
                "clause": "MoRTH 401 · IRC:SP:42", "why": "Water must leave the pavement quickly: rainfall {:.0f} mm{}.".format(x.rainfall, ', flood-prone' if x.flood_prone else '') if drainage else "Dry setting: a dense close-graded GSB gives more strength per mm."})
    if x.aggregates_scarce or msa > 80:
        out.append({"item": "Base", "choice": "Cement-treated base (CTB) 120–150 mm + crack-relief aggregate interlayer", "clause": "IRC:37-2018 cl. 7 · IRC:SP:89",
                    "why": ("Good aggregates are scarce locally; " if x.aggregates_scarce else "") + f"traffic {msa:.0f} msa; a bound base cuts bituminous thickness and quarry demand."})
    else:
        out.append({"item": "Base", "choice": "Wet mix macadam 250 mm, laid with AI-MC paver", "clause": "MoRTH 406", "why": "Proven unbound base; aggregates are available."})
    if x.rap_available and x.purpose != "new":
        out.append({"item": "Recycling", "choice": "20–30% RAP in DBM / BC", "clause": "IRC:120", "why": "Milled material on site lowers binder and aggregate demand and cost by about 15–20%."})
    return out


def earthworks(x: AdvisorIn):
    out = []
    if x.cbr < 3:
        out.append({"item": "Subgrade", "choice": "300–500 mm capping layer (granular or lime-stabilised) under a 500 mm subgrade", "clause": "IRC:37-2018 cl. 6 · IRC:SP:89",
                    "why": f"CBR {x.cbr:.1f}% is below 3%: the soil cannot carry construction traffic or the pavement without improvement."})
    elif x.cbr < 5:
        out.append({"item": "Subgrade", "choice": "Lime (3–4%) or cement (2–3%) stabilisation of the top 300 mm, or geogrid", "clause": "IRC:SP:89 · IRC:SP:59",
                    "why": f"CBR {x.cbr:.1f}%: stabilisation lifts the effective CBR to 10%+ and saves 100–150 mm of granular layers."})
    else:
        out.append({"item": "Subgrade", "choice": "500 mm selected soil compacted to 97% MDD", "clause": "MoRTH 305", "why": f"CBR {x.cbr:.1f}% is adequate; control compaction and moisture."})
    if x.flyash_km <= 300:
        out.append({"item": "Embankment fill", "choice": "Fly ash core with 1–2 m soil cover", "clause": "MoEFCC fly ash notification (300 km) · IRC:SP:58",
                    "why": f"A thermal power plant is {x.flyash_km:.0f} km away: fly ash use is mandatory within 300 km, and it saves borrow soil."})
    if x.emb_height > 6:
        out.append({"item": "High embankment", "choice": "Slope-stability design, geotextile reinforcement, stone-pitched or geocell slopes", "clause": "IRC:75 · IRC:56",
                    "why": f"Embankment height {x.emb_height:.1f} m: slope failure and erosion govern."})
    if x.flood_prone or x.water_table < 1.0:
        out.append({"item": "Grade line", "choice": "Keep the subgrade bottom at least 1.0 m above HFL / water table, add sub-surface drains", "clause": "IRC:37-2018 cl. 6 · IRC:SP:42",
                    "why": "Saturated subgrade loses most of its strength; raising the grade is cheaper than repairing failures."})
    return out


# ------------------------------------------------------------------------------------ design & cost
def flexible_design(x: AdvisorIn, msa: float):
    E_bit = 3000 if (msa > 30 or x.max_temp > 38) else 2000
    gsb = 250 if x.cbr < 5 else 200
    ctb = 120 if (x.aggregates_scarce or msa > 80) else 0
    wmm = 100 if ctb else 250
    bc = 50 if msa > 50 else 40
    best = None
    for hb in range(80, 321, 5):
        et, ev, Es, Eg = response(hb, wmm + gsb, E_bit, max(x.cbr, 10 if x.cbr < 5 else x.cbr), ctb)
        Nf, Nr = lives(et, ev, E_bit, msa)
        best = {"h_bit": hb, "et": et, "ev": ev, "Nf": Nf, "Nr": Nr, "Es": Es, "Eg": Eg}
        if Nf >= msa and Nr >= msa:
            break
    hb = best["h_bit"]
    layers = [{"layer": "Bituminous concrete (BC)", "mm": bc, "spec": "MoRTH 509"},
              {"layer": "Dense bituminous macadam (DBM)", "mm": max(50, hb - bc), "spec": "MoRTH 507"}]
    if ctb:
        layers += [{"layer": "Aggregate interlayer (crack relief)", "mm": wmm, "spec": "IRC:37-2018"}, {"layer": "Cement-treated base", "mm": ctb, "spec": "IRC:SP:89"}]
    else:
        layers.append({"layer": "Wet mix macadam (WMM)", "mm": wmm, "spec": "MoRTH 406"})
    layers.append({"layer": "Granular sub-base (GSB)", "mm": gsb, "spec": "MoRTH 401"})
    layers.append({"layer": "Subgrade (97% MDD)", "mm": 500, "spec": "MoRTH 305"})
    W = 3.5 * x.lanes + 3.0  # carriageway plus paved shoulders, m
    cost = (bc * RATE["BC"] + max(50, hb - bc) * RATE["DBM"] + wmm * RATE["WMM"] + ctb * RATE["CTB"] + gsb * RATE["GSB"] + 500 * RATE["subgrade"]) / 1000 * W * 1000
    return {"type": "Flexible (bituminous)", "layers": layers, "cost_cr_km": cost / 1e7, "check": best, "E_bit": E_bit, "width": W}


def rigid_design(x: AdvisorIn, msa: float):
    h = min(340, max(250, 280 + 25 * math.log2(max(msa, 5) / 50)))
    h = 10 * round(h / 10)
    W = 3.5 * x.lanes + 3.0
    cost = (h * RATE["PQC"] + 150 * RATE["DLC"] + 150 * RATE["GSB"] + 500 * RATE["subgrade"]) / 1000 * W * 1000
    layers = [{"layer": "Pavement quality concrete (M40, dowelled joints)", "mm": h, "spec": "IRC:58 · MoRTH 602"},
              {"layer": "Dry lean concrete", "mm": 150, "spec": "MoRTH 601"}, {"layer": "GSB drainage layer", "mm": 150, "spec": "MoRTH 401"},
              {"layer": "Subgrade (97% MDD)", "mm": 500, "spec": "MoRTH 305"}]
    return {"type": "Rigid (concrete)", "layers": layers, "cost_cr_km": cost / 1e7, "width": W}


def npv(items: list[tuple[float, float]], r=0.08):
    return sum(c / (1 + r) ** t for t, c in items)


def lcc(flex, rigid, x: AdvisorIn):
    W = flex["width"]
    renew = 40 * RATE["BC"] / 1000 * W * 1000 / 1e7
    overlay = (50 * RATE["BC"] + 60 * RATE["DBM"]) / 1000 * W * 1000 / 1e7
    routine_f, routine_r = 0.045, 0.02
    f_items = [(0, flex["cost_cr_km"])] + [(t, renew) for t in (6, 12, 24)] + [(18, overlay)] + [(t, routine_f) for t in range(1, 31)]
    r_items = [(0, rigid["cost_cr_km"])] + [(t, 0.12) for t in (10, 20)] + [(t, routine_r) for t in range(1, 31)]
    return npv(f_items), npv(r_items)


# ------------------------------------------------------------------------------------ condition & prediction
def snc(h_bit, wmm, gsb, cbr, ctb=0):
    sn = 0.44 * h_bit / 25.4 + 0.14 * wmm / 25.4 + 0.20 * ctb / 25.4 + 0.11 * gsb / 25.4
    lc = math.log10(max(cbr, 1))
    return sn + max(0.0, 3.51 * lc - 0.85 * lc * lc - 1.43)


def roughness(iri0: float, SNC: float, msa_yr: float, years: int, age0: float = 0, m: float = 0.023, resets: dict | None = None, renew_at: float | None = None, renew_to: float = 2.3):
    """HDM-4 style: structural + environmental roughness growth, IRI in m/km. `renew_at` applies a renewal coat whenever IRI reaches it."""
    out, iri, age = [], iri0, age0
    for t in range(years + 1):
        if resets and t in resets:
            iri, SNC, age = resets[t]["iri"], resets[t].get("snc", SNC), 0
        if renew_at and t > 0 and iri >= renew_at:
            iri, age = renew_to, 0
        out.append(round(min(iri, 12.0), 2))
        d_str = 134 * math.exp(m * age) * (1 + SNC) ** -5 * msa_yr
        iri = iri + 1.04 * math.exp(m * age) * (d_str + m * iri)
        age += 1
    return out


def allowable_deflection(msa):
    return 1.32 * max(msa, 0.5) ** -0.2  # fit to IRC:81 design curves, mm


def maintenance(x: AdvisorIn, msa: float):
    Da = allowable_deflection(msa)
    W = 3.5 * x.lanes + 3.0
    reasons = []
    if x.deflection > 2 * Da or x.cracking > 30 or x.iri > 6.0:
        if x.deflection > 2 * Da: reasons.append(f"deflection {x.deflection:.2f} mm is over twice the allowable {Da:.2f} mm")
        if x.cracking > 30: reasons.append(f"{x.cracking:.0f}% of the area is cracked")
        if x.iri > 6: reasons.append(f"roughness {x.iri:.1f} m/km")
        act = {"action": "Reconstruct", "detail": "Remove the failed pavement and rebuild to a new design (see the design below); recycle the milled layers.",
               "clause": "IRC:82 · IRC:37", "cost_cr_km": None, "reset": {"iri": 2.0}}
    elif x.deflection > Da or x.cracking > 15 or x.rutting > 20:
        if x.deflection > Da: reasons.append(f"deflection {x.deflection:.2f} mm exceeds the allowable {Da:.2f} mm for {msa:.0f} msa")
        if x.cracking > 15: reasons.append(f"structural cracking over {x.cracking:.0f}% of the area")
        if x.rutting > 20: reasons.append(f"ruts of {x.rutting:.0f} mm")
        h_bm = max(50, 550 * math.log10(max(x.deflection, Da * 1.01) / Da))
        h = 10 * round(0.7 * h_bm / 10)
        act = {"action": "Structural overlay", "detail": f"Mill ruts, then DBM {max(50, h - 40):.0f} mm + BC 40 mm (from Benkelman/FWD deflection).",
               "clause": "IRC:81 · IRC:115", "cost_cr_km": (max(50, h - 40) * RATE["DBM"] + 40 * RATE["BC"]) / 1000 * W * 1000 / 1e7, "reset": {"iri": 2.2, "add_bit": h}}
    elif x.iri > 3.5 or x.rutting > 10 or x.ravelling > 10:
        if x.iri > 3.5: reasons.append(f"roughness {x.iri:.1f} m/km affects ride and vehicle costs")
        if x.rutting > 10: reasons.append(f"ruts of {x.rutting:.0f} mm trap water")
        if x.ravelling > 10: reasons.append(f"ravelling over {x.ravelling:.0f}% of the surface")
        act = {"action": "Renewal: mill and inlay BC 40 mm", "detail": "Mill 40 mm and relay BC" + (" with 20–30% RAP" if x.rap_available else "") + "; the structure is still sound.",
               "clause": "IRC:82 · IRC:120", "cost_cr_km": 40 * RATE["BC"] / 1000 * W * 1000 / 1e7 * (0.85 if x.rap_available else 1), "reset": {"iri": 2.3, "add_bit": 0}}
    elif x.cracking > 5 or x.iri > 2.8:
        reasons.append(f"surface cracking {x.cracking:.0f}% with a sound structure (deflection {x.deflection:.2f} ≤ {Da:.2f} mm)")
        act = {"action": "Preventive: microsurfacing", "detail": "Seal the surface with microsurfacing (Type III) before water reaches the base.",
               "clause": "IRC:SP:81", "cost_cr_km": RATE["micro_m2"] * W * 1000 / 1e7, "reset": {"iri": max(2.0, x.iri - 0.4), "add_bit": 0}}
    else:
        reasons.append(f"roughness {x.iri:.1f} m/km, cracking {x.cracking:.0f}%, ruts {x.rutting:.0f} mm and deflection {x.deflection:.2f} mm are all within limits")
        act = {"action": "Routine maintenance", "detail": f"Crack sealing and pothole patching ({x.potholes:.0f} potholes/km), drain cleaning before the monsoon.",
               "clause": "IRC:SP:83 · IRC:82", "cost_cr_km": (x.potholes * 2 * RATE["patch_m2"] + x.cracking / 100 * W * 1000 * 0.3 * RATE["crack_m"]) / 1e7 + 0.01, "reset": None}
    act["reasons"] = reasons
    act["allowable_deflection"] = round(Da, 2)
    return act


# ------------------------------------------------------------------------------------ main
def advise(x: AdvisorIn) -> dict:
    msa = design_msa(x)
    flex, rigid = flexible_design(x, msa), rigid_design(x, msa)
    f_lcc, r_lcc = lcc(flex, rigid, x)
    choose_rigid = (r_lcc < f_lcc * 0.97) or (x.cbr < 4 and msa > 100) or (x.flood_prone and msa > 60)
    materials = binders(x, msa) + base_materials(x, msa) + earthworks(x)
    chk = flex["check"]
    msa_yr = msa / max(1, x.design_life)
    assumptions = [
        "Standard axle 80 kN on dual wheels, tyre pressure 0.56 MPa; bituminous modulus {} MPa at 35 °C.".format(flex["E_bit"]),
        "Strains from a simplified mechanistic response (Odemark + Boussinesq); verify the final section in IITPAVE.",
        "Unit rates are indicative 2025 values; replace with the state Schedule of Rates for estimates.",
        "Roughness growth uses HDM-4 style relations with an environmental coefficient of 0.023 (sub-tropical).",
    ]
    out: dict = {"inputs": x.model_dump(), "design_msa": round(msa, 1), "materials": materials, "assumptions": assumptions}
    years = 20
    if x.purpose == "new":
        rec = rigid if choose_rigid else flex
        L = {l["layer"]: l["mm"] for l in flex["layers"]}
        hb = sum(v for k, v in L.items() if "bituminous" in k.lower() or "macadam (DBM)" in k)
        SN = 8.0 if choose_rigid else snc(hb, L.get("Wet mix macadam (WMM)", L.get("Aggregate interlayer (crack relief)", 0)), L.get("Granular sub-base (GSB)", 200), x.cbr, L.get("Cement-treated base", 0))
        do_nothing = roughness(2.0, SN, msa_yr, years)
        trig = next((t for t, v in enumerate(do_nothing) if v >= 3.5), None)
        treated = roughness(2.0, SN, msa_yr, years, renew_at=3.5)
        out.update({
            "decision": {"action": f"Build {rec['type'].split(' ')[0].lower()} pavement", "headline": f"{rec['type']} pavement, {sum(l['mm'] for l in rec['layers'][:-1])} mm above the subgrade, for {msa:.0f} msa",
                         "reasons": [f"Design traffic {msa:.0f} msa over {x.design_life} years (CVPD {x.cvpd:.0f}, growth {x.growth*100:.0f}%).",
                                     f"Subgrade CBR {x.cbr:.0f}% gives a resilient modulus of {chk['Es']:.0f} MPa.",
                                     f"Flexible section: fatigue life {chk['Nf']:.0f} msa and rutting life {chk['Nr']:.0f} msa against {msa:.0f} msa required.",
                                     f"30-year life-cycle cost: flexible ₹{f_lcc:.1f} Cr/km vs rigid ₹{r_lcc:.1f} Cr/km (present value at 8%)."]
                         + (["Rigid pavement is chosen for its lower life-cycle cost and resistance to water and weak subgrade."] if choose_rigid else ["Flexible pavement is chosen: lower life-cycle cost and staged strengthening is possible."]),
                         "confidence": "medium" if abs(f_lcc - r_lcc) / f_lcc < 0.08 else "high"},
            "design": rec,
            "alternatives": [{"name": flex["type"], "initial_cr_km": round(flex["cost_cr_km"], 2), "lcc_cr_km": round(f_lcc, 2), "chosen": not choose_rigid, "layers": flex["layers"]},
                             {"name": rigid["type"], "initial_cr_km": round(rigid["cost_cr_km"], 2), "lcc_cr_km": round(r_lcc, 2), "chosen": choose_rigid, "layers": rigid["layers"]}],
            "check": {"tensile_strain_micro": round(chk["et"] * 1e6), "vertical_strain_micro": round(chk["ev"] * 1e6), "fatigue_life_msa": round(chk["Nf"], 1),
                      "rutting_life_msa": round(chk["Nr"], 1), "required_msa": round(msa, 1), "subgrade_mr": round(chk["Es"]), "granular_mr": round(chk["Eg"])},
            "prediction": {"years": list(range(years + 1)), "do_nothing": do_nothing, "treated": treated, "trigger_iri": 3.5,
                           "next_intervention_year": trig, "note": f"Renewal coat due around year {trig}." if trig else "No renewal needed within 20 years."},
        })
    else:
        m = maintenance(x, msa)
        SN = snc(150, 250, 200, x.cbr) - max(0.0, x.cracking / 100 * 1.2) - max(0.0, (x.deflection - 0.5) * 1.5)
        do_nothing = roughness(x.iri, SN, msa_yr, years, age0=x.age)
        resets = None
        if m.get("reset"):
            r = m["reset"]
            resets = {0: {"iri": r["iri"], "snc": SN + 0.4 * r.get("add_bit", 0) / 25.4 * 0.8 + (2.0 if m["action"] == "Reconstruct" else 0)}}
        treated = roughness(x.iri, SN, msa_yr, years, age0=x.age, resets=resets)
        if resets is None:
            treated = roughness(x.iri, SN, msa_yr, years, age0=x.age, renew_at=3.5)
        trig = next((t for t, v in enumerate(treated) if t > 0 and v >= 3.5), None)
        fail = next((t for t, v in enumerate(do_nothing) if v >= 6.0), None)
        out.update({
            "decision": {"action": m["action"], "headline": f"{m['action']}: {m['detail']}", "reasons": [r[0].upper() + r[1:] + "." for r in m["reasons"]]
                         + [f"Allowable deflection for {msa:.0f} msa is {m['allowable_deflection']} mm (IRC:81 curves)."]
                         + ([f"If nothing is done, roughness reaches 6 m/km (reconstruction territory) in about {fail} years."] if fail is not None else []),
                         "confidence": "high" if m["action"] in ("Routine maintenance", "Reconstruct") else "medium", "clause": m["clause"]},
            "treatment": {"action": m["action"], "detail": m["detail"], "cost_cr_km": round(m["cost_cr_km"], 2) if m.get("cost_cr_km") else round(flex["cost_cr_km"], 2), "clause": m["clause"]},
            "design": flex if m["action"] == "Reconstruct" else None,
            "prediction": {"years": list(range(years + 1)), "do_nothing": do_nothing, "treated": treated, "trigger_iri": 3.5,
                           "next_intervention_year": trig, "note": f"After treatment, the next intervention falls due around year {trig}." if trig else "Treatment holds roughness below 3.5 m/km for 20 years."},
        })
    pr = out["prediction"]
    t = pr["treated"]
    pr["renewals"] = [k for k in range(1, len(t)) if t[k] < t[k - 1] - 0.3]
    if pr["renewals"] and x.purpose != "new" and out["decision"]["action"] == "Routine maintenance":
        pr["note"] = "Keep up routine maintenance; renewal coats fall due around year " + ", ".join(str(k) for k in pr["renewals"]) + "."
    elif pr["renewals"] and x.purpose == "new":
        pr["note"] = "First renewal coat around year {}; then around year {}.".format(pr["renewals"][0], ", ".join(str(k) for k in pr["renewals"][1:]) or "—")
    return out


# ------------------------------------------------------------------------------------ defaults from the twin
CLIMATE = [("Gujarat", 42, 1000), ("Rajasthan", 45, 550), ("Haryana", 44, 600), ("Delhi", 44, 750), ("Uttar Pradesh", 44, 900), ("Karnataka", 36, 900),
           ("Kerala", 34, 3000), ("Goa", 34, 3000), ("Maharashtra", 40, 1400), ("Madhya Pradesh", 44, 1100), ("Telangana", 43, 900), ("Andhra", 42, 1000),
           ("Odisha", 41, 1450), ("Tamil", 40, 950)]


def defaults(cid: str | None, part: dict | None) -> dict:
    x = AdvisorIn()
    meta = next((c for c in list_corridors() if c["id"] == cid), None) if cid else None
    if meta:
        st = (meta.get("state") or "") + " " + (meta.get("name") or "")
        for name, t, r in CLIMATE:
            if name.lower() in st.lower():
                x.max_temp, x.rainfall = t, r
                break
        lanes = "".join(ch for ch in str(meta.get("lanes", "4")) if ch.isdigit())
        x.lanes = int(lanes[0]) if lanes else 4
        x.cvpd = 9000 if x.lanes >= 6 else 4500 if x.lanes >= 4 else 2500
        if "express" in (meta.get("name") or "").lower() or (meta.get("mode") or "").lower().startswith("expr"):
            x.cvpd = 12000
    if part:
        x.emb_height = float(part.get("emb_height") or x.emb_height)
        x.purpose = "repair" if part.get("progress", 0) >= 0.999 else "new"
        if part.get("kind") == "high_embankment":
            x.emb_height = max(x.emb_height, 6.5)
        if part.get("kind") == "depressed":
            x.water_table = 1.0
    return x.model_dump()
