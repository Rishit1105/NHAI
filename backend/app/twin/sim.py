"""Construction progress simulator — stands in for the AI-MC / CMS daily data feed that Schedule B
(Annexure-I, Cl. 1) obliges the Concessionaire to stream to the Authority's server.

The simulator advances a clock; each work package's layer progress follows an execution model with
multiple work fronts, layer lags, productivity rates and stochastic slippage. Active items get crews
(workers + machinery) positioned at the work face, which the 3-D twin renders live.
"""
from __future__ import annotations

import datetime as dt
import math
import random
import threading
import time
from collections import deque

from .model import LAYERS, STRUCT_STAGES, build_model, list_corridors

LAYER_KEYS = [l["key"] for l in LAYERS]
# days of work per 500 m stretch for each layer, and lag (days) after the previous layer starts
DUR = {"clearing": 6, "embankment": 28, "subgrade": 14, "gsb": 9, "wmm": 10, "dbm": 6, "bc": 4, "drain": 18, "furniture": 8}
LAG = {"clearing": 0, "embankment": 4, "subgrade": 22, "gsb": 12, "wmm": 8, "dbm": 9, "bc": 6, "drain": 10, "furniture": 5}
STAGE_DUR = {"Foundation": 45, "Substructure": 40, "Superstructure": 35, "Finishing": 15}

CREW = {
    "clearing": {"label": "Clearing crew", "workers": 5, "machines": ["dozer", "excavator"]},
    "embankment": {"label": "Earthwork crew", "workers": 7, "machines": ["excavator", "dumper", "dumper", "grader", "roller"]},
    "subgrade": {"label": "Subgrade crew", "workers": 6, "machines": ["grader", "roller", "water_tanker"]},
    "gsb": {"label": "GSB crew", "workers": 6, "machines": ["grader", "roller", "dumper"]},
    "wmm": {"label": "WMM crew (AI-MC paver)", "workers": 7, "machines": ["paver", "roller", "dumper"]},
    "dbm": {"label": "DBM paving crew", "workers": 8, "machines": ["paver", "roller", "roller", "dumper"]},
    "bc": {"label": "BC paving crew", "workers": 8, "machines": ["paver", "roller", "roller", "dumper"]},
    "drain": {"label": "Drain crew", "workers": 6, "machines": ["excavator", "mixer"]},
    "furniture": {"label": "Furniture crew", "workers": 5, "machines": ["truck"]},
    "struct": {"label": "Structures crew", "workers": 12, "machines": ["crane", "mixer", "truck"]},
}

# road courses must be built bottom-up: a course can never get ahead of the one below it
STACK = ["clearing", "embankment", "subgrade", "gsb", "wmm", "dbm", "bc"]
AFTER = {"furniture": "bc", "drain": "embankment"}

# site problems the AI-MC / CMS feed and the IE's reports surface; each stoppage really halts the layer
HOLD_REASONS = {
    "embankment": [("Land", "Land acquisition pending on {n} survey plots (CALA award not yet paid)"),
                   ("Utility", "HT line shifting by DISCOM pending; earthwork halted under the conductor"),
                   ("Material", "Borrow-area permission lapsed; fill material supply stopped"),
                   ("Weather", "Monsoon wash-out of embankment slopes; reshaping and re-compaction needed")],
    "subgrade": [("Quality", "Subgrade CBR on site {v}% against design 8%; lime stabilisation trial ordered"),
                 ("Material", "Selected soil borrow pit exhausted; new source awaiting IE approval")],
    "gsb": [("Material", "Crusher shutdown under district mining ban; GSB aggregate short by about {q} m³")],
    "wmm": [("Quality", "WMM gradation off-limits in 3 of 5 sieve tests (MoRTH Table 400-11); layer rejected for relaying"),
            ("Resource", "AI-MC paver breakdown; replacement paver mobilising")],
    "dbm": [("Material", "Bitumen VG-40 supply delayed by refinery allocation; paving halted"),
            ("Quality", "DBM core density {v}% against 92% Gmm; {m} m stretch to be milled and relaid")],
    "bc": [("Material", "Bitumen supply delayed; BC paving suspended"),
           ("Weather", "Surface temperature below 10 °C/rain; BC laying not permitted (MoRTH 501.5)")],
}
STRUCT_HOLDS = [("Quality", "Pile integrity test anomaly on {n} piles; re-test and possible additional piles"),
                ("Approval", "General Arrangement Drawing revision awaiting PD / IE approval"),
                ("Utility", "Water main crossing the foundation; PHED shifting pending"),
                ("Resource", "Shuttering and staging shortfall; subcontractor demobilised")]
