"""Conclusive report across all corridors: construction status from the twin feed, the DPR appraisal of NH-753B
with suggested fixes, and the full observation register. One data builder feeds the HTML report (inline SVG charts,
print-ready), the Excel workbook (native charts) and the Reports page (JSON)."""
from __future__ import annotations

import datetime as dt
import html
import io
import math
import time
from collections import Counter

from .ingest.chainage import fmt_ch
from .rules.engine import RULES
from .twin.model import list_corridors
from .twin.sim import HUB, LAYER_KEYS

# ------------------------------------------------------------------------------------ vocabulary and colours
LAYER_LABEL = {"clearing": "Clearing", "embankment": "Embankment", "subgrade": "Subgrade", "gsb": "GSB", "wmm": "WMM", "dbm": "DBM", "bc": "BC",
               "drain": "Drains", "furniture": "Furniture"}
# categorical slots in a fixed order, so a category keeps its colour in every chart (validated: dataviz palette, light mode)
CAT_ORDER = ["Land", "Utility", "Approval", "Material", "Quality", "Resource", "Weather"]
CAT_HEX = dict(zip(CAT_ORDER, ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"]))
OTHER_HEX = "#9aa3ad"
SEVERITIES = ["Critical", "Major", "Minor", "Advisory"]
SEV_HEX = {"Critical": "#b3261e", "Major": "#e8710a", "Minor": "#b88a00", "Advisory": "#3d74b8"}
SEV_TINT = {"Critical": "#fbe9e7", "Major": "#fdf0e3", "Minor": "#fbf4dc", "Advisory": "#e8f0fa"}
AREAS = [("technical", "Technical"), ("schedule", "Schedules"), ("completeness", "Completeness"), ("cost", "Cost"), ("extraction", "Extraction")]
RAG = {"red": ("At risk", "#b3261e", "#fbe9e7"), "amber": ("Watch", "#a8500a", "#fdf0e3"), "green": ("On track", "#1e8c6e", "#e3f3ee")}
INK, INK2, INK3, RULE, REG = "#18212d", "#3f4b5a", "#66717e", "#dfe3de", "#2c5c9a"


def clean(s: str) -> str:
    """undo UTF-8 text that was decoded as cp1252 somewhere upstream (en dashes, arrows)"""
    try:
        return s.encode("cp1252").decode("utf8")
    except Exception:
        return s


def d(s: str | None) -> dt.date | None:
    try:
        return dt.date.fromisoformat(s) if s else None
    except Exception:
        return None


def dfmt(x: dt.date | None) -> str:
    return x.strftime("%d %b %Y") if x else "n/a"


# ------------------------------------------------------------------------------------ data
def corridor(c: dict) -> dict:
    from .chat import parts_of, status_of  # late import, avoids a cycle
    sim = HUB.get(c["id"])
    st = sim.state(detail=True)
    parts = parts_of(c["id"])
    code_of = {}
    for p in parts:
        for i in p["issues"]:
            code_of[(i["ref"], i["title"])] = p["code"]
    open_iss = [i | {"code": code_of.get((i["ref"], i["title"]), i["ref"])} for i in st["issues"] if i["status"] == "open"]
    cats = Counter(i["category"] for i in open_iss)
    etas = [d(x["eta"]) for x in st["stretches"] + st["structures_state"] if x.get("eta")]
    forecast = max((e for e in etas if e), default=None)
    contract = d(st["completion"])
    delay = (forecast - contract).days if forecast and contract else 0
    var_pp = (st["physical"] - st["planned"]) * 100
    late = sorted([p for p in parts if p["progress"] < 0.999 and p["eta"].get("delay_days", 0) > 0], key=lambda p: -p["eta"]["delay_days"])
    stopped = [p for p in parts if status_of(p) == "work stopped"]
    rag = "red" if var_pp <= -10 or delay > 90 else "amber" if var_pp <= -4 or delay > 30 else "green"
    top_cat = cats.most_common(1)[0][0].lower() if cats else None
    name = clean(c["name"])
    concl = (f"{c.get('ref', c['id'])} is {st['physical'] * 100:.0f}% complete against {st['planned'] * 100:.0f}% planned "
             f"({'behind' if var_pp < 0 else 'ahead'} by {abs(var_pp):.1f} points). ")
    concl += (f"At the current rate it finishes on {dfmt(forecast)}, {abs(delay)} days {'after' if delay > 0 else 'before'} the contractual {dfmt(contract)}. "
              if forecast and contract else "")
    concl += (f"Work is stopped on {len(stopped)} part{'s' if len(stopped) != 1 else ''}, mostly for {top_cat} reasons; clearing these is the first lever." if stopped and top_cat
              else "No part is stopped." if not stopped else "")
    return {
        "id": c["id"], "ref": c.get("ref", c["id"]), "name": name, "state": c.get("state", ""), "lanes": clean(c.get("lanes", "")), "mode": c.get("mode", ""),
        "stage": c.get("stage", ""), "length_km": round(c.get("length_m", 0) / 1000, 1), "dpr": c["id"] == "nh753b",
        "physical": st["physical"], "planned": st["planned"], "variance_pp": round(var_pp, 1), "road": st["road"], "structures": st["structures"],
        "layers": {k: st["layers"][k]["p"] for k in LAYER_KEYS}, "n_structures": len(sim.m["structures"]), "n_parts": len(parts),
        "date": st["date"], "appointed": st["appointed"], "contract": contract.isoformat() if contract else None,
        "forecast": forecast.isoformat() if forecast else None, "delay_days": delay, "rag": rag,
        "issues_open": len(open_iss), "cats": dict(cats), "stopped": len(stopped), "late_parts": len(late),
        "issues": sorted(open_iss, key=lambda i: -(i.get("impact_days") or 0))[:12],
        "worst": [{"code": p["code"], "name": p["name"], "delay": p["eta"]["delay_days"], "stage": p["stage"], "progress": p["progress"],
                   "status": status_of(p), "issue": next((i["title"] for i in p["issues"] if i["status"] == "open"), "")} for p in late[:8]],
        "scurve": sim.scurve(40), "programme_days": st["programme_days"], "day": st["day"], "conclusion": concl,
    }


def dpr_section(review: dict | None) -> dict | None:
    if not review or not review.get("observations"):
        return None
    from . import fixes
    obs = review["observations"]
    s = review["summary"]
    mat = {a: {sv: sum(1 for o in obs if o["area"] == a and o["severity_final"] == sv) for sv in SEVERITIES} for a, _ in AREAS}
    rank = {sv: i for i, sv in enumerate(SEVERITIES)}
    order = sorted(obs, key=lambda o: (rank.get(o["severity_final"], 9), o["ch_from"] is None, o["ch_from"] or 0))
    top = []
    for o in order[:10]:
        try:
            f = fixes.propose(review, o["id"])
            rec = next((x for x in f["options"] if x["recommended"]), None)
            top.append({"id": o["id"], "severity": o["severity_final"], "rule": o["rule_id"], "title": o["title"], "observation": o["observation"],
                        "ch": fmt_ch(o["ch_from"]) if o["ch_from"] is not None else "", "clause": f"{o['requirement'].get('code')} {o['requirement'].get('clause')}",
                        "fix": f["title"], "option": rec["label"] if rec else "", "cost_cr": rec["cost_cr"] if rec else None, "why": f["recommendation"]["why"],
                        "story": bool(f.get("story"))})
        except Exception:
            top.append({"id": o["id"], "severity": o["severity_final"], "rule": o["rule_id"], "title": o["title"], "observation": o["observation"],
                        "ch": "", "clause": "", "fix": o["action"], "option": "", "cost_cr": None, "why": "", "story": False})
    crit = s["by_severity"].get("Critical", 0)
    major = s["by_severity"].get("Major", 0)
    decided = sum(1 for o in obs if o.get("status") not in (None, "pending_review"))
    if crit:
        verdict = ("Return to the consultant for revision", "red",
                   f"{crit} critical finding{'s' if crit != 1 else ''} break mandatory IRC / MoRTH limits and must be corrected before the DPR can be approved. "
                   f"{major} major finding{'s' if major != 1 else ''} should be resolved in the same revision.")
    elif major:
        verdict = ("Approve subject to conditions", "amber", f"No critical findings. {major} major findings must be closed as conditions of approval.")
    else:
        verdict = ("Recommend for approval", "green", "No critical or major findings.")
    rules = sorted(review.get("rules", []), key=lambda r: (r["checks"] and r["passed"] / r["checks"]) or 1)
    located = [{"ch": o["ch_from"] / 1000, "sev": o["severity_final"], "title": o["title"], "id": o["id"]} for o in obs if o["ch_from"] is not None]
    return {"package": review["package"].get("name", "DPR package"), "summary": s, "matrix": mat, "top": top, "verdict": verdict, "decided": decided,
            "total": len(obs), "rules": rules, "located": located}


def dpr_overview() -> list[dict]:
    """every corridor's DPR appraisal with officer decisions applied: counts, pass rate and the verdict"""
    from .main import get_review
    out = []
    for c in list_corridors():
        try:
            r = get_review(c["id"])
        except Exception:
            continue
        obs = r["observations"]
        sev = {sv: sum(1 for o in obs if o["severity_final"] == sv) for sv in SEVERITIES}
        s = r["summary"]
        crit, major = sev.get("Critical", 0), sev.get("Major", 0)
        verdict = ("Return for revision", "red") if crit else (("Approve with conditions", "amber") if major else ("Recommend approval", "green"))
        worst = sorted(obs, key=lambda o: SEVERITIES.index(o["severity_final"]) if o["severity_final"] in SEVERITIES else 9)[:3]
        out.append({"cid": c["id"], "ref": c.get("ref", c["id"].upper()), "name": clean(c["name"]), "synthetic": c["id"] != "nh753b",
                    "documents": s["documents"], "pages": s["pages"], "checks": s["checks"], "passed": s["passed"],
                    "pass_rate": s["passed"] / (s["checks"] or 1), "total": len(obs), "sev": sev, "verdict": verdict,
                    "decided": sum(1 for o in obs if o.get("status") not in (None, "pending_review")),
                    "worst": [{"id": o["id"], "severity": o["severity_final"], "title": o["title"], "rule": o["rule_id"]} for o in worst]})
    return out


def chart_dprs(rows: list[dict]) -> str:
    """findings per corridor DPR, stacked by severity (one axis: count)"""
    W, rowh, left, right = 760, 26, 150, 60
    H = 34 + rowh * len(rows)
    mx = max([r["total"] for r in rows] + [1])
    sc = (W - left - right) / mx
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="DPR findings per corridor by severity">']
    for i, r in enumerate(sorted(rows, key=lambda r: -r["total"])):
        y = 16 + i * rowh
        g.append(_t(left - 8, y + 13, r["ref"] + (" *" if r["synthetic"] else ""), 11, INK, "end", 600))
        x = left
        for sv in SEVERITIES:
            w = r["sev"].get(sv, 0) * sc
            if w > 0:
                g.append(f'<rect x="{x:.1f}" y="{y + 3}" width="{max(0, w - 2):.1f}" height="{rowh - 9}" rx="3" fill="{SEV_HEX[sv]}"><title>{E(r["ref"])}: {r["sev"][sv]} {sv}</title></rect>')
                x += w
        g.append(_t(x + 6, y + 13, f'{r["total"]}', 11, INK2))
    lx = left
    for sv in SEVERITIES:
        g.append(f'<rect x="{lx}" y="{H - 12}" width="10" height="10" rx="2" fill="{SEV_HEX[sv]}"/>' + _t(lx + 14, H - 3, sv, 10, INK2))
        lx += 90
    g.append("</svg>")
    return "".join(g)


def build(review: dict | None) -> dict:
    cors = [corridor(c) for c in list_corridors()]
    dprs = dpr_overview()
    by_cid = {x["cid"]: x for x in dprs}
    for c in cors:
        c["dpr_sum"] = by_cid.get(c["id"])
    L = sum(c["length_km"] for c in cors) or 1
    phys = sum(c["physical"] * c["length_km"] for c in cors) / L
    plan = sum(c["planned"] * c["length_km"] for c in cors) / L
    cats = Counter()
    for c in cors:
        cats.update(c["cats"])
    cat_list = [k for k in CAT_ORDER if cats.get(k)] + sorted(k for k in cats if k not in CAT_ORDER)
    by_rag = Counter(c["rag"] for c in cors)
    worst = sorted(cors, key=lambda c: (c["variance_pp"], -c["delay_days"]))
    late = [c for c in cors if c["delay_days"] > 0]
    dpr = dpr_section(review)
    findings = []
    findings.append(f"Across {len(cors)} corridors ({L:,.0f} km) the portfolio is {phys * 100:.1f}% built against {plan * 100:.1f}% planned, "
                    f"{abs(phys - plan) * 100:.1f} points {'behind' if phys < plan else 'ahead of'} programme.")
    findings.append(f"{by_rag.get('red', 0)} corridor{'s are' if by_rag.get('red', 0) != 1 else ' is'} at risk, {by_rag.get('amber', 0)} need watching and "
                    f"{by_rag.get('green', 0)} {'are' if by_rag.get('green', 0) != 1 else 'is'} on track. The furthest behind is {worst[0]['ref']} "
                    f"({worst[0]['variance_pp']:+.1f} points).")
    if late:
        lw = max(late, key=lambda c: c["delay_days"])
        findings.append(f"{len(late)} corridor{'s are' if len(late) != 1 else ' is'} forecast to finish after the contractual date; the longest slip is {lw['ref']} at "
                        f"{lw['delay_days']} days ({dfmt(d(lw['forecast']))} against {dfmt(d(lw['contract']))}).")
    if cats:
        k, v = cats.most_common(1)[0]
        findings.append(f"{sum(cats.values())} issues are open. {k} causes the most ({v}); together with "
                        f"{' and '.join(x for x, _ in cats.most_common(3)[1:])} it accounts for {sum(n for _, n in cats.most_common(3)) / sum(cats.values()) * 100:.0f}% of them.")
    if dprs:
        vr = Counter(x["verdict"][1] for x in dprs)
        worst_d = max(dprs, key=lambda x: (x["sev"].get("Critical", 0), x["sev"].get("Major", 0)))
        findings.append(f"All {len(dprs)} corridor DPRs were appraised ({sum(x['checks'] for x in dprs):,} checks): {vr.get('red', 0)} should go back for revision, "
                        f"{vr.get('amber', 0)} can be approved with conditions and {vr.get('green', 0)} can be recommended. The weakest is {worst_d['ref']} "
                        f"({worst_d['sev'].get('Critical', 0)} critical, {worst_d['sev'].get('Major', 0)} major). Nine of the DPRs are synthetic packages generated for demonstration.")
    if dpr:
        findings.append(f"The NH-753B DPR: {dpr['verdict'][0].lower()}. {dpr['summary']['checks']} checks found {dpr['total']} issues "
                        f"({dpr['summary']['by_severity'].get('Critical', 0)} critical, {dpr['summary']['by_severity'].get('Major', 0)} major).")
    actions = []
    for c in worst[:3]:
        if c["rag"] == "green":
            continue
        topc = max(c["cats"], key=c["cats"].get) if c["cats"] else None
        actions.append(f"{c['ref']}: clear the {c['stopped']} stopped part{'s' if c['stopped'] != 1 else ''}" + (f" (mainly {topc.lower()})" if topc else "")
                       + f" and re-baseline the programme; it is {abs(c['variance_pp']):.1f} points behind.")
    if dpr and dpr["verdict"][1] != "green":
        actions.append(f"NH-753B DPR: {dpr['verdict'][0].lower()}; start with the {min(5, len(dpr['top']))} findings listed in section 3, each with a suggested fix.")
    if cats.get("Material"):
        actions.append(f"Material supply stops work in {cats['Material']} places: secure aggregate and bitumen supply for the corridors ahead of the monsoon.")
    if cats.get("Quality"):
        actions.append(f"{cats['Quality']} quality holds are open: close the NCRs and re-test before the next layer goes down.")
    return {"generated": time.strftime("%d %b %Y, %H:%M"), "corridors": cors, "length_km": round(L, 1), "physical": phys, "planned": plan,
            "issues_open": sum(cats.values()), "cats": dict(cats), "cat_list": cat_list, "rag": dict(by_rag), "findings": findings, "actions": actions,
            "dpr": dpr, "dprs": dprs, "stopped": sum(c["stopped"] for c in cors)}


def summary_json(review: dict | None) -> dict:
    """what the Reports page needs (no S-curve or issue detail)"""
    b = build(review)
    for c in b["corridors"]:
        c.pop("issues", None)
        c["scurve"] = [{"t": i / 40, "planned": p["planned"], "actual": p["actual"]} for i, p in enumerate(c["scurve"])]
    if b["dpr"]:
        b["dpr"].pop("rules", None)
    return b


# ------------------------------------------------------------------------------------ SVG charts
E = html.escape


def _t(x, y, s, size=11, fill=INK2, anchor="start", weight=400, extra=""):
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}" {extra}>{E(str(s))}</text>'


def chart_progress(cors: list[dict]) -> str:
    """built vs planned per corridor: one axis (%), bar = built, tick = planned"""
    rows = sorted(cors, key=lambda c: c["variance_pp"])
    W, L, R, rh, T = 760, 190, 120, 26, 26
    H = T + rh * len(rows) + 26
    x = lambda v: L + v * (W - L - R)
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Built against planned progress by corridor">']
    for v in (0, .25, .5, .75, 1):
        g.append(f'<line x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{T - 6}" y2="{H - 22}" stroke="#eceee9"/>' + _t(x(v), H - 8, f"{v * 100:.0f}%", 10, INK3, "middle"))
    for i, c in enumerate(rows):
        y = T + i * rh
        col = RAG[c["rag"]][1]
        g.append(_t(L - 10, y + 15, f"{c['ref']}", 11.5, INK, "end", 600))
        g.append(f'<rect x="{L}" y="{y + 6}" width="{x(1) - L:.1f}" height="12" rx="3" fill="#f1f3ef"/>')
        g.append(f'<rect x="{L}" y="{y + 6}" width="{max(2, x(c["physical"]) - L):.1f}" height="12" rx="3" fill="{REG}"><title>{E(c["ref"])}: {c["physical"] * 100:.1f}% built, {c["planned"] * 100:.1f}% planned</title></rect>')
        g.append(f'<line x1="{x(c["planned"]):.1f}" x2="{x(c["planned"]):.1f}" y1="{y + 2}" y2="{y + 22}" stroke="{INK}" stroke-width="2"/>')
        g.append(_t(x(1) + 8, y + 15, f"{c['physical'] * 100:.0f}% · {c['variance_pp']:+.1f} pts", 11, col, "start", 600))
    g.append("</svg>")
    leg = (f'<div class="legend"><span><i style="background:{REG}"></i>Built (physical progress)</span>'
           f'<span><i class="tick"></i>Planned to date</span><span class="muted">Sorted by gap to plan; label shows built % and the gap in points</span></div>')
    return "".join(g) + leg


def chart_issues(cors: list[dict], cat_list: list[str]) -> str:
    rows = sorted([c for c in cors], key=lambda c: -c["issues_open"])
    mx = max([c["issues_open"] for c in rows] + [1])
    W, L, R, rh, T = 760, 190, 50, 24, 8
    H = T + rh * len(rows) + 22
    sc = (W - L - R) / mx
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Open issues by cause and corridor">']
    step = 5 if mx > 12 else 2
    for v in range(0, mx + 1, step):
        g.append(f'<line x1="{L + v * sc:.1f}" x2="{L + v * sc:.1f}" y1="{T}" y2="{H - 20}" stroke="#eceee9"/>' + _t(L + v * sc, H - 6, v, 10, INK3, "middle"))
    for i, c in enumerate(rows):
        y = T + i * rh
        g.append(_t(L - 10, y + 14, c["ref"], 11.5, INK, "end", 600))
        x0 = L
        for k in cat_list:
            n = c["cats"].get(k, 0)
            if not n:
                continue
            w = n * sc
            g.append(f'<rect x="{x0:.1f}" y="{y + 4}" width="{max(1, w - 2):.1f}" height="14" rx="2" fill="{CAT_HEX.get(k, OTHER_HEX)}"><title>{E(c["ref"])} · {k}: {n}</title></rect>')
            if w > 16:
                g.append(_t(x0 + (w - 2) / 2, y + 15, n, 9.5, "#fff", "middle", 600))
            x0 += w
        g.append(_t(x0 + 6, y + 15, c["issues_open"], 11, INK, "start", 600))
    g.append("</svg>")
    leg = '<div class="legend">' + "".join(f'<span><i style="background:{CAT_HEX.get(k, OTHER_HEX)}"></i>{k}</span>' for k in cat_list) + "</div>"
    return "".join(g) + leg


def _blue(v: float) -> str:
    """sequential one-hue ramp (light to dark blue) for 0..1"""
    stops = [(0, (230, 238, 248)), (.5, (106, 171, 241)), (.8, (37, 125, 224)), (1, (14, 61, 126))]
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if v <= b:
            t = (v - a) / (b - a or 1)
            r, g_, bb = (round(ca[i] + (cb[i] - ca[i]) * t) for i in range(3))
            return f"#{r:02x}{g_:02x}{bb:02x}"
    return "#0e3d7e"


def chart_layers(cors: list[dict]) -> str:
    W, L, T, ch, rh = 760, 150, 24, (760 - 150 - 4) / len(LAYER_KEYS), 24
    H = T + rh * len(cors) + 4
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Progress by pavement layer and corridor">']
    for j, k in enumerate(LAYER_KEYS):
        g.append(_t(L + j * ch + ch / 2, 14, LAYER_LABEL[k], 10.5, INK3, "middle", 600))
    for i, c in enumerate(cors):
        y = T + i * rh
        g.append(_t(L - 10, y + 15, c["ref"], 11.5, INK, "end", 600))
        for j, k in enumerate(LAYER_KEYS):
            v = c["layers"][k]
            g.append(f'<rect x="{L + j * ch + 1:.1f}" y="{y + 1}" width="{ch - 2:.1f}" height="{rh - 2}" rx="3" fill="{_blue(v)}"><title>{E(c["ref"])} · {LAYER_LABEL[k]}: {v * 100:.0f}%</title></rect>')
            g.append(_t(L + j * ch + ch / 2, y + 15.5, f"{v * 100:.0f}", 10.5, "#fff" if v > .62 else INK, "middle", 600))
    g.append("</svg>")
    return "".join(g) + '<div class="legend"><span class="ramp"></span><span class="muted">0% → 100% of the layer quantity laid; darker is further along</span></div>'


def chart_completion(cors: list[dict]) -> str:
    rows = [c for c in cors if c["forecast"] and c["contract"]]
    rows.sort(key=lambda c: -c["delay_days"])
    ds = [d(c["forecast"]) for c in rows] + [d(c["contract"]) for c in rows]
    lo, hi = min(ds), max(ds)
    lo = dt.date(lo.year, lo.month, 1)
    hi = dt.date(hi.year + (hi.month // 12), hi.month % 12 + 1, 1)
    W, L, R, rh, T = 760, 190, 110, 26, 10
    H = T + rh * len(rows) + 26
    span = (hi - lo).days or 1
    x = lambda q: L + (q - lo).days / span * (W - L - R)
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Contractual and forecast completion by corridor">']
    m = lo
    while m <= hi:
        g.append(f'<line x1="{x(m):.1f}" x2="{x(m):.1f}" y1="{T}" y2="{H - 22}" stroke="#eceee9"/>')
        if m.month in (1, 4, 7, 10):
            g.append(_t(x(m), H - 8, m.strftime("%b %y"), 10, INK3, "middle"))
        m = dt.date(m.year + (m.month // 12), m.month % 12 + 1, 1)
    for i, c in enumerate(rows):
        y = T + i * rh + 12
        a, b = d(c["contract"]), d(c["forecast"])
        late = c["delay_days"] > 0
        col = "#b3261e" if c["delay_days"] > 30 else "#a8500a" if late else "#1e8c6e"
        g.append(_t(L - 10, y + 4, c["ref"], 11.5, INK, "end", 600))
        g.append(f'<line x1="{x(a):.1f}" x2="{x(b):.1f}" y1="{y}" y2="{y}" stroke="{col}" stroke-width="2"/>')
        g.append(f'<circle cx="{x(a):.1f}" cy="{y}" r="5" fill="#fff" stroke="{INK}" stroke-width="2"><title>Contractual {dfmt(a)}</title></circle>')
        g.append(f'<circle cx="{x(b):.1f}" cy="{y}" r="5" fill="{col}" stroke="#fff" stroke-width="2"><title>Forecast {dfmt(b)}</title></circle>')
        g.append(_t(max(x(a), x(b)) + 10, y + 4, f"{'+' if late else ''}{c['delay_days']} days", 11, col, "start", 600))
    g.append("</svg>")
    return "".join(g) + ('<div class="legend"><span><i class="ring"></i>Contractual completion</span><span><i class="dot"></i>Forecast at the current rate</span>'
                         '<span class="muted">Line length is the slip; red beyond 30 days</span></div>')


def chart_scurve(c: dict, W=360, H=170) -> str:
    L, R, T, B = 34, 10, 10, 22
    pts = c["scurve"]
    n = len(pts) - 1 or 1
    x = lambda i: L + i / n * (W - L - R)
    y = lambda v: T + (1 - v) * (H - T - B)
    plan = " ".join(f"{'M' if i == 0 else 'L'}{x(i):.1f},{y(p['planned']):.1f}" for i, p in enumerate(pts))
    act = [(i, p["actual"]) for i, p in enumerate(pts) if p["actual"] is not None]
    actp = " ".join(f"{'M' if k == 0 else 'L'}{x(i):.1f},{y(v):.1f}" for k, (i, v) in enumerate(act))
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="S-curve for {E(c["ref"])}">']
    for v in (0, .5, 1):
        g.append(f'<line x1="{L}" x2="{W - R}" y1="{y(v):.1f}" y2="{y(v):.1f}" stroke="#eceee9"/>' + _t(L - 5, y(v) + 3.5, f"{v * 100:.0f}%", 9.5, INK3, "end"))
    tx = L + min(1, c["day"] / (c["programme_days"] or 1)) * (W - L - R)
    g.append(f'<line x1="{tx:.1f}" x2="{tx:.1f}" y1="{T}" y2="{H - B}" stroke="{INK}" stroke-opacity=".35" stroke-dasharray="3 3"/>' + _t(tx, H - 8, "today", 9.5, INK3, "middle"))
    g.append(f'<path d="{plan}" fill="none" stroke="{INK3}" stroke-width="2" stroke-dasharray="5 4"/>')
    if actp:
        g.append(f'<path d="{actp}" fill="none" stroke="{REG}" stroke-width="2.2"/>')
    g.append(_t(L, H - 8, "start", 9.5, INK3) + _t(W - R, H - 8, "end of programme", 9.5, INK3, "end"))
    g.append("</svg>")
    return "".join(g) + f'<div class="legend sm"><span><i style="background:{REG}"></i>Actual</span><span><i class="dash"></i>Planned</span></div>'


def chart_matrix(dpr: dict) -> str:
    mat = dpr["matrix"]
    areas = [(a, l) for a, l in AREAS if sum(mat[a].values())]
    mx = max([v for a, _ in areas for v in mat[a].values()] + [1])
    W, L, T, cw, rh = 520, 120, 24, 80, 30
    H = T + rh * (len(areas) + 1) + 4
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Findings by area and severity" style="max-width:520px">']
    for j, s in enumerate(SEVERITIES + ["Total"]):
        g.append(_t(L + j * cw + cw / 2, 14, s, 10.5, SEV_HEX.get(s, INK), "middle", 700))
    for i, (a, lab) in enumerate(areas + [("__all", "All areas")]):
        y = T + i * rh
        g.append(_t(L - 10, y + 19, lab, 11.5, INK, "end", 600 if a == "__all" else 500))
        for j, s in enumerate(SEVERITIES + ["Total"]):
            if a == "__all":
                v = sum(mat[x][s] for x, _ in areas) if s != "Total" else sum(sum(mat[x].values()) for x, _ in areas)
            else:
                v = mat[a][s] if s != "Total" else sum(mat[a].values())
            if s == "Total" or a == "__all":
                fill, fc = "#f1f3ef", INK
            else:
                t = v / mx
                fill = SEV_HEX[s] if t > .55 else SEV_TINT[s] if v else "#fafbf9"
                fc = "#fff" if t > .55 else INK
            g.append(f'<rect x="{L + j * cw + 1}" y="{y + 1}" width="{cw - 2}" height="{rh - 2}" rx="4" fill="{fill}"/>')
            g.append(_t(L + j * cw + cw / 2, y + 19, v if v else "–", 12, fc if v else INK3, "middle", 700 if v else 400))
    g.append("</svg>")
    return "".join(g)


def _glyph(s: str, cx: float, cy: float, r: float = 5.5) -> str:
    c = SEV_HEX[s]
    if s == "Critical":
        k = r * 0.41
        p = [(cx - k, cy - r), (cx + k, cy - r), (cx + r, cy - k), (cx + r, cy + k), (cx + k, cy + r), (cx - k, cy + r), (cx - r, cy + k), (cx - r, cy - k)]
        return f'<polygon points="{" ".join(f"{a:.1f},{b:.1f}" for a, b in p)}" fill="{c}" stroke="#fff" stroke-width="1.2"/>'
    if s == "Major":
        return f'<polygon points="{cx:.1f},{cy - r:.1f} {cx + r:.1f},{cy + r * .85:.1f} {cx - r:.1f},{cy + r * .85:.1f}" fill="{c}" stroke="#fff" stroke-width="1.2"/>'
    if s == "Minor":
        return f'<polygon points="{cx:.1f},{cy - r:.1f} {cx + r:.1f},{cy:.1f} {cx:.1f},{cy + r:.1f} {cx - r:.1f},{cy:.1f}" fill="{c}" stroke="#fff" stroke-width="1.2"/>'
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r * .9:.1f}" fill="{c}" stroke="#fff" stroke-width="1.2"/>'


def chart_chainage(dpr: dict, c: dict | None) -> str:
    pts = dpr["located"]
    if not pts:
        return ""
    lo = min(p["ch"] for p in pts)
    hi = max(p["ch"] for p in pts)
    lo, hi = math.floor(lo / 5) * 5, math.ceil(hi / 5) * 5
    W, L, R, T, rh = 760, 90, 20, 10, 30
    H = T + rh * len(SEVERITIES) + 26
    x = lambda v: L + (v - lo) / ((hi - lo) or 1) * (W - L - R)
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Located findings along the NH-753B chainage">']
    for v in range(int(lo), int(hi) + 1, 5):
        g.append(f'<line x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{T}" y2="{H - 22}" stroke="#eceee9"/>' + _t(x(v), H - 8, f"km {v}", 10, INK3, "middle"))
    for i, s in enumerate(SEVERITIES):
        y = T + i * rh + 15
        g.append(_t(L - 10, y + 4, s, 11, SEV_HEX[s], "end", 700))
        g.append(f'<line x1="{L}" x2="{W - R}" y1="{y}" y2="{y}" stroke="{RULE}"/>')
        for p in [p for p in pts if p["sev"] == s]:
            g.append(f'<g><title>{E(p["id"])} · km {p["ch"]:.3f}: {E(p["title"])}</title>{_glyph(s, x(p["ch"]), y)}</g>')
    g.append("</svg>")
    return "".join(g) + '<div class="legend"><span class="muted">Each mark is one finding at its chainage; shape and row give the severity. Findings without a chainage (documents, schedules) are not plotted.</span></div>'


def chart_rules(dpr: dict) -> str:
    rules = [r for r in dpr["rules"] if r["checks"]][:14]
    if not rules:
        return ""
    W, L, R, rh, T = 760, 300, 90, 22, 6
    H = T + rh * len(rules) + 22
    x = lambda v: L + v * (W - L - R)
    g = [f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" aria-label="Pass rate of the weakest rule families">']
    for v in (0, .5, 1):
        g.append(f'<line x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{T}" y2="{H - 20}" stroke="#eceee9"/>' + _t(x(v), H - 6, f"{v * 100:.0f}%", 10, INK3, "middle"))
    for i, r in enumerate(rules):
        y = T + i * rh
        pr = r["passed"] / r["checks"]
        col = "#b3261e" if pr < .8 else "#a8500a" if pr < .95 else "#1e8c6e"
        g.append(_t(L - 10, y + 14, f"{r['id']} {r['title'][:40]}", 10.5, INK2, "end"))
        g.append(f'<rect x="{L}" y="{y + 5}" width="{x(1) - L:.1f}" height="11" rx="3" fill="#f1f3ef"/>')
        g.append(f'<rect x="{L}" y="{y + 5}" width="{max(2, x(pr) - L):.1f}" height="11" rx="3" fill="{col}"><title>{E(r["id"])}: {r["passed"]} of {r["checks"]} checks passed</title></rect>')
        g.append(_t(x(1) + 8, y + 14, f"{r['passed']}/{r['checks']}", 10.5, col, "start", 600))
    g.append("</svg>")
    return "".join(g) + '<div class="legend"><span class="muted">Checks passed out of checks run, for the fourteen weakest rule families. Red below 80%, amber below 95%.</span></div>'


# ------------------------------------------------------------------------------------ HTML report
CSS = """
@page{size:A4;margin:14mm 13mm 16mm}
*{box-sizing:border-box}
body{font:12.5px/1.55 'Segoe UI',system-ui,-apple-system,sans-serif;color:#18212d;margin:0;background:#eef0ec}
.doc{max-width:900px;margin:0 auto;background:#fff}
section{padding:30px 40px;border-bottom:1px solid #dfe3de}
.cover{padding:56px 40px 40px;background:#18212d;color:#fff}
.cover h1{font-size:30px;line-height:1.15;margin:10px 0 6px;letter-spacing:-.01em;max-width:620px}
.cover .sub{color:#c9d3df;font-size:14px;max-width:620px}
.cover .meta{display:flex;gap:26px;margin-top:28px;color:#aab6c4;font-size:12px}
.cover .meta b{display:block;color:#fff;font-size:13px}
.brand{font-weight:700;letter-spacing:.06em;color:#9cc0ef;font-size:13px}
h2{font-size:19px;margin:0 0 4px;letter-spacing:-.01em}
h3{font-size:14px;margin:18px 0 6px}
.lede{color:#3f4b5a;margin:0 0 14px;max-width:70ch}
.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:1px;background:#dfe3de;border:1px solid #dfe3de;border-radius:10px;overflow:hidden;margin:14px 0 18px}
.kpi{background:#fff;padding:11px 13px}
.kpi .l{font-size:10.5px;color:#66717e;text-transform:uppercase;letter-spacing:.04em;font-weight:600}
.kpi .v{font-size:22px;font-weight:650;letter-spacing:-.01em;font-variant-numeric:tabular-nums;margin-top:2px}
.kpi .u{font-size:11px;color:#8b95a0}
.verdict{display:flex;gap:14px;align-items:flex-start;border-radius:10px;padding:14px 16px;margin:6px 0 16px}
.verdict b{font-size:15px;display:block}
.find{margin:0;padding-left:20px}.find li{margin:5px 0}
.act{counter-reset:a;list-style:none;padding:0;margin:0}
.act li{counter-increment:a;display:flex;gap:10px;margin:7px 0}
.act li:before{content:counter(a);flex:none;width:20px;height:20px;border-radius:50%;background:#e6edf6;color:#2c5c9a;font-weight:700;font-size:11px;display:grid;place-items:center}
.chart{width:100%;height:auto;display:block;margin-top:6px}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:#3f4b5a;margin:6px 0 4px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.legend i{display:inline-block;width:12px;height:10px;border-radius:2px}
.legend i.tick{width:2px;height:14px;background:#18212d;border-radius:0}
.legend i.ring{width:10px;height:10px;border-radius:50%;border:2px solid #18212d;background:#fff}
.legend i.dot{width:10px;height:10px;border-radius:50%;background:#a8500a}
.legend i.dash{width:16px;height:0;border-top:2px dashed #66717e;border-radius:0}
.legend .ramp{width:120px;height:10px;border-radius:3px;background:linear-gradient(90deg,#e6eef8,#6aabf1,#257de0,#0e3d7e)}
.legend.sm{font-size:10.5px}
.muted{color:#8b95a0}
.fig{margin:16px 0 8px}
.fig .t{font-weight:650;font-size:13px}
.fig .s{color:#66717e;font-size:11.5px}
table{width:100%;border-collapse:collapse;font-size:11.5px;margin-top:8px}
th{text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.03em;color:#66717e;font-weight:600;border-bottom:1px solid #cbd1ca;padding:6px 8px}
td{border-bottom:1px solid #eceee9;padding:6px 8px;vertical-align:top}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.chip{display:inline-block;border-radius:6px;padding:1px 7px;font-size:11px;font-weight:650;white-space:nowrap}
.sev{display:inline-flex;align-items:center;gap:5px;font-weight:650;font-size:11px}
.sev svg{flex:none}
.cor{break-before:page}
.cor-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.cor-head .ref{font-size:12px;color:#66717e}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.concl{background:#f1f5fa;border-radius:10px;padding:11px 14px;margin:12px 0;color:#24344a}
.bars .row{display:grid;grid-template-columns:86px 1fr 40px;gap:8px;align-items:center;font-size:11px;margin:4px 0}
.bars .trk{height:9px;border-radius:3px;background:#f1f3ef;overflow:hidden}
.bars .fil{height:100%;background:#2c5c9a;border-radius:3px}
.fixcard{border:1px solid #dfe3de;border-radius:10px;padding:11px 14px;margin:9px 0;break-inside:avoid}
.fixcard .hd{display:flex;gap:10px;align-items:center;font-size:11px;color:#66717e}
.fixcard .ttl{font-weight:650;font-size:13px;margin:4px 0 2px}
.fixcard .ob{color:#3f4b5a;margin:2px 0 6px}
.fixcard .fx{background:#e3f3ee;border-radius:8px;padding:7px 10px;color:#14523f}
.obs{border-bottom:1px solid #eceee9;padding:8px 0;break-inside:avoid}
.obs .hd{display:flex;gap:10px;font-size:11px;color:#66717e;align-items:center}
.obs .ttl{font-weight:600;margin:2px 0}
.obs .tx{color:#3f4b5a;font-size:11.5px}
.notice{font-size:11px;color:#66717e}
.toolbar{position:sticky;top:0;z-index:5;display:flex;gap:10px;justify-content:flex-end;padding:10px 16px;background:rgba(238,240,236,.92);backdrop-filter:blur(6px);max-width:900px;margin:0 auto}
.toolbar button{font:600 12.5px 'Segoe UI',system-ui;border:1px solid #cbd1ca;background:#fff;border-radius:8px;padding:7px 14px;cursor:pointer}
.toolbar button.p{background:#2c5c9a;border-color:#2c5c9a;color:#fff}
.toc{columns:2;margin:10px 0 0;padding-left:18px}
@media print{body{background:#fff}.toolbar{display:none}.doc{max-width:none}section{padding:18px 4px}.cover{padding:36px 28px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
"""


def _sev(s: str) -> str:
    return f'<span class="sev"><svg width="11" height="11" viewBox="0 0 12 12">{_glyph(s, 6, 6, 5.5)}</svg>{s}</span>'


def _chip(rag: str) -> str:
    lab, col, tint = RAG[rag]
    return f'<span class="chip" style="color:{col};background:{tint}">{lab}</span>'


def render_html(b: dict, review: dict | None) -> str:
    cors = b["corridors"]
    dpr = b["dpr"]
    out = [f"<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
           f"<title>PRAMAAN conclusive report: national highway portfolio</title><style>{CSS}</style></head><body>"
           "<div class='toolbar'><button onclick='history.length>1?history.back():window.close()'>Close</button><button class='p' onclick='window.print()'>Print or save as PDF</button></div><div class='doc'>"]
    # cover
    out.append(f"""<section class="cover"><div class="brand">PRAMAAN · NHAI HACKATHON 8.0</div>
<h1>Conclusive report on the national highway portfolio</h1>
<div class="sub">Construction status of {len(cors)} corridors from the digital twin, the appraisal of the NH-753B Detailed Project Report with suggested fixes, and the full observation register.</div>
<div class="meta"><div><b>{b['generated']}</b>Generated</div><div><b>{len(cors)} corridors · {b['length_km']:,.0f} km</b>Scope</div>
<div><b>{dpr['total'] if dpr else 0} findings</b>DPR appraisal</div><div><b>Simulated feed</b>Construction data</div></div></section>""")
    # 1 executive summary
    rag = b["rag"]
    out.append(f"""<section><h2>1 · Executive summary</h2><p class="lede">What the evidence says, and what to do next.</p>
<div class="kpis">
<div class="kpi"><div class="l">Built</div><div class="v">{b['physical'] * 100:.1f}%</div><div class="u">length-weighted</div></div>
<div class="kpi"><div class="l">Planned to date</div><div class="v">{b['planned'] * 100:.1f}%</div><div class="u">{(b['physical'] - b['planned']) * 100:+.1f} points</div></div>
<div class="kpi"><div class="l">Corridors at risk</div><div class="v" style="color:#b3261e">{rag.get('red', 0)}</div><div class="u">{rag.get('amber', 0)} watch · {rag.get('green', 0)} on track</div></div>
<div class="kpi"><div class="l">Open issues</div><div class="v">{b['issues_open']}</div><div class="u">{b['stopped']} parts stopped</div></div>
<div class="kpi"><div class="l">DPR findings</div><div class="v">{dpr['total'] if dpr else '–'}</div><div class="u">{(dpr['summary']['by_severity'].get('Critical', 0) if dpr else 0)} critical</div></div>
</div>""")
    if dpr:
        lab, rg, why = dpr["verdict"]
        _, col, tint = RAG[rg]
        out.append(f'<div class="verdict" style="background:{tint}"><div><b style="color:{col}">NH-753B DPR: {E(lab)}</b>{E(why)}</div></div>')
    out.append("<h3>Key findings</h3><ul class='find'>" + "".join(f"<li>{E(f)}</li>" for f in b["findings"]) + "</ul>")
    if b["actions"]:
        out.append("<h3>Recommended actions</h3><ol class='act'>" + "".join(f"<li><span>{E(a)}</span></li>" for a in b["actions"]) + "</ol>")
    out.append("<h3>Contents</h3><ol class='toc'><li>Executive summary</li><li>Portfolio dashboard</li><li>DPR appraisal of every corridor, with the NH-753B deep dive</li><li>Corridor profiles</li><li>Observation register</li><li>Method, sources and limits</li></ol></section>")
    # 2 portfolio dashboard
    out.append(f"""<section><h2>2 · Portfolio dashboard</h2><p class="lede">All {len(cors)} corridors side by side. Construction data is a simulated AI-MC style feed; corridors other than NH-753B use OpenStreetMap alignments with a parametric layout.</p>
<div class="fig"><div class="t">Built against plan</div><div class="s">Physical progress by corridor, with the planned position as a tick</div>{chart_progress(cors)}</div>
<div class="fig"><div class="t">Will it finish on time?</div><div class="s">Contractual completion against the forecast at the current rate</div>{chart_completion(cors)}</div>
<div class="fig"><div class="t">What is holding work up</div><div class="s">Open issues by cause</div>{chart_issues(cors, b['cat_list'])}</div>
<div class="fig"><div class="t">Where each corridor is in the build-up</div><div class="s">Share of each layer laid, %</div>{chart_layers(cors)}</div>
<h3>Status table</h3><table><thead><tr><th>Corridor</th><th>State</th><th>Mode</th><th class="n">Length</th><th class="n">Built</th><th class="n">Plan</th><th class="n">Gap</th><th class="n">Issues</th><th class="n">Forecast</th><th class="n">Slip</th><th>Status</th></tr></thead><tbody>""")
    for c in sorted(cors, key=lambda c: c["variance_pp"]):
        out.append(f"<tr><td><b>{E(c['ref'])}</b><br><span class='muted'>{E(c['name'][:46])}</span></td><td>{E(c['state'])}</td><td>{E(c['mode'])}</td>"
                   f"<td class='n'>{c['length_km']:.1f} km</td><td class='n'>{c['physical'] * 100:.1f}%</td><td class='n'>{c['planned'] * 100:.1f}%</td>"
                   f"<td class='n' style='color:{'#b3261e' if c['variance_pp'] < -4 else INK2}'>{c['variance_pp']:+.1f}</td><td class='n'>{c['issues_open']}</td>"
                   f"<td class='n'>{dfmt(d(c['forecast']))}</td><td class='n'>{c['delay_days']:+d} d</td><td>{_chip(c['rag'])}</td></tr>")
    out.append("</tbody></table><p class='notice'>Status rule: at risk when 10 or more points behind plan or forecast to slip over 90 days; watch when 4 or more points behind or slipping over 30 days.</p></section>")
    # 3 DPR appraisal: every corridor, then the NH-753B deep dive
    dprs = b.get("dprs") or []
    if dprs:
        out.append(f"""<section><h2>3 · DPR appraisal of every corridor</h2><p class="lede">Each corridor's Detailed Project Report run through the same {len(RULES)} rule families. NH-753B is the real hackathon sample; the corridors marked * are synthetic DPR packages generated by PRAMAAN from the real alignment, with seeded defects, for demonstration.</p>
<div class="fig"><div class="t">Findings per DPR</div><div class="s">Machine findings by severity, awaiting test-check</div>{chart_dprs(dprs)}</div>
<table><thead><tr><th>Corridor</th><th class="n">Docs</th><th class="n">Checks</th><th class="n">Pass</th><th class="n">Critical</th><th class="n">Major</th><th class="n">Minor</th><th class="n">Advisory</th><th>Verdict</th><th>Most serious finding</th></tr></thead><tbody>""")
        for x in sorted(dprs, key=lambda x: (-x["sev"].get("Critical", 0), -x["sev"].get("Major", 0))):
            lab, rg = x["verdict"]
            _, col, tint = RAG[rg]
            w = x["worst"][0]["title"] if x["worst"] else "–"
            out.append(f"<tr><td><b>{E(x['ref'])}</b>{' *' if x['synthetic'] else ''}<br><span class='muted'>{E(x['name'][:44])}</span></td><td class='n'>{x['documents']}</td>"
                       f"<td class='n'>{x['checks']:,}</td><td class='n'>{x['pass_rate'] * 100:.1f}%</td>"
                       + "".join(f"<td class='n' style='color:{SEV_HEX[sv] if x['sev'].get(sv) else INK2}'>{x['sev'].get(sv, 0)}</td>" for sv in SEVERITIES)
                       + f"<td><span class='chip' style='background:{tint};color:{col}'>{E(lab)}</span></td><td>{E(w[:70])}</td></tr>")
        out.append("</tbody></table><p class='notice'>Verdict rule: any critical finding returns the DPR for revision; major findings only, approve with conditions; otherwise recommend approval.</p></section>")
    if dpr:
        s = dpr["summary"]
        c753 = next((c for c in cors if c["dpr"]), None)
        out.append(f"""<section class="cor"><h2>3a · Deep dive: the NH-753B DPR (real sample)</h2><p class="lede">{E(dpr['package'])}. {s['documents']} documents and {s['pages']:,} pages read; {s['checks']:,} checks against IRC, MoRTH and the concession schedules; {s['passed']:,} passed.</p>
<div class="kpis"><div class="kpi"><div class="l">Checks run</div><div class="v">{s['checks']:,}</div><div class="u">{s['passed'] / (s['checks'] or 1) * 100:.1f}% passed</div></div>
""" + "".join(f'<div class="kpi"><div class="l">{sv}</div><div class="v" style="color:{SEV_HEX[sv]}">{s["by_severity"].get(sv, 0)}</div><div class="u">findings</div></div>' for sv in SEVERITIES) + f"""</div>
<div class="grid2"><div class="fig"><div class="t">Findings by area and severity</div><div class="s">Count of machine findings awaiting test-check</div>{chart_matrix(dpr)}</div>
<div class="fig"><div class="t">Test-check progress</div><div class="s">{dpr['decided']} of {dpr['total']} findings decided by the reviewing officer</div>
<div class="bars" style="margin-top:14px"><div class="row"><span>Decided</span><div class="trk"><div class="fil" style="width:{dpr['decided'] / (dpr['total'] or 1) * 100:.1f}%;background:#5b3fa8"></div></div><span class="n">{dpr['decided']}</span></div>
<div class="row"><span>Awaiting</span><div class="trk"><div class="fil" style="width:{(dpr['total'] - dpr['decided']) / (dpr['total'] or 1) * 100:.1f}%;background:#8b95a0"></div></div><span class="n">{dpr['total'] - dpr['decided']}</span></div></div></div></div>
<div class="fig"><div class="t">Where the findings are on the road</div><div class="s">Located findings along the chainage</div>{chart_chainage(dpr, c753)}</div>
<div class="fig"><div class="t">Weakest rule families</div>{chart_rules(dpr)}</div>
<h3>The findings to fix first, with suggested fixes</h3><p class="lede">Each fix is a screening estimate from PRAMAAN's fix advisor; compare the options and watch the change on the twin in the app.</p>""")
        for t in dpr["top"]:
            cost = f" · indicative ₹{t['cost_cr']:.2f} Cr" if t.get("cost_cr") else ""
            out.append(f"""<div class="fixcard"><div class="hd">{_sev(t['severity'])}<span>{E(t['rule'])}</span><span>{E(t['ch'])}</span><span style="margin-left:auto">{E(t['clause'])}</span></div>
<div class="ttl">{E(t['title'])}</div><div class="ob">{E(t['observation'][:320])}</div>
<div class="fx"><b>{E(t['fix'])}.</b> {('Suggested option: ' + E(t['option']) + cost + '. ') if t['option'] else ''}{E(t['why'])}</div></div>""")
        out.append("</section>")
    # 4 corridor profiles
    out.append("<section><h2>4 · Corridor profiles</h2><p class='lede'>One profile per corridor: progress over time, the layer build-up, the parts furthest behind and the open issues.</p></section>")
    for c in cors:
        out.append(f"""<section class="cor"><div class="cor-head"><div><div class="ref">{E(c['ref'])} · {E(c['state'])} · {E(c['lanes'])} · {E(c['mode'])}{' · DPR corridor' if c['dpr'] else ''}</div>
<h2>{E(c['name'])}</h2></div>{_chip(c['rag'])}</div>
<div class="kpis"><div class="kpi"><div class="l">Built</div><div class="v">{c['physical'] * 100:.1f}%</div><div class="u">plan {c['planned'] * 100:.1f}%</div></div>
<div class="kpi"><div class="l">Gap to plan</div><div class="v" style="color:{'#b3261e' if c['variance_pp'] < -4 else INK}">{c['variance_pp']:+.1f}</div><div class="u">points</div></div>
<div class="kpi"><div class="l">Forecast finish</div><div class="v" style="font-size:16px;margin-top:6px">{dfmt(d(c['forecast']))}</div><div class="u">{c['delay_days']:+d} days vs contract</div></div>
<div class="kpi"><div class="l">Open issues</div><div class="v">{c['issues_open']}</div><div class="u">{c['stopped']} parts stopped</div></div>
<div class="kpi"><div class="l">Length</div><div class="v">{c['length_km']:.1f}</div><div class="u">km · {c['n_structures']} structures</div></div></div>
<div class="concl">{E(c['conclusion'])}{(' DPR' + (' (synthetic)' if c['dpr_sum']['synthetic'] else '') + ': ' + E(c['dpr_sum']['verdict'][0].lower()) + f", {c['dpr_sum']['sev'].get('Critical', 0)} critical and {c['dpr_sum']['sev'].get('Major', 0)} major findings.") if c.get('dpr_sum') else ''}</div>
<div class="grid2"><div class="fig"><div class="t">S-curve</div><div class="s">Planned and actual progress over the programme</div>{chart_scurve(c)}</div>
<div class="fig"><div class="t">Layer build-up</div><div class="s">Share of each layer laid · road {c['road'] * 100:.0f}% · structures {c['structures'] * 100:.0f}%</div><div class="bars" style="margin-top:10px">"""
                   + "".join(f'<div class="row"><span>{LAYER_LABEL[k]}</span><div class="trk"><div class="fil" style="width:{c["layers"][k] * 100:.1f}%"></div></div><span class="n">{c["layers"][k] * 100:.0f}%</span></div>' for k in LAYER_KEYS)
                   + "</div></div></div>")
        if c["worst"]:
            out.append("<h3>Parts furthest behind</h3><table><thead><tr><th>Part</th><th>Stage</th><th class='n'>Built</th><th class='n'>Behind</th><th>Status</th><th>Open issue</th></tr></thead><tbody>"
                       + "".join(f"<tr><td><b>{E(w['code'])}</b><br><span class='muted'>{E(w['name'])}</span></td><td>{E(w['stage'])}</td><td class='n'>{w['progress'] * 100:.0f}%</td>"
                                 f"<td class='n' style='color:#b3261e'>{w['delay']} d</td><td>{E(w['status'])}</td><td>{E(w['issue'][:90])}</td></tr>" for w in c["worst"][:6])
                       + "</tbody></table>")
        if c["issues"]:
            out.append("<h3>Open issues</h3><table><thead><tr><th>Part</th><th>Cause</th><th>Issue</th><th class='n'>Since</th><th class='n'>Clears</th><th class='n'>Impact</th></tr></thead><tbody>"
                       + "".join(f"<tr><td><b>{E(i['code'])}</b></td><td><span class='chip' style='background:{CAT_HEX.get(i['category'], OTHER_HEX)}22;color:{INK}'>{E(i['category'])}</span></td>"
                                 f"<td>{E(clean(i['title']))}</td><td class='n'>{dfmt(d(i.get('since')))}</td><td class='n'>{dfmt(d(i.get('clears')))}</td><td class='n'>{i.get('impact_days') or '–'} d</td></tr>" for i in c["issues"][:8])
                       + "</tbody></table>")
        out.append("</section>")
    # 5 register
    if review and review.get("observations"):
        rank = {sv: i for i, sv in enumerate(SEVERITIES)}
        out.append(f"<section class='cor'><h2>5 · Observation register</h2><p class='lede'>All {len(review['observations'])} machine findings on the NH-753B DPR, most severe first, with evidence, clause and the compliance action. Each awaits the reviewing officer's test-check.</p>")
        for o in sorted(review["observations"], key=lambda o: (rank.get(o["severity_final"], 9), o["ch_from"] is None, o["ch_from"] or 0)):
            ch = "" if o["ch_from"] is None else fmt_ch(o["ch_from"]) + ("" if o["ch_to"] in (None, o["ch_from"]) else f"–{fmt_ch(o['ch_to'])}")
            ev = "; ".join((f"{x.get('file')} › {x['sheet']}!{x.get('cell')}" if x.get("sheet") else f"{x.get('file')} › p.{x.get('page')}") for x in o["evidence"][:2])
            st = (o.get("review") or {}).get("status", "pending_review").replace("_", " ")
            out.append(f"""<div class="obs"><div class="hd">{_sev(o['severity_final'])}<span>{E(o['id'])}</span><span>{E(o['rule_id'])}</span><span>{E(ch)}</span><span style="margin-left:auto">{E(st)}</span></div>
<div class="ttl">{E(o['title'])}</div><div class="tx">{E(o['observation'])}</div>
<div class="tx"><b>Requirement:</b> {E(str(o['requirement'].get('code')))} {E(str(o['requirement'].get('clause')))}. <b>Action:</b> {E(o['action'])}</div>
<div class="tx muted">Evidence: {E(ev)} · confidence {o['confidence']:.0%}</div></div>""")
        out.append("</section>")
    # 6 method
    out.append("""<section><h2>6 · Method, sources and limits</h2><ul class="find">
<li><b>DPR appraisal.</b> PRAMAAN reads the DPR package (PDF reports, Excel schedules, KMZ alignment), keeps a pointer from every value to its page or cell, and runs 32 deterministic rule families against IRC, MoRTH and the concession schedules. Every finding is machine-generated and awaits the reviewing officer's test-check.</li>
<li><b>Suggested fixes.</b> Screening estimates from engineering relations (curve radius and safe speed, IRC:37 fatigue life, crawl speed on grades) with indicative unit rates; they support, and do not replace, the consultant's re-design.</li>
<li><b>Construction status.</b> A simulated AI-MC style daily progress feed drives every corridor: layer and structure progress, stoppages, NCRs and forecasts. It is not connected to a live feed.</li>
<li><b>Geometry.</b> NH-753B is built from the DPR's own alignment and profile; the other nine corridors follow OpenStreetMap alignments with a parametric layout.</li>
<li><b>Forecasts.</b> The forecast finish is the latest expected finish of any part at the current rate; the slip is measured against the contractual completion date.</li>
</ul><p class="notice">The sample DPR material was provided solely for NHAI Hackathon 8.0. This report is generated locally and must not be shared, published or used for any other purpose.</p></section>""")
    out.append("</div></body></html>")
    return "".join(out)


# ------------------------------------------------------------------------------------ Excel workbook
def render_xlsx(b: dict, review: dict | None) -> bytes:
    from openpyxl import Workbook
    from openpyxl.chart import BarChart, Reference
    from openpyxl.chart.label import DataLabelList
    from openpyxl.formatting.rule import CellIsRule, ColorScaleRule, DataBarRule
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.table import Table, TableStyleInfo

    wb = Workbook()
    NAVY, BLUE = "18212D", "2C5C9A"
    thin = Side(style="thin", color="DFE3DE")
    wrap = Alignment(wrap_text=True, vertical="top")
    pct = "0.0%"

    def title(ws, text, sub):
        ws["A1"] = text
        ws["A1"].font = Font(size=16, bold=True, color=NAVY)
        ws["A2"] = sub
        ws["A2"].font = Font(size=10, color="66717E")
        ws.sheet_view.showGridLines = False

    def table(ws, ref, name, style="TableStyleMedium2"):
        t = Table(displayName=name, ref=ref)
        t.tableStyleInfo = TableStyleInfo(name=style, showRowStripes=True)
        ws.add_table(t)

    def widths(ws, ws_w):
        for i, w in enumerate(ws_w, 1):
            ws.column_dimensions[get_column_letter(i)].width = w

    def landscape(ws):
        ws.page_setup.orientation = "landscape"
        ws.page_setup.fitToWidth = 1
        ws.page_setup.fitToHeight = 0
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.oddFooter.center.text = "PRAMAAN · &A · page &P of &N"

    cors = sorted(b["corridors"], key=lambda c: c["variance_pp"])
    dpr = b["dpr"]

    # Summary
    ws = wb.active
    ws.title = "Summary"
    title(ws, "PRAMAAN · Conclusive report on the national highway portfolio", f"Generated {b['generated']} · construction data is a simulated AI-MC style feed")
    kp = [("Corridors", len(cors), "0"), ("Length (km)", b["length_km"], "#,##0"), ("Built", b["physical"], pct), ("Planned to date", b["planned"], pct),
          ("Gap (points)", (b["physical"] - b["planned"]) * 100, "+0.0;-0.0"), ("Open issues", b["issues_open"], "0"),
          ("Corridors at risk", b["rag"].get("red", 0), "0"), ("DPR findings", dpr["total"] if dpr else 0, "0")]
    for j, (l, v, f) in enumerate(kp):
        c1 = ws.cell(4, 1 + j, l)
        c1.font = Font(size=9, bold=True, color="66717E")
        c2 = ws.cell(5, 1 + j, v)
        c2.font = Font(size=18, bold=True, color=NAVY)
        c2.number_format = f
        for c in (c1, c2):
            c.fill = PatternFill("solid", fgColor="F1F5FA")
            c.border = Border(top=thin, bottom=thin, left=thin, right=thin)
    ws.row_dimensions[5].height = 28
    r = 7
    ws.cell(r, 1, "Key findings").font = Font(size=12, bold=True, color=NAVY)
    for f in b["findings"]:
        r += 1
        ws.cell(r, 1, "• " + f).alignment = Alignment(wrap_text=False)
    r += 2
    ws.cell(r, 1, "Recommended actions").font = Font(size=12, bold=True, color=NAVY)
    for i, a in enumerate(b["actions"], 1):
        r += 1
        ws.cell(r, 1, f"{i}. {a}")
    r += 2
    hdr = ["Corridor", "Name", "State", "Mode", "Length km", "Built", "Planned", "Gap (pts)", "Open issues", "Parts stopped", "Contract finish", "Forecast finish", "Slip (days)", "Status", "Conclusion"]
    top = r
    for j, h in enumerate(hdr, 1):
        ws.cell(r, j, h)
    for c in cors:
        r += 1
        row = [c["ref"], c["name"], c["state"], c["mode"], c["length_km"], c["physical"], c["planned"], c["variance_pp"], c["issues_open"], c["stopped"],
               d(c["contract"]), d(c["forecast"]), c["delay_days"], RAG[c["rag"]][0], c["conclusion"]]
        for j, v in enumerate(row, 1):
            cell = ws.cell(r, j, v)
            if j in (6, 7):
                cell.number_format = pct
            if j in (11, 12):
                cell.number_format = "dd mmm yyyy"
            if j == 8:
                cell.number_format = "+0.0;-0.0"
    table(ws, f"A{top}:{get_column_letter(len(hdr))}{r}", "Portfolio")
    ws.conditional_formatting.add(f"F{top + 1}:F{r}", DataBarRule(start_type="num", start_value=0, end_type="num", end_value=1, color="2C5C9A"))
    for lab, (txt, col, tint) in [(k, v) for k, v in RAG.items()]:
        ws.conditional_formatting.add(f"N{top + 1}:N{r}", CellIsRule(operator="equal", formula=[f'"{txt}"'], fill=PatternFill("solid", fgColor=tint[1:]), font=Font(bold=True, color=col[1:])))
    ws.conditional_formatting.add(f"H{top + 1}:H{r}", CellIsRule(operator="lessThan", formula=["-4"], font=Font(bold=True, color="B3261E")))
    widths(ws, [12, 34, 14, 8, 10, 9, 9, 9, 10, 11, 14, 14, 10, 10, 90])
    ws.freeze_panes = ws.cell(top + 1, 3)
    ch = BarChart()
    ch.type = "bar"
    ch.style = 10
    ch.title = "Built against planned, by corridor"
    ch.y_axis.title = "Share of work"
    ch.y_axis.numFmt = "0%"
    ch.y_axis.scaling.min = 0
    ch.y_axis.scaling.max = 1
    ch.add_data(Reference(ws, min_col=6, max_col=7, min_row=top, max_row=r), titles_from_data=True)
    ch.set_categories(Reference(ws, min_col=1, min_row=top + 1, max_row=r))
    ch.series[0].graphicalProperties.solidFill = BLUE
    ch.series[1].graphicalProperties.solidFill = "B8C2CC"
    ch.height, ch.width = 9.5, 18
    ws.add_chart(ch, f"A{r + 3}")
    ch2 = BarChart()
    ch2.type = "bar"
    ch2.style = 10
    ch2.title = "Forecast slip against the contract (days)"
    ch2.add_data(Reference(ws, min_col=13, min_row=top, max_row=r), titles_from_data=True)
    ch2.set_categories(Reference(ws, min_col=1, min_row=top + 1, max_row=r))
    ch2.series[0].graphicalProperties.solidFill = "A8500A"
    ch2.dataLabels = DataLabelList()
    ch2.dataLabels.showVal = True
    ch2.legend = None
    ch2.height, ch2.width = 9.5, 16
    ws.add_chart(ch2, f"H{r + 3}")
    landscape(ws)

    # Issues by cause
    wi = wb.create_sheet("Issues by cause")
    title(wi, "Open issues by cause and corridor", "Counts of open stoppages and quality holds in the simulated feed")
    cats = b["cat_list"]
    wi.append([])
    wi.append(["Corridor"] + cats + ["Total"])
    for c in sorted(b["corridors"], key=lambda c: -c["issues_open"]):
        wi.append([c["ref"]] + [c["cats"].get(k, 0) for k in cats] + [c["issues_open"]])
    last = wi.max_row
    table(wi, f"A4:{get_column_letter(len(cats) + 2)}{last}", "IssuesByCause")
    bc = BarChart()
    bc.type = "bar"
    bc.grouping = "stacked"
    bc.overlap = 100
    bc.title = "Open issues by cause"
    bc.add_data(Reference(wi, min_col=2, max_col=len(cats) + 1, min_row=4, max_row=last), titles_from_data=True)
    bc.set_categories(Reference(wi, min_col=1, min_row=5, max_row=last))
    for s, k in zip(bc.series, cats):
        s.graphicalProperties.solidFill = CAT_HEX.get(k, OTHER_HEX)[1:]
    bc.height, bc.width = 10, 20
    wi.add_chart(bc, f"A{last + 3}")
    widths(wi, [14] + [11] * (len(cats) + 1))

    # Layer progress
    wl = wb.create_sheet("Layer progress")
    title(wl, "Progress by layer", "Share of each layer quantity laid, by corridor")
    wl.append([])
    wl.append(["Corridor", "Name"] + [LAYER_LABEL[k] for k in LAYER_KEYS] + ["Road", "Structures"])
    for c in b["corridors"]:
        wl.append([c["ref"], c["name"]] + [c["layers"][k] for k in LAYER_KEYS] + [c["road"], c["structures"]])
    last = wl.max_row
    for row in wl.iter_rows(min_row=5, max_row=last, min_col=3, max_col=len(LAYER_KEYS) + 4):
        for cell in row:
            cell.number_format = "0%"
    table(wl, f"A4:{get_column_letter(len(LAYER_KEYS) + 4)}{last}", "Layers", "TableStyleLight9")
    wl.conditional_formatting.add(f"C5:{get_column_letter(len(LAYER_KEYS) + 4)}{last}",
                                  ColorScaleRule(start_type="num", start_value=0, start_color="E6EEF8", mid_type="num", mid_value=0.6, mid_color="6AABF1", end_type="num", end_value=1, end_color="1B64BE"))
    widths(wl, [12, 34] + [11] * (len(LAYER_KEYS) + 2))

    # Open issues
    wo = wb.create_sheet("Open issues")
    title(wo, "Open issues across the portfolio", "Stoppages and quality holds that are still open, longest impact first")
    wo.append([])
    wo.append(["Corridor", "Part", "Type", "Cause", "Layer", "Issue", "Since", "Clears", "Impact (days)"])
    n0 = wo.max_row
    for c in b["corridors"]:
        for i in corridor_issues_full(c["id"]):
            wo.append([c["ref"], i["code"], i["type"].upper() if i["type"] == "ncr" else "Stoppage", i["category"], LAYER_LABEL.get(i.get("layer"), i.get("layer") or ""),
                       clean(i["title"]), d(i.get("since")), d(i.get("clears")), i.get("impact_days")])
    last = wo.max_row
    for row in wo.iter_rows(min_row=n0 + 1, max_row=last):
        row[6].number_format = row[7].number_format = "dd mmm yyyy"
        row[5].alignment = wrap
    if last > n0:
        table(wo, f"A{n0}:I{last}", "OpenIssues")
        wo.conditional_formatting.add(f"I{n0 + 1}:I{last}", DataBarRule(start_type="num", start_value=0, end_type="max", color="E8710A"))
    widths(wo, [12, 10, 10, 11, 12, 80, 13, 13, 12])
    wo.freeze_panes = f"A{n0 + 1}"
    landscape(wo)

    # Delayed parts
    wd = wb.create_sheet("Parts behind")
    title(wd, "Parts furthest behind plan", "Up to eight per corridor")
    wd.append([])
    wd.append(["Corridor", "Part", "Name", "Stage", "Built", "Days behind", "Status", "Open issue"])
    n0 = wd.max_row
    for c in b["corridors"]:
        for w in c["worst"]:
            wd.append([c["ref"], w["code"], w["name"], w["stage"], w["progress"], w["delay"], w["status"], clean(w["issue"])])
    last = wd.max_row
    for row in wd.iter_rows(min_row=n0 + 1, max_row=last):
        row[4].number_format = "0%"
        row[7].alignment = wrap
    if last > n0:
        table(wd, f"A{n0}:H{last}", "PartsBehind")
        wd.conditional_formatting.add(f"F{n0 + 1}:F{last}", DataBarRule(start_type="num", start_value=0, end_type="max", color="B3261E"))
    widths(wd, [12, 10, 26, 18, 9, 12, 14, 70])
    landscape(wd)

    # DPRs across corridors
    dprs = b.get("dprs") or []
    if dprs:
        wv = wb.create_sheet("DPRs all corridors")
        title(wv, "DPR appraisal of every corridor", "NH-753B is the real hackathon sample; the others are synthetic DPR packages generated by PRAMAAN for demonstration")
        wv.append([])
        wv.append(["Corridor", "Name", "DPR", "Documents", "Pages", "Checks", "Pass rate"] + SEVERITIES + ["Total", "Test-checked", "Verdict", "Most serious finding"])
        n0 = wv.max_row
        for x in sorted(dprs, key=lambda x: (-x["sev"].get("Critical", 0), -x["sev"].get("Major", 0))):
            wv.append([x["ref"], x["name"], "Synthetic" if x["synthetic"] else "Real sample", x["documents"], x["pages"], x["checks"], x["pass_rate"]]
                      + [x["sev"].get(sv, 0) for sv in SEVERITIES] + [x["total"], x["decided"], x["verdict"][0], x["worst"][0]["title"] if x["worst"] else ""])
            wv.cell(wv.max_row, 7).number_format = "0.0%"
        last = wv.max_row
        table(wv, f"A{n0}:O{last}", "DPRs")
        ch_ = BarChart()
        ch_.type = "bar"
        ch_.grouping = "stacked"
        ch_.overlap = 100
        ch_.title = "Findings per DPR by severity"
        ch_.add_data(Reference(wv, min_col=8, max_col=11, min_row=n0, max_row=last), titles_from_data=True)
        ch_.set_categories(Reference(wv, min_col=1, min_row=n0 + 1, max_row=last))
        for s_, sv in zip(ch_.series, SEVERITIES):
            s_.graphicalProperties.solidFill = SEV_HEX[sv][1:]
        ch_.height, ch_.width = 9, 18
        wv.add_chart(ch_, f"B{last + 3}")
        widths(wv, [10, 40, 12, 10, 8, 9, 10, 9, 9, 9, 9, 8, 12, 24, 60])
        landscape(wv)

    # DPR
    if dpr and review:
        from . import fixes
        wa = wb.create_sheet("DPR summary")
        title(wa, "DPR appraisal · NH-753B", f"{dpr['package']} · verdict: {dpr['verdict'][0]}")
        wa["A4"] = dpr["verdict"][2]
        wa["A4"].font = Font(italic=True, color="3F4B5A")
        wa.append([])
        wa.append(["Area"] + SEVERITIES + ["Total"])
        n0 = wa.max_row
        for a, lab in AREAS:
            row = [dpr["matrix"][a][s] for s in SEVERITIES]
            if sum(row):
                wa.append([lab] + row + [sum(row)])
        last = wa.max_row
        table(wa, f"A{n0}:F{last}", "Severity")
        sb = BarChart()
        sb.type = "bar"
        sb.grouping = "stacked"
        sb.overlap = 100
        sb.title = "Findings by area and severity"
        sb.add_data(Reference(wa, min_col=2, max_col=5, min_row=n0, max_row=last), titles_from_data=True)
        sb.set_categories(Reference(wa, min_col=1, min_row=n0 + 1, max_row=last))
        for s_, sv in zip(sb.series, SEVERITIES):
            s_.graphicalProperties.solidFill = SEV_HEX[sv][1:]
        sb.height, sb.width = 8, 16
        wa.add_chart(sb, "H5")
        r = last + 3
        wa.cell(r, 1, "Rules executed").font = Font(size=12, bold=True, color=NAVY)
        r += 1
        hdr = ["Rule", "Title", "Area", "Clause", "Checks", "Passed", "Pass rate", "Findings"]
        for j, h in enumerate(hdr, 1):
            wa.cell(r, j, h)
        n1 = r
        for ru in review.get("rules", []):
            r += 1
            vals = [ru["id"], ru["title"], ru["area_label"], f"{ru['clause']['code']} {ru['clause']['clause']}", ru["checks"], ru["passed"],
                    (ru["passed"] / ru["checks"]) if ru["checks"] else None, ru["observations"]]
            for j, v in enumerate(vals, 1):
                cell = wa.cell(r, j, v)
                if j == 7:
                    cell.number_format = "0%"
        table(wa, f"A{n1}:H{r}", "Rules", "TableStyleLight9")
        wa.conditional_formatting.add(f"G{n1 + 1}:G{r}", ColorScaleRule(start_type="num", start_value=0.6, start_color="F4C7C3", mid_type="num", mid_value=0.9, mid_color="FDF0E3", end_type="num", end_value=1, end_color="E3F3EE"))
        widths(wa, [26, 40, 18, 30, 9, 9, 10, 10])

        wr = wb.create_sheet("DPR findings")
        title(wr, "Observation register · NH-753B", "Machine-generated findings with evidence, clause, suggested fix and the officer's test-check")
        wr.append([])
        hdr = ["Obs ID", "Severity", "Area", "Rule", "Finding", "Observation", "Chainage", "Evidence", "Value in DPR", "Required", "Clause",
               "Compliance action", "Suggested fix", "Recommended option", "Indicative cost (₹ Cr)", "Confidence", "Test-check", "Officer remark"]
        wr.append(hdr)
        n0 = wr.max_row
        rank = {sv: i for i, sv in enumerate(SEVERITIES)}
        for o in sorted(review["observations"], key=lambda o: (rank.get(o["severity_final"], 9), o["ch_from"] is None, o["ch_from"] or 0)):
            try:
                f = fixes.propose(review, o["id"])
                rec = next((x for x in f["options"] if x["recommended"]), None)
                ftitle, ropt, rcost = f["title"], rec["label"] if rec else "", rec["cost_cr"] if rec else None
            except Exception:
                ftitle, ropt, rcost = "", "", None
            ch = "" if o["ch_from"] is None else fmt_ch(o["ch_from"]) + ("" if o["ch_to"] in (None, o["ch_from"]) else f" – {fmt_ch(o['ch_to'])}")
            ev = "\n".join((f"{x.get('file')} › {x['sheet']}!{x.get('cell')}" if x.get("sheet") else f"{x.get('file')} › p.{x.get('page')} › {x.get('table')}") for x in o["evidence"])
            req = o["requirement"]
            wr.append([o["id"], o["severity_final"], o["area_label"], o["rule_id"], o["title"], o["observation"], ch, ev,
                       "" if o.get("extracted") is None else str(o["extracted"]), "" if o.get("expected") is None else str(o["expected"]),
                       f"{req.get('code')} {req.get('clause')}", o["action"], ftitle, ropt, rcost, o["confidence"],
                       (o.get("review") or {}).get("status", "pending_review").replace("_", " "), (o.get("review") or {}).get("comment", "")])
        last = wr.max_row
        for row in wr.iter_rows(min_row=n0 + 1, max_row=last):
            for cell in row:
                cell.alignment = wrap
            sev = row[1].value
            row[1].fill = PatternFill("solid", fgColor=SEV_TINT.get(sev, "#FFFFFF")[1:])
            row[1].font = Font(bold=True, color=SEV_HEX.get(sev, "#18212D")[1:])
            row[14].number_format = "0.00"
            row[15].number_format = "0%"
        table(wr, f"A{n0}:{get_column_letter(len(hdr))}{last}", "Register", "TableStyleLight1")
        widths(wr, [13, 10, 18, 9, 40, 60, 18, 40, 14, 14, 24, 44, 32, 32, 12, 10, 13, 30])
        wr.freeze_panes = f"F{n0 + 1}"
        landscape(wr)

    # About
    wn = wb.create_sheet("About")
    title(wn, "Method, sources and limits", "")
    for i, line in enumerate([
        "DPR appraisal: values extracted with a pointer to their page or cell, checked by 32 deterministic rule families against IRC, MoRTH and the concession schedules.",
        "All DPR findings are MACHINE-GENERATED and await the reviewing officer's test-check.",
        "Suggested fixes and costs are screening estimates with indicative unit rates; they support, and do not replace, the consultant's re-design.",
        "Construction status comes from a simulated AI-MC style daily progress feed; it is not connected to a live feed.",
        "NH-753B is built from the DPR's own alignment and profile; the other corridors use OpenStreetMap alignments with a parametric layout.",
        "Status: At risk when 10+ points behind plan or slipping over 90 days; Watch when 4+ points behind or slipping over 30 days.",
        "The sample DPR material was provided solely for NHAI Hackathon 8.0 and must not be shared, published or used for any other purpose."], 4):
        wn.cell(i, 1, line)
    wn.column_dimensions["A"].width = 150
    for s in wb.worksheets:
        s.sheet_properties.tabColor = {"Summary": BLUE, "DPR summary": "B3261E", "DPR findings": "B3261E"}.get(s.title, "8B95A0")
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def corridor_issues_full(cid: str) -> list[dict]:
    from .chat import parts_of
    st = HUB.get(cid).state(detail=True)
    code_of = {}
    for p in parts_of(cid):
        for i in p["issues"]:
            code_of[(i["ref"], i["title"])] = p["code"]
    out = [i | {"code": code_of.get((i["ref"], i["title"]), i["ref"])} for i in st["issues"] if i["status"] == "open"]
    return sorted(out, key=lambda i: -(i.get("impact_days") or 0))
