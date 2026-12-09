"""Time and cost overrun predictor for highway projects, trained on MoSPI outcomes.

Data: the MoSPI IPMD Flash Reports list every central-sector project of
Rs 150 Cr and above, month after month. Five reports (June 2024 to July 2026)
are read into a panel of sightings; the NHAI, MoRTH, NHIDCL and BRO projects
are the training set.

Time overrun is a survival problem, and the panel is censored on both ends:
projects still running have no finish date yet, and projects that finished
before June 2024 were never seen (left truncation). Taking the anticipated
dates at face value is worse: agencies push them just past each report, so a
label built from them only measures how old the snapshot is. So the model is a
discrete-time hazard model:

  * each project contributes one row per month from its first sighting until it
    leaves the ongoing list (completion) or the panel ends (censored);
  * a gradient-boosted classifier learns the monthly chance of completion from
    the project's features and how far it is into, or past, its planned period;
  * multiplying the monthly survival gives the whole finish-time distribution
    for a new project, from sanction: median, 10-90 band and P(> 12 months late).

Cost overrun is a classifier on each project's latest sighting: did the
anticipated cost exceed the sanctioned cost by more than 5 %.

Features are only what an officer knows when a DPR is appraised: agency, state,
sanctioned cost, planned period, length, lanes and the kind of work.

    python -m app.ml.mospi_extract      # PDFs -> data/mospi/{projects,sightings}.csv
    python -m app.ml.overrun train      # fits, cross-validates, writes models/
    python -m app.ml.overrun demo
"""
from __future__ import annotations

import difflib
import json
import math
import re
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
MODELS = HERE / "models"
DATA_DIR = HERE.parents[1] / "data" / "mospi"
ROAD_AGENCIES = ["NHAI", "MoRTH", "NHIDCL", "BRO"]
HORIZON = 150  # months simulated from sanction

STATES = ["ANDAMAN AND NICOBAR ISLANDS", "ANDHRA PRADESH", "ARUNACHAL PRADESH", "ASSAM", "BIHAR", "CHANDIGARH",
          "CHHATTISGARH", "DELHI", "GOA", "GUJARAT", "HARYANA", "HIMACHAL PRADESH", "JAMMU AND KASHMIR", "JHARKHAND",
          "KARNATAKA", "KERALA", "LADAKH", "MADHYA PRADESH", "MAHARASHTRA", "MANIPUR", "MEGHALAYA", "MIZORAM",
          "NAGALAND", "ODISHA", "PUDUCHERRY", "PUNJAB", "RAJASTHAN", "SIKKIM", "TAMIL NADU", "TELANGANA", "TRIPURA",
          "UTTAR PRADESH", "UTTARAKHAND", "WEST BENGAL", "MULTI STATE"]
NORTH_EAST = {"ARUNACHAL PRADESH", "ASSAM", "MANIPUR", "MEGHALAYA", "MIZORAM", "NAGALAND", "SIKKIM", "TRIPURA"}
HILL = {"HIMACHAL PRADESH", "UTTARAKHAND", "JAMMU AND KASHMIR", "LADAKH", "SIKKIM", "ARUNACHAL PRADESH", "MIZORAM",
        "NAGALAND", "MANIPUR", "MEGHALAYA"}
WORK = {  # flag: (pattern on the upper-cased project name, plain label)
    "greenfield": (r"GREEN\s*FIELD|EXPRESS\s*WAY|ACCESS[- ]CONTROLLED", "greenfield / expressway alignment"),
    "bypass": (r"BY\s*-?PASS|BYAPSS|RING ROAD", "bypass or ring road"),
    "bridge": (r"BRIDGE|\bROB\b|\bRUB\b|RIVER", "major bridge / ROB"),
    "elevated": (r"FLY\s*-?OVER|ELEVATED|INTERCHANGE|GRADE SEPARAT|UNDERPASS|\bVUP", "flyover / elevated / interchange"),
    "tunnel": (r"TUNNEL", "tunnel"),
    "hill_road": (r"\bGHAT\b|HILL|SLOPE|LANDSLIDE", "ghat or hill section"),
    "rehab": (r"REHABILITATION|UP\s*-?GRAD|STRENGTH|WIDENING|WIDINING|IMPROVEMENT", "upgrading an existing road"),
    "balance_work": (r"BALANCE|REMAINING|LEFT\s*OVER|RE-?AWARD", "balance work after a terminated contract"),
    "package": (r"\bPKG|PACKAGE|\bPH(?:ASE)?[- ]?[IV\d]", "one package of a larger corridor"),
    "paved_shoulder": (r"PAVED SHOULDER|\bPS\b|2L\s*\+\s*PS|2LPS", "two-lane with paved shoulder"),
    "bharatmala": (r"BHARAT\s*MALA", "Bharatmala Pariyojana"),
    "connectivity": (r"\bPORT\b|AIRPORT|CONNECTIVITY|BORDER", "port / border connectivity"),
}
PROJECT = ["agency", "state", "north_east", "hill_state", "log_cost", "duration", "length_km", "log_cost_per_km",
           "lanes"] + list(WORK)
