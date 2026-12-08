"""Fix proposals for review observations, and the twin story that explains each one.

For every observation PRAMAAN works out what would make the DPR compliant, the realistic alternatives, and what
each one does for safety, speed, land, cost and the contract, using the DPR's own figures where it has them
(design traffic, pavement layers, civil cost per km) and indicative rates elsewhere. Findings that sit on the
road also get a story: camera shots along the corridor and the overlays the twin draws (red = the DPR as
drawn, green = the suggested change).

Every figure is a screening estimate for the appraisal discussion, not a design.
"""
from __future__ import annotations

import math
import re

from .advisor import RATE, lives, response
from .twin.model import load_corridor

LAND_CR_HA = 1.2      # ₹ Cr per hectare, rural acquisition incl. RFCTLARR multipliers (indicative)
RS_WALL_M2 = 9000     # ₹ per m² of reinforced-soil wall face (indicative)
SR_M2 = 2900          # ₹ per m² of service road incl. crust and earthwork (indicative)
BARRIER_M = 6500      # ₹ per m of crash barrier + glare screen (indicative)
E_MAX, F_SIDE = 0.07, 0.15   # IRC:73 superelevation limit (plain) and side friction
DESIGN_V = 100
RED, GREEN, AMBER, BLUE = "#c62828", "#2e7d32", "#c77700", "#2c5c9a"


# ------------------------------------------------------------------------------------ helpers
def _num(s, default=None):
    m = re.findall(r"\d+(?:\.\d+)?", str(s))
    return [float(x) for x in m] if m else default


def cr(v: float) -> float:
    return round(v / 1e7, 2)


def speed_for_radius(R: float) -> float:
    return math.sqrt(127 * R * (E_MAX + F_SIDE))


def curve_cmf(R: float, Lc_m: float, spiral: bool = True) -> float:
    """HSM Part C crash modification factor for a horizontal curve (rural two-lane form, used as an index)"""
    Lc = max(Lc_m, 30) / 1609.34
    return (1.55 * Lc + 80.2 / (R * 3.2808) - (0.012 if spiral else 0)) / (1.55 * Lc)


class Geo:
    """corridor centreline in a local metric frame (x east, y north) around its middle"""

    def __init__(self, cid: str):
        c = load_corridor(cid)
        self.meta = {k: v for k, v in c.items() if k != "points"}
        self.P = c["points"]
        self.lat0 = sum(p["lat"] for p in self.P) / len(self.P)
        self.lon0 = sum(p["lon"] for p in self.P) / len(self.P)
        phi = math.radians(self.lat0)
        self.kx = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
        self.ky = 111132.92 - 559.82 * math.cos(2 * phi)
        self.ch0, self.ch1 = self.P[0]["ch"], self.P[-1]["ch"]

    def _at(self, ch, key):
        P = self.P
        ch = min(self.ch1, max(self.ch0, ch))
        lo, hi = 0, len(P) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if P[mid]["ch"] <= ch:
                lo = mid
            else:
                hi = mid
        a, b = P[lo], P[hi]
        t = 0 if b["ch"] == a["ch"] else (ch - a["ch"]) / (b["ch"] - a["ch"])
        return a[key] + (b[key] - a[key]) * t

    def xy(self, ch):
        return ((self._at(ch, "lon") - self.lon0) * self.kx, (self._at(ch, "lat") - self.lat0) * self.ky)

    def frl(self, ch):
        return self._at(ch, "frl")

    def ll(self, x, y):
        return [round(self.lon0 + x / self.kx, 7), round(self.lat0 + y / self.ky, 7)]

    def clamp(self, ch):
        return min(self.ch1 - 1, max(self.ch0 + 1, ch))


def _unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1
    return dx / L, dy / L


def _shoelace(poly):
    return abs(sum(poly[i][0] * poly[i - 1][1] - poly[i - 1][0] * poly[i][1] for i in range(len(poly)))) / 2


def option(key, label, verdict, cost_cr, effects, pros=(), cons=(), recommended=False):
    return {"key": key, "label": label, "verdict": verdict, "cost_cr": cost_cr, "effects": effects,
            "pros": list(pros), "cons": list(cons), "recommended": recommended}


def eff(label, before, after, tone, note=""):
    return {"label": label, "before": before, "after": after, "tone": tone, "note": note}


def shot(ch, view="oblique", dist=1.0):
    return {"ch": round(ch, 1), "view": view, "dist": dist}


def step(title, text, cam, show, metrics=()):
    return {"title": title, "text": text, "cam": cam, "show": list(show), "metrics": list(metrics)}


def metric(label, value, tone="info"):
    return {"label": label, "value": value, "tone": tone}


# ------------------------------------------------------------------------------------ project figures from the DPR
def project(review: dict, g: Geo) -> dict:
    ex = review.get("extracted", {}).get("dpr_main", {})
    length_km = g.meta.get("length_m", 50000) / 1000
    civil = (ex.get("cost_totals", {}).get("civil") or {}).get("amount")
    flex = ex.get("pavement_flexible") or {}
    layers = {k: v.get("mcw") for k, v in flex.items() if isinstance(v, dict) and v.get("mcw")}
    return {
        "length_km": length_km,
        "civil_cr_km": round(civil / 1e7 / length_km, 2) if civil else 14.0,
        "civil_from_dpr": bool(civil),
        "msa": (ex.get("msa_design") or {}).get("value") or 75.0,
        "cbr": (ex.get("cbr_design") or {}).get("value") or 8.0,
        "layers": layers,
    }


# ------------------------------------------------------------------------------------ geometry fixes
def curve_path(g: Geo, ch_a: float, ch_b: float, R: float, delta: float, PI, u_in, u_out, ext: float):
    """tangent – circular arc – tangent through a fixed PI, as lon/lat points"""
    a = abs(delta)
    T = R * math.tan(a / 2)
    TC = (PI[0] - T * u_in[0], PI[1] - T * u_in[1])
    CT = (PI[0] + T * u_out[0], PI[1] + T * u_out[1])
    s = 1 if delta > 0 else -1
    n = (-u_in[1] * s, u_in[0] * s)
    C = (TC[0] + R * n[0], TC[1] + R * n[1])
    th0 = math.atan2(TC[1] - C[1], TC[0] - C[0])
    pts = []
    for k in range(8):  # approach tangent
        d = ext * (1 - k / 8)
        pts.append((TC[0] - d * u_in[0], TC[1] - d * u_in[1]))
    N = max(12, int(R * a / 6))
    for k in range(N + 1):  # circular arc
        th = th0 + s * a * k / N
        pts.append((C[0] + R * math.cos(th), C[1] + R * math.sin(th)))
    for k in range(1, 9):  # departure tangent
        d = ext * k / 8
        pts.append((CT[0] + d * u_out[0], CT[1] + d * u_out[1]))
    return pts, T