NCR_TESTS = {
    "embankment": "Field dry density {v}% of MDD against ≥95% (MoRTH 305.3.8)",
    "subgrade": "Field dry density {v}% of MDD against ≥97% (MoRTH 305.3.8)",
    "gsb": "GSB permeability below drainage requirement in 2 tests (MoRTH 401)",
    "wmm": "WMM moisture {v}% above OMC±1% band at laying (MoRTH 406)",
    "dbm": "DBM binder content 4.1% against 4.5% design (job mix formula)",
    "bc": "BC surface regularity: {n} undulations >4 mm per 300 m (MoRTH 902)",
}

# Simulated programme status per corridor: elapsed fraction of programme at "now"
PROFILE = {"nh753b": 0.34, "nh275": 0.62, "ne4": 0.48, "ne1": 0.55, "ne3": 0.71, "ne2": 0.44, "nh48": 0.39, "nh44": 0.58, "nh66": 0.52, "nh16": 0.36}


class CorridorSim:
    def __init__(self, cid: str):
        self.cid = cid
        self.m = build_model(cid)
        self.rnd = random.Random(f"sim-{cid}")
        st = self.m["stretches"]
        n = len(st)
        nfronts = max(2, min(7, n // 18 + 2))
        self.fronts = sorted(self.rnd.sample(range(n), nfronts)) if n > nfronts else list(range(n))
        mob = 25  # mobilisation days
        self.start = {}
        self.slip = {}
        for i, s in enumerate(st):
            d = min(abs(i - f) for f in self.fronts)
            base = mob + d * 7.5 + self.rnd.uniform(0, 6)
            t = base
            for k in LAYER_KEYS:
                t += LAG[k] * self.rnd.uniform(0.85, 1.25)
                self.start[(i, k)] = t
                self.slip[(i, k)] = self.rnd.uniform(0.9, 1.35) * (1.25 if s["kind"] in ("cutting", "rs_approach") else 1.0)
        self.sstart = {}
        for j, s in enumerate(self.m["structures"]):
            i = min(range(n), key=lambda k: abs((st[k]["from"] + st[k]["to"]) / 2 - s["ch"])) if n else 0
            t = self.start.get((i, "clearing"), 30) + self.rnd.uniform(5, 40)
            scale = 0.4 if "culvert" in s["kind"] else (1.6 if s["kind"] in ("flyover", "major_bridge") else 1.0)
            for stg in STRUCT_STAGES:
                self.sstart[(j, stg)] = (t, STAGE_DUR[stg] * scale * self.rnd.uniform(0.9, 1.3))
                t += STAGE_DUR[stg] * scale * 0.8
        # stoppages (really halt the layer) and quality NCRs, seeded per corridor
        self.holds: dict = {}
        self.ncrs: dict = {}
        hp = 0.22 if cid in ("nh753b", "nh48", "ne3") else 0.16
        for i, s in enumerate(st):
            if self.rnd.random() < hp:
                k = self.rnd.choice(list(HOLD_REASONS))
                cat, txt = self.rnd.choice(HOLD_REASONS[k])
                h0 = self.start[(i, k)] + DUR[k] * self.slip[(i, k)] * self.rnd.uniform(0.15, 0.7)
                self.holds[(i, k)] = (h0, self.rnd.uniform(14, 70), cat, txt.format(n=self.rnd.randint(2, 9), v=round(self.rnd.uniform(3.2, 5.5), 1), q=self.rnd.randint(8, 40) * 100, m=self.rnd.randint(4, 18) * 10))
            if self.rnd.random() < 0.14:
                k = self.rnd.choice(list(NCR_TESTS))
                t = self.start[(i, k)] + DUR[k] * self.rnd.uniform(0.2, 0.8)
                self.ncrs[(i, k)] = (t, self.rnd.uniform(6, 18), NCR_TESTS[k].format(v=round(self.rnd.uniform(91.5, 94.6), 1), n=self.rnd.randint(2, 6)))
        self.sholds: dict = {}
        for j, s in enumerate(self.m["structures"]):
            if "culvert" not in s["kind"] and self.rnd.random() < 0.3:
                stg = self.rnd.choice(STRUCT_STAGES[:2])
                t0, dur = self.sstart[(j, stg)]
                cat, txt = self.rnd.choice(STRUCT_HOLDS)
                self.sholds[(j, stg)] = (t0 + dur * self.rnd.uniform(0.2, 0.6), self.rnd.uniform(20, 75), cat, txt.format(n=self.rnd.randint(2, 6)))
        self.programme = max(v for v in self.start.values()) + 30
        self.day0 = PROFILE.get(cid, 0.4) * self.programme
        self.day = self.day0
        # calendar: the appointed date is set so that the simulator's starting day is today
        self.appointed = dt.date.today() - dt.timedelta(days=int(self.day0))
        self.events = deque(maxlen=60)
        self._prev_state = {}
        self.weather = "Clear"

    # ------------------------------------------------------------------
    @staticmethod
    def _held(t0, day, hold):
        """days of [t0, day] lost to a stoppage"""
        if not hold:
            return 0.0
        h0, hd = hold[0], hold[1]
        return max(0.0, min(day, h0 + hd) - max(t0, h0))

    def lp_raw(self, i, k, day):
        t0 = self.start[(i, k)]
        dur = DUR[k] * self.slip[(i, k)]
        return max(0.0, min(1.0, (day - t0 - self._held(t0, day, self.holds.get((i, k)))) / dur))

    def lp(self, i, k, day=None):
        day = self.day if day is None else day
        v = self.lp_raw(i, k, day)
        if k in STACK and k != "clearing":
            v = min(v, self.lp(i, STACK[STACK.index(k) - 1], day))
        elif k in AFTER:
            v = min(v, self.lp(i, AFTER[k], day))
        return v

    def finish(self, i, k):
        """expected finish day of a layer, allowing for stoppages and the layer below"""
        t0 = self.start[(i, k)]
        h = self.holds.get((i, k))
        f = t0 + DUR[k] * self.slip[(i, k)] + (h[1] if h and h[0] < t0 + DUR[k] * self.slip[(i, k)] + h[1] else 0)
        below = STACK[STACK.index(k) - 1] if k in STACK and k != "clearing" else AFTER.get(k)
        return max(f, self.finish(i, below) + 1) if below else f

    def planned_finish(self, i, k):
        return self.start[(i, k)] * 0.92 + DUR[k]

    def lp_planned(self, i, k, day):
        t0 = self.start[(i, k)]
        return max(0.0, min(1.0, (day - t0 * 0.92) / DUR[k]))

    def sp(self, j, stg, day=None):
        day = self.day if day is None else day
        t0, dur = self.sstart[(j, stg)]
        v = max(0.0, min(1.0, (day - t0 - self._held(t0, day, self.sholds.get((j, stg)))) / dur))
        k = STRUCT_STAGES.index(stg)
        return min(v, self.sp(j, STRUCT_STAGES[k - 1], day)) if k else v

    def sfinish(self, j):
        t = 0.0
        for stg in STRUCT_STAGES:
            t0, dur = self.sstart[(j, stg)]
            h = self.sholds.get((j, stg))
            t = max(t + 1, t0 + dur + (h[1] if h else 0))
        return t

    def date(self, day: float) -> str:
        return (self.appointed + dt.timedelta(days=int(day))).isoformat()

    def issues(self) -> list[dict]:
        """open stoppages, open NCRs and slippage, plus stoppages resolved in the last 20 days"""
        d = self.day
        st = self.m["stretches"]
        out = []
        for (i, k), (h0, hd, cat, txt) in self.holds.items():
            if h0 <= d < h0 + hd + 20:
                open_ = d < h0 + hd
                out.append({"ref": st[i]["id"], "kind": "road", "ch": (st[i]["from"] + st[i]["to"]) / 2, "layer": k, "type": "stoppage", "category": cat,
                            "severity": "high" if open_ else "info", "status": "open" if open_ else "resolved", "title": txt,
                            "since_day": round(h0, 1), "since": self.date(h0), "impact_days": round(hd), "clears": self.date(h0 + hd)})
        for (i, k), (t, td, txt) in self.ncrs.items():
            if t <= d < t + td:
                out.append({"ref": st[i]["id"], "kind": "road", "ch": (st[i]["from"] + st[i]["to"]) / 2, "layer": k, "type": "ncr", "category": "Quality",
                            "severity": "medium", "status": "open", "title": "NCR: " + txt, "since_day": round(t, 1), "since": self.date(t), "impact_days": round(td)})
        for (j, stg), (h0, hd, cat, txt) in self.sholds.items():
            if h0 <= d < h0 + hd + 20:
                s = self.m["structures"][j]
                open_ = d < h0 + hd
                out.append({"ref": s["id"], "kind": "structure", "ch": s["ch"], "layer": stg, "type": "stoppage", "category": cat,
                            "severity": "high" if open_ else "info", "status": "open" if open_ else "resolved", "title": txt,
                            "since_day": round(h0, 1), "since": self.date(h0), "impact_days": round(hd), "clears": self.date(h0 + hd)})
        out.sort(key=lambda x: (x["status"] != "open", {"high": 0, "medium": 1, "info": 2}[x["severity"]], x["ch"]))
        return out

    def step(self, days: float):
        rain = self.weather == "Rain"
        self.day = min(self.programme, self.day + days * (0.35 if rain else 1.0))
        # the demo feed replays rather than running out: near completion it rewinds to the live-construction window
        if self.day >= self.programme * 0.93:
            self.rewind()
        if self.rnd.random() < 0.004:
            self.weather = "Rain" if self.weather == "Clear" else "Clear"
            self.events.appendleft({"t": time.time(), "day": round(self.day, 1), "type": "weather",
                                    "text": "Rain — earthwork & paving suspended at open fronts" if self.weather == "Rain" else "Weather cleared — fronts resumed"})

    def rewind(self):
        self.day = self.day0
        self._prev_state = {}
        self.events.appendleft({"t": time.time(), "day": round(self.day, 1), "type": "weather", "text": f"Feed replay restarted at day {round(self.day)} (simulated programme)"})

    # ------------------------------------------------------------------
    def state(self, detail=True, near: float | None = None) -> dict:
        st = self.m["stretches"]
        layers = {}
        stretches = []
        active = []
        for i, s in enumerate(st):
            p = {k: round(self.lp(i, k), 3) for k in LAYER_KEYS}
            if detail:
                fin = max(self.finish(i, k) for k in LAYER_KEYS)
                pfin = max(self.planned_finish(i, k) for k in LAYER_KEYS)
                done = all(v >= 1 for v in p.values())
                stretches.append({"id": s["id"], "from": s["from"], "to": s["to"], "p": p,
                                  "eta_days": 0 if done else round(max(1.0, fin - self.day), 1), "eta": self.date(fin), "planned": self.date(pfin),
                                  "delay_days": round(fin - pfin), "start": self.date(self.start[(i, "clearing")])})
            else:
                stretches.append({"id": s["id"], "from": s["from"], "to": s["to"], "p": p})
            for k in LAYER_KEYS:
                q = s["qty"][k]
                L = layers.setdefault(k, {"done": 0.0, "total": 0.0})
                L["done"] += q * p[k]
                L["total"] += q
                if 0.0 < p[k] < 1.0:
                    active.append({"type": "layer", "key": k, "stretch": i, "p": p[k], "ch": s["from"] + (s["to"] - s["from"]) * p[k], "from": s["from"], "to": s["to"]})
                prevk = (i, k)
                was = self._prev_state.get(prevk, 0)
                if was < 1.0 <= p[k]:
                    self.events.appendleft({"t": time.time(), "day": round(self.day, 1), "type": "complete", "ch": s["to"],
                                            "text": f"{next(l['label'] for l in LAYERS if l['key'] == k)} completed {fmt(s['from'])}–{fmt(s['to'])}"})
                elif was <= 0.0 < p[k]:
                    self.events.appendleft({"t": time.time(), "day": round(self.day, 1), "type": "start", "ch": s["from"],
                                            "text": f"{CREW[k]['label']} mobilised at {fmt(s['from'])}"})
                self._prev_state[prevk] = p[k]
        structs = []
        for j, s in enumerate(self.m["structures"]):
            ps = {stg: round(self.sp(j, stg), 3) for stg in STRUCT_STAGES}
            overall = sum(ps.values()) / len(ps)
            item = {"id": s["id"], "p": ps, "overall": round(overall, 3)}
            if detail:
                fin = self.sfinish(j)
                pfin = self.sstart[(j, STRUCT_STAGES[-1])][0] + self.sstart[(j, STRUCT_STAGES[-1])][1]
                item.update({"eta_days": 0 if overall >= 1 else round(max(1.0, fin - self.day), 1), "eta": self.date(fin), "planned": self.date(pfin),
                             "delay_days": round(fin - pfin), "start": self.date(self.sstart[(j, STRUCT_STAGES[0])][0])})
            structs.append(item)
            if 0 < overall < 1 and s["kind"] not in ("pipe_culvert",):
                stg = next((g for g in STRUCT_STAGES if ps[g] < 1), "Finishing")
                active.append({"type": "struct", "key": "struct", "sid": s["id"], "kind": s["kind"], "stage": stg, "p": ps[stg], "ch": s["ch"]})
            k2 = ("S", j)
            if self._prev_state.get(k2, 0) < 1 <= overall:
                self.events.appendleft({"t": time.time(), "day": round(self.day, 1), "type": "complete", "ch": s["ch"],
                                        "text": f"{s['label']} at {fmt(s['ch'])} completed"})
            self._prev_state[k2] = overall
        # physical progress weighted by quantity-normalised cost weights
        W = {"clearing": 1, "embankment": 14, "subgrade": 8, "gsb": 7, "wmm": 11, "dbm": 10, "bc": 9, "drain": 6, "furniture": 5}
        road = sum(W[k] * layers[k]["done"] / layers[k]["total"] for k in LAYER_KEYS if layers[k]["total"]) / sum(W.values())
        sp_ = sum(x["overall"] for x in structs) / len(structs) if structs else 0
        physical = 0.7 * road + 0.3 * sp_
        planned = self._planned(self.day)
        # pick crews (most advanced fronts first), cap for rendering
        fronts = [{"type": a["type"], "key": a["key"], "ch": round(a["ch"], 1), "p": round(a["p"], 3)} for a in active]
        if near is not None:
            active.sort(key=lambda a: abs(a["ch"] - near))
        else:
            active.sort(key=lambda a: (a["type"] != "struct", -a["p"]))
        crews = []
        for a in active[:40]:
            c = CREW[a["key"]]
            crews.append({**a, "crew": c["label"], "workers": c["workers"], "machines": c["machines"]})
        workers = sum(c["workers"] for c in crews)
        iss = self.issues()
        out = {"id": self.cid, "day": round(self.day, 2), "programme_days": round(self.programme), "weather": self.weather,
               "date": self.date(self.day), "appointed": self.appointed.isoformat(), "completion": self.date(self.programme),
               "issues_open": sum(1 for x in iss if x["status"] == "open"),
               "physical": round(physical, 4), "planned": round(planned, 4), "road": round(road, 4), "structures": round(sp_, 4),
               "layers": {k: {"done": round(v["done"]), "total": round(v["total"]), "p": round(v["done"] / v["total"], 4) if v["total"] else 0} for k, v in layers.items()},
               "active_fronts": len(active), "crews": crews, "workers_on_site": workers + int(len(active) * 3),
               "machines_on_site": sum(len(c["machines"]) for c in crews), "events": list(self.events)[:25]}
        if detail:
            out["issues"] = iss
            out["fronts"] = fronts
            out["stretches"] = stretches
            out["structures_state"] = structs
        return out

    def _planned(self, day):
        st = self.m["stretches"]
        if not st:
            return 0
        tot = 0
        for i in range(len(st)):
            tot += sum(self.lp_planned(i, k, day) for k in LAYER_KEYS) / len(LAYER_KEYS)
        return min(1.0, tot / len(st))

    def scurve(self, n=40):
        out = []
        for k in range(n + 1):
            d = self.programme * k / n
            st = self.m["stretches"]
            act = sum(sum(self.lp(i, kk, d) for kk in LAYER_KEYS) / len(LAYER_KEYS) for i in range(len(st))) / max(1, len(st))
            out.append({"day": round(d), "planned": round(self._planned(d), 4), "actual": round(act, 4) if d <= self.day else None})
        return out


def fmt(m):
    km = int(m // 1000)
    return f"{km}+{m - km * 1000:03.0f}"


class Hub:
    """Owns all corridor simulators and advances them on a background thread."""

    def __init__(self, speed_days_per_sec=0.08):
        self.sims: dict[str, CorridorSim] = {}
        self.speed = speed_days_per_sec
        self.lock = threading.Lock()
        self._t = None

    def get(self, cid) -> CorridorSim:
        with self.lock:
            if cid not in self.sims:
                self.sims[cid] = CorridorSim(cid)
            return self.sims[cid]

    def reset(self):
        with self.lock:
            for s in self.sims.values():
                s.rewind()

    def start(self):
        if self._t:
            return

        def loop():
            last = time.time()
            while True:
                time.sleep(0.5)
                now = time.time()
                dt = now - last
                last = now
                with self.lock:
                    for s in self.sims.values():
                        s.step(dt * self.speed)

        self._t = threading.Thread(target=loop, daemon=True)
        self._t.start()

    def portfolio(self):
        out = []
        for c in list_corridors():
            s = self.get(c["id"])
            st = s.state(detail=False)
            out.append({**c, "physical": st["physical"], "planned": st["planned"], "workers": st["workers_on_site"], "issues_open": st["issues_open"],
                        "machines": st["machines_on_site"], "fronts": st["active_fronts"], "day": st["day"], "weather": st["weather"],
                        "structures": len(s.m["structures"])})
        return out


HUB = Hub()