CLOCK = ["elapsed", "elapsed_ratio", "past_plan"]  # where in its life the project is, for the hazard rows
HAZARD = PROJECT + CLOCK
LABELS = {"agency": "Executing agency", "state": "State", "north_east": "North-East region",
          "hill_state": "Hill state", "log_cost": "Sanctioned cost", "duration": "Planned construction period",
          "length_km": "Length", "log_cost_per_km": "Cost per km", "lanes": "Number of lanes"} | \
         {k: v[1][0].upper() + v[1][1:] for k, v in WORK.items()}
CATS = ("agency", "state")


# ----------------------------------------------------------------------------- features
def norm_state(s) -> str | None:
    if not isinstance(s, str):
        return None
    k = re.sub(r"[^A-Z]", "", s.upper())
    for st in STATES:
        c = re.sub(r"[^A-Z]", "", st)
        if k.startswith(c) or (len(k) >= 8 and c.startswith(k)):
            return st
    return None


def lanes_of(name: str) -> float | None:
    n = name.upper()
    m = re.search(r"\b(2|4|6|8)\s*-?\s*L(?:ANE|ANING|ANNING)?\b|\b(2|4|6|8)L", n)
    if m:
        return float(m.group(1) or m.group(2))
    for w, v in (("EIGHT", 8), ("SIX", 6), ("FOUR", 4), ("TWO", 2)):
        if re.search(w + r"\s*-?\s*LAN", n):
            return float(v)
    return 1.5 if "INTERMEDIATE LANE" in n else None


def length_of(name: str) -> float | None:
    n = name.upper().replace(",", ".")
    m = re.search(r"KM\.?\s*(\d+(?:\.\d+)?)\s*(?:/\s*\d+)?\s*(?:TO|-|–)\s*(?:KM\.?\s*)?(\d+(?:\.\d+)?)", n)
    if m:
        a, b = float(m.group(1)), float(m.group(2))
        if not (b > 1000 > a):
            d = abs(b - a)
            if 0.3 <= d <= 400:
                return d
    return None


def featurise(p: dict) -> dict:
    """project details, as an officer enters them -> model features"""
    name = p.get("name")
    name = name.upper() if isinstance(name, str) else ""
    st = norm_state(p.get("state"))
    cost = float(p["cost_cr"])
    L = p.get("length_km")
    L = float(L) if L not in (None, "", 0) and L == L else length_of(name)
    lanes = p.get("lanes")
    lanes = float(lanes) if lanes not in (None, "") and lanes == lanes else lanes_of(name)
    f = {"agency": p.get("agency") if p.get("agency") in ROAD_AGENCIES else "NHAI", "state": st or "UNKNOWN",
         "north_east": float(st in NORTH_EAST), "hill_state": float(st in HILL), "log_cost": math.log(cost),
         "duration": float(p["duration_months"]), "length_km": L if L else np.nan,
         "log_cost_per_km": math.log(cost / L) if L else np.nan, "lanes": lanes if lanes else np.nan}
    for k, (pat, _) in WORK.items():
        given = p.get(k)
        f[k] = float(bool(given)) if given is not None else float(bool(re.search(pat, name)))
    return f


# ----------------------------------------------------------------------------- panel
def _months(m):
    return f"{int(m) // 12}-{int(m) % 12 + 1:02d}"