def fix_curve(o, g: Geo, pj: dict):
    R0 = float(o["extracted"])
    nums = _num(o["expected"], [250, 400])
    R_abs, R_des = (nums + [400])[:2] if len(nums) >= 2 else (nums[0], 400)
    a, b = o["ch_from"], o["ch_to"] or o["ch_from"]
    mid = (a + b) / 2
    P1, P0 = g.xy(a - 60), g.xy(a - 170)
    Q0, Q1 = g.xy(b + 60), g.xy(b + 170)
    u_in, u_out = _unit(P0, P1), _unit(Q0, Q1)
    delta = math.atan2(u_in[0] * u_out[1] - u_in[1] * u_out[0], u_in[0] * u_out[0] + u_in[1] * u_out[1])
    theory = max(b - a, 40) / R0
    if abs(delta) < math.radians(2.5):
        # the 100 m survey polyline smooths short curves away; use the curve report's own deflection
        h = _unit(g.xy(mid - 80), g.xy(mid + 80))
        s = 1 if delta >= 0 else -1
        half = theory / 2
        u_in = (h[0] * math.cos(-s * half) - h[1] * math.sin(-s * half), h[0] * math.sin(-s * half) + h[1] * math.cos(-s * half))
        u_out = (h[0] * math.cos(s * half) - h[1] * math.sin(s * half), h[0] * math.sin(s * half) + h[1] * math.cos(s * half))
        delta = s * theory
        PI = g.xy(mid)
    else:
        # intersection of the approach tangents
        d = u_in[0] * (-u_out[1]) - u_in[1] * (-u_out[0])
        if abs(d) < 1e-9:
            PI = g.xy(mid)
        else:
            rx, ry = Q0[0] - P1[0], Q0[1] - P1[1]
            t = (rx * (-u_out[1]) - ry * (-u_out[0])) / d
            PI = (P1[0] + t * u_in[0], P1[1] + t * u_in[1])
    A = abs(delta)
    target = R_des if R0 < R_des else R0
    choices = [("desirable", R_des), ("absolute", R_abs)] if R0 < R_abs else [("desirable", R_des)]
    ext = 90

    old_pts, T0 = curve_path(g, a, b, R0, delta, PI, u_in, u_out, ext + (R_des * math.tan(A / 2) - R0 * math.tan(A / 2)))
    results = {}
    for key, R in choices:
        pts, T = curve_path(g, a, b, R, delta, PI, u_in, u_out, ext)
        span = T + ext
        # path between the same two tangent points: a flatter curve is shorter
        L_old = 2 * span - 2 * R0 * math.tan(A / 2) + R0 * A
        L_new = 2 * span - 2 * T + R * A
        poly = pts + list(reversed(curve_path(g, a, b, R0, delta, PI, u_in, u_out, ext + T - R0 * math.tan(A / 2))[0]))
        land_ha = _shoelace(poly) / 1e4  # the right of way shifts with the centreline
        shift = R * (1 / math.cos(A / 2) - 1) - R0 * (1 / math.cos(A / 2) - 1)
        v = min(DESIGN_V, speed_for_radius(R))
        cmf = curve_cmf(R, R * A) / curve_cmf(R0, R0 * A)
        cost = land_ha * LAND_CR_HA + (L_new - L_old) / 1000 * pj["civil_cr_km"]
        results[key] = dict(R=R, pts=pts, T=T, L_new=L_new, L_old=L_old, land=land_ha, shift=shift, v=v, cmf=cmf, cost=cost)
    v0 = speed_for_radius(R0)
    opts = []
    for key, R in choices:
        r = results[key]
        label = f"Re-design to R {int(R)} m ({'desirable' if key == 'desirable' else 'absolute minimum'})"
        opts.append(option(key, label, "Compliant" if key == "desirable" else "Compliant at the limit", round(r["cost"], 2), [
            eff("Safe speed on the curve", f"{v0:.0f} km/h", f"{r['v']:.0f} km/h", "good", f"√(127·R·(e+f)), e {E_MAX}, f {F_SIDE}"),
            eff("Expected crashes on the curve", "100", f"{r['cmf'] * 100:.0f}", "good", "HSM curve crash factor, relative"),
            eff("Centreline moves inward", "0 m", f"{r['shift']:.1f} m", "neutral", "at the middle of the curve"),
            eff("Extra land", "0 ha", f"{r['land']:.2f} ha", "bad", f"₹{LAND_CR_HA} Cr/ha indicative"),
            eff("Road length", f"{r['L_old']:.0f} m", f"{r['L_new']:.0f} m", "good" if r["L_new"] <= r["L_old"] else "bad", "between the same two tangent points"),
        ], pros=[f"Drivers can hold {r['v']:.0f} km/h without braking into the bend", "No speed restriction or deviation approval needed"],
            cons=[f"About {r['land']:.2f} ha of extra land on the inside of the bend", "Plan & profile and land schedule to be revised"]))
    opts.append(option("keep", f"Keep R {int(R0)} m with a speed restriction", "Needs an approved deviation",
                       round(0.18, 2), [
        eff("Safe speed on the curve", f"{v0:.0f} km/h", f"{v0:.0f} km/h (posted {int(v0 // 10 * 10 - 10)})", "bad", "the rest of the road is designed for 100"),
        eff("Expected crashes on the curve", "100", "≈90", "neutral", "chevrons, rumble strips and signs, typical 10% effect"),
        eff("Extra land", "0 ha", "0 ha", "good"),
    ], pros=["No extra land, no change to drawings"], cons=["A sudden speed drop on a 100 km/h road is a classic crash location", "Deviation needs approval and a safety audit"]))
    key = "desirable"
    if R0 < R_abs and results["desirable"]["land"] > 1.5:
        key = "absolute"
    if R0 >= R_abs and results["desirable"]["land"] > 1.0:
        key = "keep"
    for x in opts:
        x["recommended"] = x["key"] == key
    best = results.get(key) or results["desirable"]
    why = {"desirable": f"R {int(R_des)} m removes the speed drop for {best['land']:.2f} ha of land, and the flatter curve is even {abs(best['L_old'] - best['L_new']):.0f} m shorter.",
           "absolute": f"R {int(R_abs)} m is the least change that complies; the desirable radius would need {results['desirable']['land']:.1f} ha.",
           "keep": f"The curve already meets the absolute minimum and the desirable radius needs {results['desirable']['land']:.1f} ha; keep it with a declared speed limit."}[key]

    rd = results.get(key) or results["desirable"]
    show_new = key != "keep"
    ov = [
        {"id": "dpr", "type": "path", "pts": [g.ll(*p) for p in old_pts], "color": RED, "width": 3.2, "label": f"DPR curve · R {int(R0)} m"},
        {"id": "fix", "type": "path", "pts": [g.ll(*p) for p in rd["pts"]], "color": GREEN, "width": 3.2, "label": f"Suggested · R {int(rd['R'])} m"},
        {"id": "land", "type": "area", "pts": [g.ll(*p) for p in (rd["pts"] + list(reversed(old_pts)))], "color": AMBER, "label": f"{rd['land']:.2f} ha extra land"},
        {"id": "m_dpr", "type": "marker", "ch": mid, "offset": -26, "text": f"R {int(R0)} m · safe at {v0:.0f} km/h", "tone": "bad"},
        {"id": "m_fix", "type": "marker", "ch": mid, "offset": 26, "text": f"R {int(rd['R'])} m · safe at {rd['v']:.0f} km/h", "tone": "good"},
        {"id": "m_req", "type": "marker", "ch": mid, "offset": 0, "text": f"IRC:SP:84 needs ≥ {int(R_abs)} m, desirable {int(R_des)} m", "tone": "info"},
    ]
    steps = [
        step("Where it is", f"Chainage {fmt_ch(a)}: a horizontal curve on the 100 km/h main carriageway.",
             shot(mid, "high", 1.25), [], [metric("Finding", o["severity_final"], "bad"), metric("Rule", o["rule_id"])]),
        step("What the DPR draws", f"The DPR curve has a radius of {int(R0)} m. A car can only take it safely at about {v0:.0f} km/h, so drivers coming off a 100 km/h straight must brake hard into the bend.",
             shot(mid, "top", 0.9), ["dpr", "m_dpr"], [metric("Radius", f"{int(R0)} m", "bad"), metric("Safe speed", f"{v0:.0f} km/h", "bad")]),
        step("What the code asks", f"IRC:SP:84 Table 2.6 sets {int(R_abs)} m as the absolute minimum and {int(R_des)} m as desirable for plain terrain.",
             shot(mid, "top", 0.9), ["dpr", "m_req"], [metric("Absolute min.", f"{int(R_abs)} m"), metric("Desirable", f"{int(R_des)} m")]),
    ]
    if show_new:
        steps += [
            step("The suggested change", f"Flatten the bend to R {int(rd['R'])} m through the same intersection point. The centreline moves {rd['shift']:.1f} m inward at the middle and the tangents meet the new arc {rd['T'] - R0 * math.tan(A / 2):.0f} m earlier on each side.",
                 shot(mid, "top", 0.9), ["dpr", "fix", "m_fix"], [metric("New radius", f"{int(rd['R'])} m", "good"), metric("Inward shift", f"{rd['shift']:.1f} m")]),
            step("What it costs", f"The new alignment takes about {rd['land']:.2f} ha more land on the inside of the bend. Because a flatter curve is shorter between the same tangents, the road is {abs(rd['L_old'] - rd['L_new']):.0f} m {'shorter' if rd['L_new'] <= rd['L_old'] else 'longer'}.",
                 shot(mid, "oblique", 0.8), ["dpr", "fix", "land"], [metric("Extra land", f"{rd['land']:.2f} ha", "bad"), metric("Net cost", f"₹{rd['cost']:.2f} Cr", "bad" if rd["cost"] > 0 else "good")]),
            step("What it gains", f"Safe speed rises from {v0:.0f} to {rd['v']:.0f} km/h, so there is no sudden slow-down. The crash factor for the curve falls to about {rd['cmf'] * 100:.0f}% of the DPR design.",
                 shot(mid - 220, "driver", 1.0), ["fix", "m_fix"], [metric("Safe speed", f"{rd['v']:.0f} km/h", "good"), metric("Crash factor", f"−{100 - rd['cmf'] * 100:.0f}%", "good")]),
        ]
    else:
        steps += [step("Recommended: keep with a speed limit", why, shot(mid - 200, "driver", 1.0), ["dpr", "fix", "m_dpr", "m_fix"],
                       [metric("Land saved", f"{results['desirable']['land']:.2f} ha", "good"), metric("Speed limit", f"{int(v0 // 10 * 10 - 10)} km/h", "bad")])]
    return {
        "kind": "curve", "located": True,
        "title": f"Flatten the curve at {fmt_ch(a)}" if show_new else f"Keep the curve at {fmt_ch(a)} with a speed limit",
        "summary": f"Radius {int(R0)} m is below the {int(R_abs if R0 < R_abs else R_des)} m the code asks for; drivers would have to slow to about {v0:.0f} km/h.",
        "numbers": [metric("DPR radius", f"{int(R0)} m", "bad"), metric("Suggested", f"{int(rd['R'])} m" if show_new else "keep", "good"),
                    metric("Safe speed", f"{v0:.0f} → {rd['v']:.0f} km/h" if show_new else f"{v0:.0f} km/h", "good" if show_new else "bad"),
                    metric("Extra land", f"{rd['land']:.2f} ha" if show_new else "0 ha")],
        "options": opts, "recommendation": {"key": key, "why": why},
        "basis": ["Curve geometry from the curve report radius and the alignment's approach tangents; the new curve keeps the same intersection point.",
                  f"Safe speed √(127·R·(e+f)) with e = {E_MAX}, f = {F_SIDE} (IRC:73 / IRC:SP:84).",
                  "Crash change from the HSM Part C horizontal-curve crash modification factor, used as a relative index.",
                  f"Land at ₹{LAND_CR_HA} Cr/ha (indicative); road cost at ₹{pj['civil_cr_km']} Cr/km {'from the DPR civil cost' if pj['civil_from_dpr'] else '(indicative)'}."],
        "story": {"ch": mid, "range": [mid - 700, mid + 700], "overlays": ov, "steps": steps},
    }


def fix_transition(o, g, pj):
    m = re.search(r"R = (\d+)", o["title"])
    R = float(m.group(1)) if m else 350.0
    mv = re.search(r"For (\d+) km/h", o["observation"])
    vs = float(mv.group(1) if mv else DESIGN_V) / 3.6
    Ls0 = float(o["extracted"]) if o.get("extracted") is not None else 0.0
    Cr_ = min(0.8, max(0.5, 80 / (75 + vs * 3.6)))
    need = float(_num(o["expected"], [0])[0]) if o.get("expected") is not None else max(vs ** 3 / (Cr_ * R), 2.7 * (vs * 3.6) ** 2 / R, 20)
    Ls1 = math.ceil(need / 5) * 5
    C0, C1 = (vs ** 3 / (Ls0 * R) if Ls0 else float("inf")), vs ** 3 / (Ls1 * R)
    jerk0 = f"{C0:.2f} m/s³" if Ls0 else "abrupt"
    a, b = o["ch_from"], o["ch_to"]
    S0, S1 = Ls0 ** 2 / (24 * R), Ls1 ** 2 / (24 * R)
    dl = Ls1 - Ls0
    ov = [
        {"id": "s_in", "type": "band", "a": a, "b": a + max(Ls0, 8), "color": RED, "label": f"Entry transition {Ls0:.0f} m"},
        {"id": "s_out", "type": "band", "a": b - max(Ls0, 8), "b": b, "color": RED, "label": f"Exit transition {Ls0:.0f} m"},
        {"id": "n_in", "type": "band", "a": a - dl, "b": a + Ls0, "color": GREEN, "offset": 0, "label": f"{Ls1} m"},
        {"id": "n_out", "type": "band", "a": b - Ls0, "b": b + dl, "color": GREEN, "label": f"{Ls1} m"},
        {"id": "m0", "type": "marker", "ch": a + Ls0 / 2, "offset": 22, "text": f"Spiral {Ls0:.0f} m: lateral jerk {jerk0}" if Ls0 else "No spiral: curvature starts abruptly", "tone": "bad"},
        {"id": "m1", "type": "marker", "ch": a + Ls0 / 2, "offset": -22, "text": f"Spiral {Ls1} m: {C1:.2f} m/s³ (limit {0.52 if vs < 25 else 0.5})", "tone": "good"},
    ]
    steps = [
        step("Where it is", f"A {R:.0f} m curve at {fmt_ch(a)} designed for {vs * 3.6:.0f} km/h.", shot((a + b) / 2, "high", 1.1), [], [metric("Finding", o["severity_final"]), metric("Rule", o["rule_id"])]),
        step("What the DPR draws", (f"The spiral that eases drivers into the curve is {Ls0:.0f} m long. Steering has to change a little faster than IRC:SP:84 allows ({jerk0})." if Ls0 else "The curve starts straight from the tangent with no spiral, so drivers must turn the wheel at once and superelevation has nowhere to develop."),
             shot(a + Ls0 / 2, "oblique", 0.55), ["s_in", "s_out", "m0"], [metric("Transition", f"{Ls0:.0f} m", "bad"), metric("Jerk", jerk0, "bad")]),
        step("The suggested change", f"Lengthen both transitions to {Ls1} m. The curve shifts inward by only {S1 - S0:.2f} m, inside the existing land.",
             shot(a + Ls0 / 2, "oblique", 0.55), ["n_in", "n_out", "m1"], [metric("Transition", f"{Ls1} m", "good"), metric("Shift", f"+{S1 - S0:.2f} m")]),
        step("What it changes", "Smoother steering into the bend at design speed, no land, no cost beyond redrawing the curve.", shot(a - 150, "driver", 1.0), ["n_in", "n_out"],
             [metric("Cost", "≈ ₹0", "good"), metric("Jerk", f"{jerk0} → {C1:.2f} m/s³", "good")]),
    ]
    return {
        "kind": "transition", "located": True, "title": (f"Lengthen the transitions at {fmt_ch(a)} to {Ls1} m" if Ls0 else f"Add {Ls1} m transitions to the curve at {fmt_ch(a)}"),
        "summary": (f"The {Ls0:.0f} m spiral is just short of the {need:.0f} m needed for comfortable steering at {vs * 3.6:.0f} km/h." if Ls0 else f"A {R:.0f} m circular curve with no spiral transitions; Cl. 2.9.2 requires them at both ends."),
        "numbers": [metric("DPR spiral", f"{Ls0:.0f} m", "bad"), metric("Suggested", f"{Ls1} m", "good"), metric("Land", "none", "good"), metric("Cost", "≈ ₹0", "good")],
        "options": [option("lengthen", f"Lengthen to {Ls1} m", "Compliant", 0.0, [eff("Lateral jerk", jerk0, f"{C1:.2f} m/s³", "good"), eff("Curve shift", f"{S0:.2f} m", f"{S1:.2f} m", "neutral")],
                            ["Fully compliant, drawing change only"], ["Curve setting-out data to be re-issued"], True),
                    option("keep", f"Keep {Ls0:.0f} m" if Ls0 else "Leave as a simple curve", "Non-compliant", 0.0, [eff("Lateral jerk", jerk0, jerk0, "bad")], ["Nothing to redraw"], ["Stays non-compliant with Cl. 2.9.2"])],
        "recommendation": {"key": "lengthen", "why": "A drawing-only change that makes the curve compliant; there is no reason to keep the shortfall."},
        "basis": ["Ls ≥ v³/(C·R), C = 80/(75+V) bounded 0.5–0.8 m/s³ (IRC:SP:84 Cl. 2.9.2).", "Shift S = Ls²/24R."],
        "story": {"ch": (a + b) / 2, "range": [a - 400, b + 400], "overlays": ov, "steps": steps},
    }