def build_panel():
    """sightings -> one record per project with its first sighting, outcome and censoring"""
    import pandas as pd
    s = pd.read_csv(DATA_DIR / "sightings.csv")
    s = s[s.agency.isin(ROAD_AGENCIES) & s.approved.notna() & s.cost0.gt(0) & s.orig_end.notna() & s.report.notna()]
    s = s[(s.orig_end - s.approved).between(3, 120)].copy()
    reports = sorted(s.report.unique())
    final = reports[-1]
    old = s[s.report < final].drop_duplicates(["code", "report"])
    new = s[s.report == final].copy()
    # the 2026 PAIMANA report re-coded every project: match on agency and sanctioned cost, then on the name
    last_old = old.sort_values("report").drop_duplicates("code", keep="last")
    codes = []
    for r in new.itertuples():
        c = last_old[(last_old.agency == r.agency) & ((last_old.cost0 - r.cost0).abs() <= 0.005 * r.cost0)]
        if len(c) > 1:
            sims = [difflib.SequenceMatcher(None, str(r.name).upper(), str(n).upper()).ratio() for n in c.name]
            c = c.iloc[[int(np.argmax(sims))]]
        codes.append(c.code.iloc[0] if len(c) else f"P{r.code}")
    new["code"] = codes
    p = pd.concat([old, new.drop_duplicates("code")]).sort_values(["code", "report"])
    recs = []
    for code, g in p.groupby("code", sort=False):
        b = g.iloc[0]
        last = g.iloc[-1]
        first_seen, last_seen = b.report, last.report
        state = next((x for x in g.state if isinstance(x, str) and norm_state(x)), None)
        event = censor = None
        if last_seen == final:
            censor = final
        else:
            nxt = next(r for r in reports if r > last_seen)
            ant = last.ant_end if last.ant_end == last.ant_end else None
            done_soon = ant is not None and ant <= nxt + 3 and (last.progress or 0) >= 50
            if (last.progress or 0) >= 85 or done_soon:
                # left the ongoing list between two reports: take the anticipated date if it falls in the gap,
                # otherwise the middle of the gap
                event = int(ant) if ant is not None and last_seen < ant <= nxt else int(round((last_seen + nxt) / 2))
            else:
                censor = last_seen  # dropped with little progress: lost to follow-up, not finished
        recs.append({"code": code, "name": b["name"], "agency": b.agency, "state": state, "cost0": b.cost0,
                     "approved": int(b.approved), "orig_end": int(b.orig_end), "plan": int(b.orig_end - b.approved),
                     "first_seen": int(first_seen), "event": event, "censor": censor,
                     "cost_now": last.cost_ant if last.cost_ant == last.cost_ant else last.cost0})
    return pd.DataFrame(recs), [_months(r) for r in reports]


def hazard_rows(proj, feats):
    """person-month rows: from first sighting to completion or censoring (left-truncated, right-censored)"""
    rows, y, grp = [], [], []
    for i, r in enumerate(proj.itertuples()):
        end = r.event if r.event == r.event and r.event is not None else r.censor
        if end is None or end != end:
            continue
        start = max(r.first_seen, r.approved + 1)
        f = feats[i]
        for m in range(int(start), int(end) + 1):
            e = m - r.approved
            rows.append({**f, "elapsed": float(e), "elapsed_ratio": e / r.plan, "past_plan": float(e - r.plan)})
            y.append(int(r.event == m))
            grp.append(i)
    return rows, np.array(y), np.array(grp)


def _frame(rows, cats):
    import pandas as pd
    X = pd.DataFrame(rows)
    cols = [c for c in HAZARD if c in X.columns]
    X = X[cols]
    for c in CATS:
        X[c] = pd.Categorical(X[c], categories=cats[c])
    return X


# ----------------------------------------------------------------------------- model
PARAMS = dict(tree_method="hist", enable_categorical=True, max_cat_to_onehot=1, n_jobs=4, eval_metric="logloss")


def _xgb():
    import xgboost as xgb
    return xgb


def _hp(rng):
    return dict(max_depth=int(rng.integers(2, 6)), learning_rate=float(10 ** rng.uniform(-1.6, -0.8)),
                n_estimators=int(rng.integers(150, 600)), subsample=float(rng.uniform(0.6, 1.0)),
                colsample_bytree=float(rng.uniform(0.5, 1.0)), min_child_weight=float(10 ** rng.uniform(0.3, 1.6)),
                reg_lambda=float(10 ** rng.uniform(-0.5, 1.5)))