def truck_speed(G: float) -> float:
    """crawl speed of a loaded 40 t truck with 200 kW at the wheels (km/h)"""
    return 200000 / (40000 * 9.81 * (G + 0.01)) * 3.6


def fix_gradient(o, g, pj):
    G0 = float(o["extracted"]) / 100
    Gr = (_num(o["expected"], [2.5])[0]) / 100
    a, b = o["ch_from"], o["ch_to"]
    L0 = b - a
    rise = G0 * L0
    L1 = rise / Gr
    a1 = b - L1
    W = 2 * 12 + 6  # formation plus side slopes, m
    vol, prof = 0.0, []
    ch = a1 - 40
    while ch <= b + 20:
        if ch < a1:
            dz = 0.0
        else:
            dz = (g.frl(b) - Gr * (b - ch)) - g.frl(ch)
        vol += abs(dz) * W * 10
        prof.append([round(ch, 1), round(dz, 2)])
        ch += 10
    cost = vol * RATE["embankment"] / 1e7
    v0, v1 = truck_speed(G0), truck_speed(Gr)
    energy = (1 - (Gr + 0.01) / (G0 + 0.01)) * 100
    keep = L0 < 300 and G0 <= 0.033
    ov = [
        {"id": "dpr", "type": "band", "a": a, "b": b, "color": RED, "label": f"{G0 * 100:.1f}% for {L0:.0f} m"},
        {"id": "grade", "type": "grade", "pts": prof, "color": GREEN, "label": f"{Gr * 100:.1f}% over {L1:.0f} m"},
        {"id": "m0", "type": "marker", "ch": (a + b) / 2, "offset": 22, "text": f"{G0 * 100:.1f}% · loaded trucks crawl at {v0:.0f} km/h", "tone": "bad"},
        {"id": "m1", "type": "marker", "ch": (a1 + b) / 2, "offset": -22, "text": f"{Gr * 100:.1f}% · {v1:.0f} km/h", "tone": "good"},
    ]
    steps = [
        step("Where it is", f"A climb at {fmt_ch(a)} on the main carriageway.", shot((a + b) / 2, "high", 1.0), [], [metric("Finding", o["severity_final"]), metric("Rule", o["rule_id"])]),
        step("What the DPR draws", f"The road rises at {G0 * 100:.1f}% for {L0:.0f} m, above the {Gr * 100:.1f}% ruling gradient but inside the 3.3% limit. A loaded truck slows to about {v0:.0f} km/h at the top.",
             shot((a + b) / 2, "side", 0.55), ["dpr", "m0"], [metric("Gradient", f"{G0 * 100:.1f}%", "bad"), metric("Truck speed", f"{v0:.0f} km/h", "bad")]),
        step("The flatter option", f"Start the climb {L1 - L0:.0f} m earlier and hold {Gr * 100:.1f}%. The green surface shows the new road level: up to {max(abs(p[1]) for p in prof):.2f} m higher on the approach.",
             shot((a1 + b) / 2, "side", 0.55), ["dpr", "grade", "m1"], [metric("Gradient", f"{Gr * 100:.1f}%", "good"), metric("Extra earthwork", f"{vol:,.0f} m³", "bad")]),
        step("Is it worth it?", ("Flattening buys trucks only " if keep else "Flattening gains trucks ") + f"{v1 - v0:.0f} km/h and {energy:.0f}% less climbing energy for ₹{cost:.2f} Cr of earthwork. " +
             ("Because the steep length is short and within the limit, keeping it with a written justification is the better call." if keep else "Over this length the gain justifies the earthwork."),
             shot(a1 - 120, "driver", 1.0), ["grade"] if not keep else ["dpr", "m0"], [metric("Cost", f"₹{cost:.2f} Cr"), metric("Recommended", "Justify and keep" if keep else "Flatten", "info")]),
    ]
    return {
        "kind": "gradient", "located": True, "title": ("Justify the short steep climb" if keep else "Flatten the climb") + f" at {fmt_ch(a)}",
        "summary": f"{G0 * 100:.1f}% for {L0:.0f} m exceeds the {Gr * 100:.1f}% ruling gradient (allowed for short lengths in difficult terrain).",
        "numbers": [metric("DPR gradient", f"{G0 * 100:.1f}%", "bad"), metric("Ruling", f"{Gr * 100:.1f}%"), metric("Flattening cost", f"₹{cost:.2f} Cr"), metric("Truck speed gain", f"+{v1 - v0:.0f} km/h")],
        "options": [option("flatten", f"Flatten to {Gr * 100:.1f}%", "Compliant", round(cost, 2), [eff("Loaded truck speed at the top", f"{v0:.0f} km/h", f"{v1:.0f} km/h", "good"),
                            eff("Climbing energy", "100", f"{100 - energy:.0f}", "good"), eff("Earthwork", "0", f"{vol:,.0f} m³", "bad")], ["Meets the ruling gradient"], ["More fill on the approach, profile redrawn"], not keep),
                    option("justify", f"Keep {G0 * 100:.1f}% with justification", "Allowed within the limit", 0.0, [eff("Loaded truck speed at the top", f"{v0:.0f} km/h", f"{v0:.0f} km/h", "neutral")],
                           ["No change; permitted for short lengths (Table 2.8)"], ["Needs a recorded terrain / land justification"], keep)],
        "recommendation": {"key": "justify" if keep else "flatten", "why": f"The steep length is {'short and inside the limiting gradient' if keep else 'long enough that slow trucks become a capacity and safety issue'}; flattening costs ₹{cost:.2f} Cr."},
        "basis": ["New grade keeps the top level and starts the climb earlier.", f"Earthwork over a {W} m formation at ₹{RATE['embankment']}/m³ (indicative).", "Truck crawl speed from a 40 t, 200 kW power balance with 1% rolling resistance."],
        "story": {"ch": (a1 + b) / 2, "range": [a1 - 400, b + 400], "overlays": ov, "steps": steps},
    }


def fix_speed(o, g, pj, others):
    a, b = o["ch_from"], o["ch_to"]
    L = b - a
    curves = [x for x in others if x["rule_id"] in ("TEC-01", "TEC-04") and x["ch_from"] is not None and a <= x["ch_from"] <= b]
    sub = [x for x in curves if x["rule_id"] == "TEC-01"]
    land = 0.0
    for x in sub:
        try:
            f = fix_curve(x, g, pj)
            land += float(f["numbers"][3]["value"].split()[0]) if f["numbers"][3]["value"] != "0 ha" else 0
        except Exception:
            land += 0.5
    redesign = land * LAND_CR_HA + len(sub) * 0.2
    lo, hi = max(a, (a + b) / 2 - 1500), min(b, (a + b) / 2 + 1500)
    ov = [{"id": "band", "type": "band", "a": a, "b": b, "color": AMBER, "label": f"Designed for 80 km/h · {L / 1000:.1f} km"}]
    for i, x in enumerate(sub[:8]):
        ov.append({"id": f"c{i}", "type": "marker", "ch": x["ch_from"], "offset": 18, "text": f"R {int(float(x['extracted']))} m", "tone": "bad"})
    steps = [
        step("Where it is", f"{fmt_ch(a)} to {fmt_ch(b)}: {L / 1000:.1f} km designed for 80 km/h on a road whose ruling design speed is 100 km/h.", shot(lo + 300, "high", 1.4), ["band"], [metric("Length", f"{L / 1000:.1f} km"), metric("Design speed", "80 km/h", "bad")]),
        step("Why it matters", f"Schedule B does not declare this stretch as a deviation, so the contractor could be held to 100 km/h geometry, or drivers meet 80 km/h curves without warning. {len(sub)} curve(s) here are below the 100 km/h radius.",
             shot((lo + hi) / 2, "high", 1.2), ["band"] + [f"c{i}" for i in range(min(8, len(sub)))], [metric("Tight curves", str(len(sub)), "bad")]),
        step("Option 1: declare it", "List the stretch in Schedule B Cl. 2.3 / Schedule D as an 80 km/h deviation, with speed-limit signs, chevrons and rumble strips at each transition.",
             shot(lo + 200, "driver", 1.0), ["band"], [metric("Cost", "≈ ₹0.3 Cr"), metric("Land", "0 ha", "good")]),
        step("Option 2: redesign for 100 km/h", f"Flatten the {len(sub)} tight curve(s) to the desirable radius: about {land:.1f} ha of land, ₹{redesign:.1f} Cr, and a consistent 100 km/h road.",
             shot((lo + hi) / 2, "top", 1.3), ["band"] + [f"c{i}" for i in range(min(8, len(sub)))], [metric("Land", f"{land:.1f} ha", "bad"), metric("Cost", f"₹{redesign:.1f} Cr", "bad")]),
    ]
    key = "declare" if land > 3 else "redesign"
    return {
        "kind": "speed", "located": True, "title": f"Declare or redesign the 80 km/h stretch {fmt_ch(a)}–{fmt_ch(b)}",
        "summary": f"{L / 1000:.1f} km is designed for 80 km/h but Schedule B does not declare it as a deviation.",
        "numbers": [metric("Length", f"{L / 1000:.1f} km"), metric("Tight curves", str(len(sub)), "bad"), metric("Redesign land", f"{land:.1f} ha"), metric("Redesign cost", f"₹{redesign:.1f} Cr")],
        "options": [option("declare", "Declare as an 80 km/h deviation", "Contractually clean", 0.3, [eff("Design speed", "80 (undeclared)", "80 (declared, signed)", "neutral"), eff("Land", "0", "0 ha", "good")],
                           ["Cheap and quick; removes the contract ambiguity"], ["Speed drop remains; needs approval"], key == "declare"),
                    option("redesign", "Redesign for 100 km/h", "Consistent design speed", round(redesign, 1), [eff("Design speed", "80", "100 km/h", "good"), eff("Land", "0", f"{land:.1f} ha", "bad")],
                           ["One speed for the whole road: fewer surprise slow-downs"], [f"{land:.1f} ha extra land and redrawn plan & profile"], key == "redesign")],
        "recommendation": {"key": key, "why": "Redesign is affordable here." if key == "redesign" else f"Redesigning needs {land:.1f} ha; declaring the deviation with proper signing is the proportionate fix."},
        "basis": ["Tight curves are the TEC-01 findings inside the stretch; land per curve from the curve fix."],
        "story": {"ch": (lo + hi) / 2, "range": [lo - 200, hi + 200], "overlays": ov, "steps": steps},
    }


# ------------------------------------------------------------------------------------ cross-section fixes
LAYER_COL = {"BC": "#2e3033", "DBM": "#4a4c50", "WMM": "#958e80", "GSB": "#cdb88d", "CTB": "#bdb9ab"}