def survival(model, f: dict, cats, start=1, horizon=HORIZON):
    """monthly hazards for one project from month `start` after sanction -> S(t) for t = start..horizon"""
    horizon = max(horizon, int(start + f["duration"] + 60))  # long-running projects first seen late in life
    rows = [{**f, "elapsed": float(e), "elapsed_ratio": e / f["duration"], "past_plan": float(e - f["duration"])}
            for e in range(start, horizon + 1)]
    X = _frame(rows, cats)
    cols = model.get_booster().feature_names if hasattr(model, "get_booster") else model.feature_names
    X = X[cols]
    if hasattr(model, "predict_proba"):
        h = model.predict_proba(X)[:, 1]
    else:
        h = model.predict(_xgb().DMatrix(X, enable_categorical=True))
    return np.cumprod(1 - np.clip(h, 0, 0.999))


def _quantiles(S, start=1):
    """finish-month quantiles from a survival curve"""
    F = 1 - S
    out = []
    for q in (0.1, 0.5, 0.9):
        k = np.searchsorted(F, q)
        out.append(float(start + k) if k < len(F) else float(start + len(F)))
    return out


def _late_prob(S, plan, start=1, slack=12):
    t = int(plan + slack) - start
    return float(S[t]) if 0 <= t < len(S) else (1.0 if t < 0 else float(S[-1]))