def fix_pavement(o, g, pj):
    have = float(o["extracted"])
    need = float(_num(o["expected"], [50])[0])
    name = o["title"].split()[0]   # the layer the finding is about: "DBM 80 mm in DPR < ..."
    if name not in ("BC", "DBM", "WMM", "GSB"):
        raise ValueError(f"no thickness model for {name}")
    L = {"BC": 40, "DBM": 50, "WMM": 250, "GSB": 200, **(pj["layers"] or {}), name: have}
    L1 = {**L, name: need}
    bit, gran = (lambda x: x["BC"] + x["DBM"]), (lambda x: x["WMM"] + x["GSB"])
    msa, cbr = pj["msa"], pj["cbr"]
    out = []
    for x in (L, L1):
        et, ev, _, _ = response(bit(x), gran(x), 3000, cbr)
        nf, nr = lives(et, ev, 3000, msa)
        out.append((nf, nr))
    width = 2 * 8.75
    area = pj["length_km"] * 1000 * width
    cost = area * (need - have) / 1000 * RATE[name] / 1e7
    ch = g.clamp((g.ch0 + g.ch1) / 2)
    stack0 = [{"name": k, "mm": v, "color": LAYER_COL.get(k, "#aaa")} for k, v in L.items()]
    stack1 = [{"name": k, "mm": v, "color": LAYER_COL.get(k, "#aaa")} for k, v in L1.items()]
    gain = out[1][0] / out[0][0]
    ov = [
        {"id": "s0", "type": "stack", "ch": ch, "offset": -22, "layers": stack0, "title": "DPR Table 6-6", "tone": "bad"},
        {"id": "s1", "type": "stack", "ch": ch, "offset": 22, "layers": stack1, "title": "Schedule B minimum", "tone": "good"},
        {"id": "mcw", "type": "band", "a": ch - 500, "b": ch + 500, "color": GREEN, "label": f"{name} {need:.0f} mm on the whole main carriageway"},
        {"id": "m", "type": "marker", "ch": ch, "offset": 0, "text": f"{name} {have:.0f} mm → {need:.0f} mm", "tone": "info"},
    ]
    steps = [
        step("What the finding is about", f"The DPR lays {have:.0f} mm of {name} on the main carriageway; Schedule B fixes {need:.0f} mm as the minimum. It applies to the whole {pj['length_km']:.0f} km, shown here at {fmt_ch(ch)}.",
             shot(ch, "high", 0.9), [], [metric("Finding", o["severity_final"], "bad"), metric("Length", f"{pj['length_km']:.0f} km")]),
        step("The layers, side by side", f"Left: the DPR crust. Right: the same crust with the contractual {name} thickness. Layer heights are exaggerated 25× so the difference can be seen.",
             shot(ch, "close", 0.35), ["s0", "s1", "m"], [metric(name, f"{have:.0f} → {need:.0f} mm"), metric("Total bituminous", f"{bit(L):.0f} → {bit(L1):.0f} mm")]),
        step("What it changes", f"With {need:.0f} mm, the predicted fatigue life rises {gain:.1f}× ({out[0][0]:.0f} → {out[1][0]:.0f} msa against {msa:.0f} msa needed), and the pavement meets the contract.",
             shot(ch, "close", 0.35), ["s0", "s1"], [metric("Fatigue life", f"×{gain:.1f}", "good"), metric("Design traffic", f"{msa:.0f} msa")]),
        step("What it costs", f"The extra {need - have:.0f} mm over about {area / 1e4:.0f} hectares of carriageway is about ₹{cost:.1f} Cr, {cost / (pj['civil_cr_km'] * pj['length_km']) * 100:.1f}% of the civil cost.",
             shot(ch, "oblique", 0.8), ["mcw", "m"], [metric("Extra cost", f"₹{cost:.1f} Cr", "bad"), metric("Share of civil cost", f"{cost / (pj['civil_cr_km'] * pj['length_km']) * 100:.1f}%")]),
    ]
    return {
        "kind": "pavement", "located": True, "title": f"Raise {name} to {need:.0f} mm on the main carriageway",
        "summary": f"The DPR crust has {have:.0f} mm {name}, thinner than the {need:.0f} mm Schedule B minimum; quantities and cost are understated.",
        "numbers": [metric(f"{name} in DPR", f"{have:.0f} mm", "bad"), metric("Required", f"≥ {need:.0f} mm"), metric("Fatigue life", f"×{gain:.1f}", "good"), metric("Extra cost", f"₹{cost:.1f} Cr")],
        "options": [option("raise", f"Raise {name} to {need:.0f} mm", "Contract-compliant", round(cost, 1),
                           [eff("Fatigue life", f"{out[0][0]:.0f} msa", f"{out[1][0]:.0f} msa", "good"), eff("Rutting life", f"{out[0][1]:.0f} msa", f"{out[1][1]:.0f} msa", "good"), eff("Cost", "—", f"+₹{cost:.1f} Cr", "bad")],
                           ["Meets Schedule B, longer pavement life", "BOQ and cost become consistent"], ["Small cost increase"], True),
                    option("amend", f"Amend Schedule B to {have:.0f} mm", "Needs justification", 0.0, [eff("Fatigue life", f"{out[0][0]:.0f} msa", f"{out[0][0]:.0f} msa", "bad")],
                           ["No cost change"], ["Weaker pavement; contract amendment needs approval and a design justification"])],
        "recommendation": {"key": "raise", "why": f"The contract already fixes {need:.0f} mm and the cost is small against a {gain:.1f}× fatigue life."},
        "basis": ["Other layers as in DPR Table 6-6.", f"Strains by Odemark–Boussinesq, lives by IRC:37-2018 at 90% reliability, design traffic {msa:.0f} msa, CBR {cbr:.0f}%.",
                  f"Cost: carriageway 2 × 8.75 m × {pj['length_km']:.0f} km at ₹{RATE[name]}/m³ {name} (indicative)."],
        "story": {"ch": ch, "range": [ch - 600, ch + 600], "overlays": ov, "steps": steps},
    }


def fix_median(o, g, pj):
    have = float(o["extracted"])
    need = float(_num(o["expected"], [5])[0])
    L = pj["length_km"]
    land = (need - have) * L * 1000 / 1e4
    widen = land * LAND_CR_HA + L * 0.9
    screen = L * 1000 * BARRIER_M / 1e7 * 0.4
    ch = g.clamp((g.ch0 + g.ch1) / 2 + 3000)
    ov = [
        {"id": "dpr", "type": "band", "a": ch - 300, "b": ch + 300, "color": RED, "offset": 0, "width": have, "label": f"Median {have} m"},
        {"id": "wide", "type": "band", "a": ch - 300, "b": ch + 300, "color": GREEN, "offset": 0, "width": need, "label": f"{need} m median"},
        {"id": "screen", "type": "wall", "a": ch - 300, "b": ch + 300, "offset": 0, "h0": 1.6, "h1": 1.6, "color": GREEN, "label": "Glare screen on the barrier"},
        {"id": "m", "type": "marker", "ch": ch, "offset": 0, "text": f"{have} m NJCB median vs {need} m minimum", "tone": "info"},
    ]
    steps = [
        step("What the finding is about", f"The DPR adopts a {have} m median (concrete barrier) instead of the {need} m raised median for open country. Schedule D records it as a deviation.", shot(ch, "high", 0.6), ["dpr", "m"],
             [metric("Median", f"{have} m", "bad"), metric("Minimum", f"{need} m")]),
        step("Option 1: widen", f"A {need} m median pushes both carriageways out by {(need - have) / 2:.1f} m: about {land:.0f} ha of land over {L:.0f} km and roughly ₹{widen:.0f} Cr.", shot(ch, "close", 0.3), ["wide"],
             [metric("Land", f"{land:.0f} ha", "bad"), metric("Cost", f"₹{widen:.0f} Cr", "bad")]),
        step("Option 2: keep, make it safe", f"Keep the {have} m barrier, confirm the deviation approval, and add a glare screen with a continuous crash barrier: about ₹{screen:.1f} Cr.", shot(ch, "driver", 1.0), ["dpr", "screen"],
             [metric("Cost", f"₹{screen:.1f} Cr"), metric("Land", "0 ha", "good")]),
    ]
    return {
        "kind": "median", "located": True, "title": "Keep the narrow median with a glare screen, after confirming approval",
        "summary": f"A {have} m median against {need} m minimum; recorded as a deviation that still needs confirmation.",
        "numbers": [metric("Median", f"{have} m", "bad"), metric("Minimum", f"{need} m"), metric("Widening", f"₹{widen:.0f} Cr"), metric("Glare screen", f"₹{screen:.1f} Cr", "good")],
        "options": [option("keep", "Confirm deviation + glare screen", "Recommended", round(screen, 1), [eff("Night glare", "high", "screened", "good"), eff("Land", "0", "0 ha", "good")], ["No land; addresses the main safety drawback"], ["Narrow median limits future widening"], True),
                    option("widen", f"Widen to {need} m", "Fully compliant", round(widen, 0), [eff("Land", "0", f"{land:.0f} ha", "bad"), eff("Head-on risk", "barrier", "barrier + space", "good")], ["Space for future lanes and recovery"], [f"{land:.0f} ha land, major redesign"])],
        "recommendation": {"key": "keep", "why": "The deviation is already recorded; a glare screen removes its main safety drawback at a fraction of the widening cost."},
        "basis": [f"Land at ₹{LAND_CR_HA} Cr/ha; glare screen and barrier at ₹{BARRIER_M}/m over 40% of the length (indicative)."],
        "story": {"ch": ch, "range": [ch - 500, ch + 500], "overlays": ov, "steps": steps},
    }


def fix_service_road(o, g, pj, separator=False):
    a, b = o["ch_from"], o["ch_to"]
    L = b - a
    cost = L * 5.5 * SR_M2 / 1e7
    off = -(12 + 6 + 2.75)
    ov = [
        {"id": "sr", "type": "band", "a": a, "b": b, "color": GREEN, "offset": off, "width": 5.5, "label": "5.5 m service road (TCS-11B)"},
        {"id": "sep", "type": "wall", "a": a, "b": b, "offset": -(12 + 2.5), "h0": 0.6, "h1": 0.6, "color": GREEN, "label": "Separator"},
        {"id": "gap", "type": "band", "a": a, "b": b, "color": RED, "offset": off, "width": 5.5, "label": "Missing in Schedule B §2.8.2"},
        {"id": "m", "type": "marker", "ch": (a + b) / 2, "offset": off - 6, "text": f"{L:.0f} m service road, left side", "tone": "info"},
    ]
    steps = [
        step("Where it is", f"{fmt_ch(a)} to {fmt_ch(b)}: the cross-section schedule gives this stretch a service road on one side.", shot((a + b) / 2, "high", 0.8), [], [metric("Length", f"{L:.0f} m"), metric("Finding", o["severity_final"])]),
        step("What is missing", "Schedule B lists no service road here" + (", although a separator for one is specified." if separator else ".") + " The contractor would not be bound to build it.",
             shot((a + b) / 2, "oblique", 0.5), ["gap", "m"] + (["sep"] if separator else []), [metric("In TCS", "yes"), metric("In Schedule B", "no", "bad")]),
        step("The suggested change", f"Add the {L:.0f} m service road to Schedule B §2.8.2 (left side, 5.5 m) so local traffic stays off the main carriageway.", shot((a + b) / 2, "oblique", 0.5), ["sr", "sep", "m"],
             [metric("Cost", f"₹{cost:.2f} Cr"), metric("Land", "within ROW")]),
        step("What it gains", "Tractors, two-wheelers and frontage access are separated from 100 km/h traffic, the main crash risk on village stretches.", shot(a - 100, "driver", 1.0), ["sr", "sep"], [metric("Safety", "better", "good")]),
    ]
    return {
        "kind": "service_road", "located": True, "title": f"Add the {L:.0f} m service road to Schedule B",
        "summary": "The typical cross-section shows a service road that Schedule B does not list.",
        "numbers": [metric("Length", f"{L:.0f} m"), metric("Width", "5.5 m"), metric("Cost", f"₹{cost:.2f} Cr"), metric("Side", "left")],
        "options": [option("add", "Add to Schedule B", "Consistent", round(cost, 2), [eff("Local traffic on the main road", "mixed", "separated", "good")], ["Matches the TCS; contractor bound to build"], ["Small cost"], True),
                    option("drop", "Revise the TCS to plain four-lane", "Consistent, cheaper", 0.0, [eff("Local traffic on the main road", "mixed", "mixed", "bad")], ["Saves the cost"], ["Village traffic shares the 100 km/h carriageway"])],
        "recommendation": {"key": "add", "why": "The TCS designer saw a need for local access here; the cost is small and the safety benefit is direct."},
        "basis": [f"Service road at ₹{SR_M2}/m² incl. crust and earthwork (indicative)."],
        "story": {"ch": (a + b) / 2, "range": [a - 400, b + 400], "overlays": ov, "steps": steps},
    }


def fix_approach(o, g, pj):
    ch = o["ch_from"]
    rise = 7.0
    La = rise / 0.03
    face = 2 * 2 * (La * rise / 2)
    cost = face * RS_WALL_M2 / 1e7
    ov = [
        {"id": "w1", "type": "wall", "a": ch - La, "b": ch - 15, "offset": -12.5, "h0": 0.3, "h1": rise, "color": GREEN, "label": "RS wall approach"},
        {"id": "w2", "type": "wall", "a": ch - La, "b": ch - 15, "offset": 12.5, "h0": 0.3, "h1": rise, "color": GREEN},
        {"id": "w3", "type": "wall", "a": ch + 15, "b": ch + La, "offset": -12.5, "h0": rise, "h1": 0.3, "color": GREEN},
        {"id": "w4", "type": "wall", "a": ch + 15, "b": ch + La, "offset": 12.5, "h0": rise, "h1": 0.3, "color": GREEN},
        {"id": "gap", "type": "band", "a": ch - La, "b": ch + La, "color": RED, "label": "No approach section in the TCS"},
        {"id": "m", "type": "marker", "ch": ch, "offset": 20, "text": "VUP: road must rise ≈ 7 m over it", "tone": "bad"},
    ]
    steps = [
        step("Where it is", f"A vehicular underpass at {fmt_ch(ch)}.", shot(ch, "high", 0.8), ["m"], [metric("Finding", o["severity_final"])]),
        step("What is wrong", "The cross-section schedule shows ordinary at-grade road over the VUP. To pass over it the main carriageway has to climb about 7 m, which needs reinforced-soil approach sections.", shot(ch, "side", 0.6), ["gap", "m"],
             [metric("Approach section", "missing", "bad")]),
        step("The suggested change", f"Add TCS-8x/9x approach sections of about {La:.0f} m on each side, with RS walls up to {rise:.0f} m high.", shot(ch, "oblique", 0.55), ["w1", "w2", "w3", "w4"],
             [metric("Approach", f"{La:.0f} m each side"), metric("Wall face", f"{face:,.0f} m²")]),
        step("Why it matters", f"Without it the VUP cannot be built as drawn: a sure variation claim. Adding it now puts about ₹{cost:.1f} Cr into the estimate where it belongs.", shot(ch - La - 80, "driver", 1.0), ["w1", "w2", "w3", "w4"],
             [metric("Cost now", f"₹{cost:.1f} Cr"), metric("Claim risk", "removed", "good")]),
    ]
    return {
        "kind": "approach", "located": True, "title": f"Add approach sections to the VUP at {fmt_ch(ch)}",
        "summary": "The underpass sits on an at-grade cross-section; it needs RS-wall approaches.",
        "numbers": [metric("Rise", f"≈ {rise:.0f} m"), metric("Approach", f"{La:.0f} m × 2"), metric("Wall face", f"{face:,.0f} m²"), metric("Cost", f"₹{cost:.1f} Cr")],
        "options": [option("add", "Add approach sections", "Buildable", round(cost, 1), [eff("Variation risk", "high", "none", "good")], ["Estimate complete"], ["Cost moves into the estimate"], True),
                    option("shift", "Shift the VUP onto an existing approach section", "If one is near", 0.0, [eff("Local access", "as planned", "moved", "neutral")], ["No new walls"], ["Crossing moves away from where people need it"])],
        "recommendation": {"key": "add", "why": "The structure is needed where it is; the approaches are part of it."},
        "basis": ["5.5 m vertical clearance + 1.5 m deck ≈ 7 m rise at a 3% approach grade.", f"RS wall at ₹{RS_WALL_M2}/m² of face (indicative)."],
        "story": {"ch": ch, "range": [ch - La - 300, ch + La + 300], "overlays": ov, "steps": steps},
    }