def train(n_iter=10, seed=11):
    import pandas as pd
    from sklearn.model_selection import GroupKFold, StratifiedKFold
    from sklearn.metrics import roc_auc_score, brier_score_loss, average_precision_score
    xgb = _xgb()
    t0 = time.time()
    proj, report_months = build_panel()
    feats = [featurise({"name": r.name, "state": r.state, "agency": r.agency, "cost_cr": r.cost0,
                        "duration_months": r.plan}) for r in proj.itertuples()]
    cats = {c: sorted({f[c] for f in feats}) for c in CATS}
    rows, y, grp = hazard_rows(proj, feats)
    X = _frame(rows, cats)
    print(f"{len(proj)} projects, {len(X)} project-months, {int(y.sum())} completions", file=sys.stderr)

    # project-level truth for "more than 12 months late", where the panel settles it
    def late_truth(r):
        d12 = r.orig_end + 12
        if r.event == r.event and r.event is not None:
            return int(r.event > d12)
        return 1 if r.censor >= d12 else None
    truth = np.array([late_truth(r) if late_truth(r) is not None else -1 for r in proj.itertuples()])

    def evaluate(cols, hp, folds):
        """out-of-fold hazard AUC, and P(late) per project conditional on surviving to its first sighting"""
        oof_h = np.zeros(len(y))
        p_late = np.full(len(proj), np.nan)
        for tr_p, te_p in folds:
            tr = np.isin(grp, tr_p)
            m = xgb.XGBClassifier(**PARAMS, **hp)
            m.fit(X.loc[tr, cols], y[tr])
            te = np.isin(grp, te_p)
            oof_h[te] = m.predict_proba(X.loc[te, cols])[:, 1]
            for i in te_p:
                if truth[i] < 0:
                    continue
                r = proj.iloc[i]
                start = max(int(r.first_seen - r.approved), 1)
                f = {k: feats[i][k] for k in PROJECT}
                S = survival(m, f | {"duration": float(r.plan)}, cats, start=start)
                p_late[i] = _late_prob(S, r.plan, start=start)
        k = truth >= 0
        return {"hazard_auc": roc_auc_score(y, oof_h), "late_auc": roc_auc_score(truth[k], p_late[k]),
                "late_brier": brier_score_loss(truth[k], p_late[k]), "late_ap": average_precision_score(truth[k], p_late[k]),
                "p_late": p_late, "oof_h": oof_h, "same_clock": same_clock(oof_h)}

    # discrimination among project-months at the same point of life (deciles of months past the plan):
    # the clock alone scores about 0.5 here, so this isolates what the project features add
    pp = X["past_plan"].values
    edges = np.unique(np.quantile(pp, np.linspace(0, 1, 11)))

    def same_clock(h):
        num = den = 0.0
        for a, b in zip(edges[:-1], edges[1:]):
            kk = (pp >= a) & (pp < b) if b < edges[-1] else (pp >= a)
            if kk.sum() > 200 and 0 < y[kk].sum() < kk.sum():
                num += roc_auc_score(y[kk], h[kk]) * kk.sum()
                den += kk.sum()
        return num / den if den else float("nan")

    groups = np.arange(len(proj))
    folds = list(GroupKFold(5).split(groups, groups=groups))
    rng = np.random.default_rng(seed)
    best = None
    for i in range(n_iter):
        hp = _hp(rng)
        ev = evaluate(list(X.columns), hp, folds)
        score = ev["hazard_auc"] + ev["same_clock"]
        if best is None or score > best[0]:
            best = (score, hp, ev)
        print(f"  search {i + 1}/{n_iter}: hazard AUC {ev['hazard_auc']:.3f}, same-clock {ev['same_clock']:.3f}, late {ev['late_auc']:.3f}", file=sys.stderr)
    _, hp_time, ev = best
    # the yardstick: the same model with the clock and planned period only, nothing about the project
    clock_only = evaluate(CLOCK + ["duration"], hp_time, folds)

    k = truth >= 0
    p_late, t_late = ev["p_late"][k], truth[k]
    bins = np.quantile(p_late, np.linspace(0, 1, 6))
    calib = []
    for a, b in zip(bins[:-1], bins[1:]):
        kk = (p_late >= a) & (p_late <= b)
        calib.append({"predicted": round(float(p_late[kk].mean()), 3), "observed": round(float(t_late[kk].mean()), 3),
                      "n": int(kk.sum())})

    time_model = xgb.XGBClassifier(**PARAMS, **hp_time).fit(X, y)

    # ---- cost: latest sighting per project, anticipated cost > sanctioned by more than 5 %
    Xc = _frame([{k: f[k] for k in PROJECT} for f in feats], cats)
    cost_pct = (proj.cost_now / proj.cost0 - 1).values * 100
    yc = (cost_pct > 5).astype(int)
    skf = list(StratifiedKFold(5, shuffle=True, random_state=seed).split(Xc, yc))
    best_c = None
    for i in range(n_iter):
        hp = _hp(rng)
        oof = np.zeros(len(yc))
        for tr, te in skf:
            m = xgb.XGBClassifier(**PARAMS, **hp).fit(Xc.iloc[tr], yc[tr])
            oof[te] = m.predict_proba(Xc.iloc[te])[:, 1]
        a = roc_auc_score(yc, oof)
        if best_c is None or a > best_c[0]:
            best_c = (a, hp, oof)
    cost_auc, hp_cost, oof_cost = best_c
    cb = np.quantile(oof_cost, np.linspace(0, 1, 6))
    calib_cost = []
    for a, b in zip(cb[:-1], cb[1:]):
        kk = (oof_cost >= a) & (oof_cost <= b)
        calib_cost.append({"predicted": round(float(oof_cost[kk].mean()), 3), "observed": round(float(yc[kk].mean()), 3), "n": int(kk.sum())})
    cost_model = xgb.XGBClassifier(**PARAMS, **hp_cost).fit(Xc, yc)

    MODELS.mkdir(exist_ok=True)
    time_model.get_booster().save_model(MODELS / "time_hazard.json")
    cost_model.get_booster().save_model(MODELS / "cost_overrun.json")

    # typical project: reference values the drivers are measured against
    ref = {}
    for c in PROJECT:
        col = Xc[c]
        ref[c] = str(col.mode().iloc[0]) if c in CATS else (float(np.nanmedian(col)) if col.notna().any() else 0.0)
    pos = cost_pct[cost_pct > 5]
    done = proj[proj.event.notna()]
    meta = {
        "trained": time.strftime("%Y-%m-%d"), "seconds": round(time.time() - t0, 1),
        "source": "MoSPI IPMD Flash Reports (central-sector projects ≥ ₹150 Cr), road agencies only",
        "reports": report_months,
        "n_projects": int(len(proj)), "n_project_months": int(len(X)), "n_completions": int(y.sum()),
        "n_censored": int(proj.event.isna().sum()), "n_late_resolved": int(k.sum()),
        "by_agency": {a: int(v) for a, v in proj.agency.value_counts().items()},
        "features": PROJECT, "labels": LABELS, "categories": cats, "reference": ref,
        "hyperparams": {"time": hp_time, "cost": hp_cost},
        "metrics": {
            "late12_auc": round(ev["late_auc"], 3), "late12_auc_clock_only": round(clock_only["late_auc"], 3),
            "late12_brier": round(ev["late_brier"], 3), "late12_ap": round(ev["late_ap"], 3),
            "late12_rate": round(float(t_late.mean()), 3),
            "hazard_auc": round(ev["hazard_auc"], 3), "hazard_auc_clock_only": round(clock_only["hazard_auc"], 3),
            "hazard_auc_same_clock": round(ev["same_clock"], 3), "hazard_auc_same_clock_clock_only": round(clock_only["same_clock"], 3),
            "cost_auc": round(cost_auc, 3), "cost_ap": round(average_precision_score(yc, oof_cost), 3),
            "cost_rate": round(float(yc.mean()), 3), "cost_brier": round(float(np.mean((oof_cost - yc) ** 2)), 3),
        },
        "calibration": calib, "calibration_cost": calib_cost,
        "observed_delay_completed": {"n": int(len(done)),
                                     "median": float(np.median(done.event - done.orig_end)) if len(done) else None},
        "cost_overrun_when_it_happens": {"median_pct": round(float(np.median(pos)), 1) if len(pos) else 0.0,
                                         "p90_pct": round(float(np.percentile(pos, 90)), 1) if len(pos) else 0.0},
        "by_state": _by_state(proj, feats, yc),
    }
    (MODELS / "meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
    _CACHE.clear()
    # global drivers: average counterfactual effect over a sample of real projects
    sample = [{"name": r.name, "state": r.state, "agency": r.agency, "cost_cr": r.cost0, "duration_months": r.plan}
              for r in proj.sample(min(60, len(proj)), random_state=seed).itertuples()]
    agg: dict[str, list] = {}
    for sp in sample:
        for d in predict(sp)["drivers_all"]:
            agg.setdefault(d["feature"], []).append(abs(d["months"]))
    meta["importance"] = sorted(({"feature": f, "label": LABELS[f], "months": round(float(np.mean(v)), 2)}
                                 for f, v in agg.items()), key=lambda r: -r["months"])
    (MODELS / "meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
    _CACHE.clear()
    print(json.dumps(meta["metrics"], indent=1))
    print("drivers:", [(d["feature"], d["months"]) for d in meta["importance"][:8]])
    return meta


def _by_state(proj, feats, yc):
    out = {}
    for i, r in enumerate(proj.itertuples()):
        st = feats[i]["state"]
        o = out.setdefault(st, {"state": st, "n": 0, "cost5": 0})
        o["n"] += 1
        o["cost5"] += int(yc[i])
    rows = [o | {"cost5": round(o["cost5"] / o["n"], 3)} for o in out.values() if o["n"] >= 10 and o["state"] != "UNKNOWN"]
    return sorted(rows, key=lambda r: -r["n"])


# ----------------------------------------------------------------------------- inference
_CACHE: dict = {}


def _load():
    if not _CACHE:
        xgb = _xgb()
        _CACHE["meta"] = json.loads((MODELS / "meta.json").read_text(encoding="utf-8"))
        for k in ("time_hazard", "cost_overrun"):
            b = xgb.Booster()
            b.load_model(MODELS / f"{k}.json")
            _CACHE[k] = b
    return _CACHE


def available() -> bool:
    return (MODELS / "meta.json").exists() and (MODELS / "time_hazard.json").exists()


def info() -> dict:
    return _load()["meta"]


def _phrase(feat: str, v, inputs: dict | None = None) -> str:
    if feat == "log_cost":
        return f"Sanctioned cost ₹{math.exp(v):,.0f} Cr"
    if feat == "log_cost_per_km":
        return f"₹{math.exp(v):,.1f} Cr per km" if v == v else "Cost per km unknown"
    if feat == "duration":
        return f"Planned period {v:.0f} months"
    if feat == "length_km":
        return f"Length {v:.1f} km" if v == v else "Length not stated"
    if feat == "lanes":
        return f"{v:g} lanes" if v == v else "Lanes not stated"
    if feat == "agency":
        return f"Executed by {v}"
    if feat == "state":
        return f"In {str(v).title()}"
    if feat in ("north_east", "hill_state"):
        return LABELS[feat] if v else f"Not a {LABELS[feat].lower()}"
    lab = WORK[feat][1]
    return lab[0].upper() + lab[1:] if v else f"No {lab}" if not lab.startswith(("one ", "upgrading")) else f"Not {lab}"


def _time_summary(c, f):
    S = survival(c["time_hazard"], f, c["meta"]["categories"])
    q = _quantiles(S)
    return S, q, _late_prob(S, f["duration"])


def _cost_prob(c, f):
    X = _frame([{k: f[k] for k in PROJECT}], c["meta"]["categories"])
    return float(c["cost_overrun"].predict(_xgb().DMatrix(X, enable_categorical=True))[0])


def predict(inputs: dict) -> dict:
    """inputs: name, agency, state, cost_cr, duration_months, length_km?, lanes?, work flags?"""
    c = _load()
    meta = c["meta"]
    f = featurise(inputs)
    S, q, p_late = _time_summary(c, f)
    plan = f["duration"]
    p_cost = _cost_prob(c, f)
    # drivers: swap one input for the typical project's value and see how far the median finish moves
    ref = meta["reference"]
    drivers, cost_drivers = [], []
    med = q[1] - plan
    linked = {"log_cost": ("log_cost_per_km",), "length_km": ("log_cost_per_km",), "state": ("north_east", "hill_state")}
    for feat in PROJECT:
        if feat in ("north_east", "hill_state", "log_cost_per_km"):
            continue  # moved together with state / cost / length
        if feat == "duration":
            continue  # the plan itself: delay is measured against it
        g = dict(f)
        g[feat] = ref[feat] if feat in CATS else (ref[feat] if not (isinstance(f[feat], float) and f[feat] != f[feat]) else f[feat])
        if feat == "state":
            g["north_east"] = float(ref["state"] in NORTH_EAST)
            g["hill_state"] = float(ref["state"] in HILL)
        if feat in ("log_cost", "length_km"):
            L = g["length_km"]
            g["log_cost_per_km"] = g["log_cost"] - math.log(L) if L == L and L else np.nan
        if g == f:
            continue
        _, qg, pg = _time_summary(c, g)
        dm = med - (qg[1] - plan)
        if abs(dm) >= 0.5 or abs(p_late - pg) >= 0.03:
            drivers.append({"feature": feat, "label": LABELS[feat], "text": _phrase(feat, f[feat]),
                            "months": round(dm, 1), "p_late_pts": round((p_late - pg) * 100, 1)})
        pc = _cost_prob(c, g)
        if abs(p_cost - pc) >= 0.02:
            cost_drivers.append({"feature": feat, "label": LABELS[feat], "text": _phrase(feat, f[feat]),
                                 "pts": round((p_cost - pc) * 100, 1)})
    drivers.sort(key=lambda r: -(abs(r["months"]) + abs(r["p_late_pts"]) / 10))
    cost_drivers.sort(key=lambda r: -abs(r["pts"]))
    esc = meta["cost_overrun_when_it_happens"]
    curve = [{"month": int(m), "p_done": round(float(1 - S[m - 1]), 3)} for m in range(3, min(HORIZON, int(q[2]) + 24), 3)]
    return {
        "planned_months": plan,
        "finish_months": {"p10": q[0], "median": q[1], "p90": q[2]},
        "delay_months": {"p10": round(q[0] - plan, 1), "median": round(q[1] - plan, 1), "p90": round(q[2] - plan, 1)},
        "p_delay_over_12m": round(p_late, 3),
        "p_on_time": round(float(1 - S[min(int(plan), HORIZON) - 1]), 3),  # finished by the planned month
        "p_cost_overrun": round(p_cost, 3),
        "expected_cost_overrun_pct": round(p_cost * esc["median_pct"], 1),
        "drivers": drivers[:8], "drivers_all": drivers, "cost_drivers": cost_drivers[:6], "curve": curve,
        "features": {k: (None if isinstance(v, float) and v != v else v) for k, v in f.items()},
        "risk": "High" if p_late >= 0.5 else "Medium" if p_late >= 0.25 else "Low",
    }


# ----------------------------------------------------------------------------- explanations (exact TreeSHAP)
GROUP = {"north_east": "state", "hill_state": "state", "elapsed": "clock", "elapsed_ratio": "clock", "past_plan": "clock"}


def _contribs(booster, X):
    """XGBoost's built-in TreeSHAP: one column per feature and a last column for the base value, in log-odds"""
    return booster.predict(_xgb().DMatrix(X, enable_categorical=True), pred_contribs=True)


def _rows(names, phi, f, top=8):
    agg: dict[str, float] = {}
    for n, v in zip(names, phi):
        agg[GROUP.get(n, n)] = agg.get(GROUP.get(n, n), 0.0) + float(v)
    out = []
    for k, v in agg.items():
        if k == "clock":
            out.append({"feature": "clock", "label": "Months since sanction", "text": "Where in its life the project is", "logodds": round(v, 3)})
        else:
            out.append({"feature": k, "label": LABELS[k], "text": _phrase(k, f[k]), "logodds": round(v, 3)})
    out.sort(key=lambda r: -abs(r["logodds"]))
    rest = out[top:]
    out = out[:top]
    if rest:
        out.append({"feature": "other", "label": "Everything else", "text": f"{len(rest)} smaller inputs together", "logodds": round(sum(r["logodds"] for r in rest), 3)})
    return out


def explain(inputs: dict) -> dict:
    """Why the model says what it says for this project, as exact SHAP values (log-odds; they add up to the prediction).

    cost: the chance that the cost ends more than 5 % over sanction.
    time: the monthly chance of completion, averaged over the 12 months after the planned finish, which decide whether
          the project ends more than a year late. A negative value means a later finish."""
    c = _load()
    meta, f = c["meta"], featurise(inputs)
    cats = meta["categories"]
    b = c["cost_overrun"]
    X = _frame([{k: f[k] for k in PROJECT}], cats)[b.feature_names]
    phi = _contribs(b, X)[0]
    base, total = float(phi[-1]), float(phi.sum())
    cost = {"base_logodds": round(base, 3), "logodds": round(total, 3), "p": round(1 / (1 + math.exp(-total)), 3),
            "base_p": round(1 / (1 + math.exp(-base)), 3), "rows": _rows(b.feature_names, phi[:-1], f)}
    h = c["time_hazard"]
    plan = f["duration"]
    rows = [{**f, "elapsed": float(e), "elapsed_ratio": e / plan, "past_plan": float(e - plan)} for e in range(int(plan), int(plan) + 12)]
    Xt = _frame(rows, cats)[h.feature_names]
    pt = _contribs(h, Xt).mean(axis=0)
    tb, tt = float(pt[-1]), float(pt.sum())
    time_ = {"base_logodds": round(tb, 3), "logodds": round(tt, 3), "p": round(1 / (1 + math.exp(-tt)), 4), "base_p": round(1 / (1 + math.exp(-tb)), 4),
             "rows": _rows(h.feature_names, pt[:-1], f), "window": [int(plan), int(plan) + 11]}
    return {"cost": cost, "time": time_, "method": "TreeSHAP (XGBoost pred_contribs), exact for these tree models"}


def calibration() -> dict:
    """reliability of the out-of-fold predictions saved at training, with Brier score and expected calibration error"""
    m = info()
    out = {}
    for key, bins, brier in (("late12", m.get("calibration") or [], m["metrics"].get("late12_brier")), ("cost", m.get("calibration_cost") or [], m["metrics"].get("cost_brier"))):
        n = sum(b["n"] for b in bins)
        out[key] = {"bins": bins, "n": n, "brier": brier,
                    "ece": round(sum(b["n"] * abs(b["predicted"] - b["observed"]) for b in bins) / n, 3) if n else None,
                    "base_rate": m["metrics"].get("late12_rate" if key == "late12" else "cost_rate")}
    return out


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "train"
    if cmd == "train":
        train()
    else:
        r = predict({"name": "6L of Panipat to Karnal section of NH-44 from km 86 to km 113", "agency": "NHAI",
                     "state": "Haryana", "cost_cr": 1350, "duration_months": 30})
        r.pop("curve")
        print(json.dumps(r, indent=1, ensure_ascii=False))