EXTENT_TITLE = {
    "CON-06": "Verify the existing bridge record at {ch}", "CON-05": "Correct the junction chainage at {ch}", "CON-03": "Adopt one project end chainage",
    "SCH-04": "Fix the connecting-road length at {ch}", "SCH-09": "Align the rigid-pavement extent with its cross-section", "SCH-10": "Align the reconstruction scope with the bypass",
    "SCH-02": "Merge or split the cross-section rows at {ch}",
}


def fix_extent(o, g, pj):
    ex, exp = o.get("extracted"), o.get("expected")
    a, b = o["ch_from"], o["ch_to"] or o["ch_from"]
    have = ex if isinstance(ex, list) and len(ex) == 2 else [a, b]
    want = exp if isinstance(exp, list) and len(exp) == 2 else None
    mid = (a + b) / 2
    ov = [{"id": "have", "type": "band", "a": have[0], "b": max(have[1], have[0] + 20), "color": RED, "offset": -4, "width": 8, "label": "As stated"}]
    if want:
        ov.append({"id": "want", "type": "band", "a": want[0], "b": max(want[1], want[0] + 20), "color": GREEN, "offset": 4, "width": 8, "label": "Consistent extent"})
        diffs = [(have[0], want[0]), (have[1], want[1])]
        for i, (h, w) in enumerate(diffs):
            if abs(h - w) > 1:
                ov.append({"id": f"d{i}", "type": "marker", "ch": (h + w) / 2, "offset": 16, "text": f"{fmt_ch(h)} vs {fmt_ch(w)} ({w - h:+.0f} m)", "tone": "bad"})
    else:
        ov.append({"id": "m", "type": "marker", "ch": mid, "offset": 16, "text": o["title"][:60], "tone": "bad"})
    show = [x["id"] for x in ov]
    steps = [
        step("Where it is", f"{fmt_ch(a)}{' to ' + fmt_ch(b) if b - a > 5 else ''}.", shot(mid, "high", min(1.6, max(0.6, (b - a) / 900))), [], [metric("Finding", o["severity_final"]), metric("Rule", o["rule_id"])]),
        step("What disagrees", o["observation"], shot(mid, "top", min(1.6, max(0.5, (b - a) / 900))), [s for s in show if s != "want"], [metric("As stated", f"{fmt_ch(have[0])}–{fmt_ch(have[1])}" if have[1] - have[0] > 5 else fmt_ch(have[0]), "bad")]),
        step("The correction", o["action"], shot(mid, "top", min(1.6, max(0.5, (b - a) / 900))), show, [metric("Cost", "none", "good"), metric("Risk removed", "scope dispute", "good")]),
    ]
    return {
        "kind": "extent", "located": True, "title": EXTENT_TITLE.get(o["rule_id"], "Make the chainages agree").format(ch=fmt_ch(a)), "summary": o["observation"],
        "numbers": [metric("As stated", f"{fmt_ch(have[0])}–{fmt_ch(have[1])}" if have[1] - have[0] > 5 else fmt_ch(have[0]), "bad"), metric("Consistent", f"{fmt_ch(want[0])}–{fmt_ch(want[1])}" if want else "verify", "good"), metric("Cost", "₹0", "good"), metric("Type", "Document correction")],
        "options": [option("correct", "Correct the schedule", "Consistent", 0.0, [eff("Contract ambiguity", "present", "removed", "good")], ["One extent across documents"], ["Re-issue the schedule"], True)],
        "recommendation": {"key": "correct", "why": "A documentary correction with no cost that prevents a scope dispute during construction."},
        "basis": ["Extents read from the schedules cited in the evidence."],
        "story": {"ch": mid, "range": [min(have[0], (want or have)[0]) - 400, max(have[1], (want or have)[1]) + 400], "overlays": ov, "steps": steps},
    }


def fix_document(o):
    return {
        "kind": "document", "located": False, "title": "Correct the documents", "summary": o["observation"],
        "numbers": [metric("In DPR", str(o.get("extracted")), "bad"), metric("Expected", str(o.get("expected")), "good"), metric("Cost", "₹0", "good"), metric("Type", "Document correction")],
        "options": [option("correct", "Correct and re-issue", "Consistent", 0.0, [eff("Traceability", "broken", "restored", "good")], [o["action"]], ["Re-issue the affected document"], True)],
        "recommendation": {"key": "correct", "why": o["action"]},
        "basis": ["Values read from the cited documents; see the evidence in the observation."],
        "story": None,
    }


def fmt_ch(m: float) -> str:
    m = float(m)
    return f"{int(m // 1000)}+{int(round(m % 1000)):03d}"


# ------------------------------------------------------------------------------------ entry point
def propose(review: dict, obs_id: str, cid: str = "nh753b") -> dict:
    obs = review["observations"]
    o = next((x for x in obs if x["id"] == obs_id), None)
    if not o:
        raise KeyError(obs_id)
    o = {**o, "severity_final": o.get("severity_final") or o["severity"]}
    if cid.startswith("up-"):  # an uploaded package has no corridor geometry to design on
        f = fix_document(o)
        head = {k: o.get(k) for k in ("id", "rule_id", "rule_title", "severity_final", "title", "observation", "ch_from", "ch_to", "action", "status")}
        head["clause"] = f"{o['requirement'].get('code', '')} {o['requirement'].get('clause', '')}".strip()
        return {"obs": head, "cid": cid, "rates_note": "", **f}
    g = Geo(cid)
    pj = project(review, g)
    r, has_ch = o["rule_id"], o.get("ch_from") is not None
    try:
        if r == "TEC-01" and has_ch:
            f = fix_curve(o, g, pj)
        elif r == "TEC-04" and has_ch:
            f = fix_transition(o, g, pj)
        elif r == "TEC-05" and has_ch:
            f = fix_gradient(o, g, pj)
        elif r == "CON-07" and has_ch:
            f = fix_speed(o, g, pj, obs)
        elif r == "TEC-10":
            f = fix_pavement(o, g, pj)
        elif r == "TEC-08":
            f = fix_median(o, g, pj)
        elif r in ("SCH-06", "SCH-07") and has_ch:
            f = fix_service_road(o, g, pj, separator=r == "SCH-07")
        elif r == "SCH-08" and has_ch:
            f = fix_approach(o, g, pj)
        elif r.startswith("DRG"):     # two documents disagree; there is nothing to redesign on the ground
            f = fix_document(o)
        elif has_ch:
            f = fix_extent(o, g, pj)
        else:
            f = fix_document(o)
    except Exception as e:  # never leave the officer without an answer
        f = fix_document(o)
        f["basis"].append(f"Geometric fix could not be computed ({type(e).__name__}).")
    head = {k: o.get(k) for k in ("id", "rule_id", "rule_title", "severity_final", "title", "observation", "ch_from", "ch_to", "action", "status")}
    head["clause"] = f"{o['requirement'].get('code', '')} {o['requirement'].get('clause', '')}".strip()
    return {"obs": head, "cid": cid, "rates_note": "Screening estimates with indicative rates; costs use the DPR's own civil cost per km where available.", **f}


def coverage(review: dict) -> dict:
    """which observations get a twin story"""
    out = {}
    for o in review["observations"]:
        r, has = o["rule_id"], o.get("ch_from") is not None
        out[o["id"]] = bool((has and not r.startswith("DRG")) or r in ("TEC-10", "TEC-08"))
    return out
