"""How well Ask the DPR finds answers: an evaluation on the synthetic DPRs, whose true values are known.

The questions and their answers come from the DPR generator (dprgen.Design), not from what PRAMAAN extracted, so the test does
not grade the reader against itself. An answer counts as found when the expected number is in one of the top k rows returned.
Questions the DPR cannot answer check the other half: that Ask refuses instead of returning a confident wrong row.
Seeded defects can make a DPR disagree with itself (a key-features table that miscounts structures); such a question still
counts as found if any top row carries the true value, which is the row an officer needs.
"""
from __future__ import annotations

import re
import time

K = (1, 3, 5)
UNANSWERABLE = ["What is the toll rate for a truck?", "Who is the contractor's bank guarantor?", "When was the concession agreement signed?",
                "What is the rainfall in July?", "How many street dogs are on the corridor?"]


def _nums(v: float) -> set[str]:
    """ways a value may be written: 29, 29.0, 5.5, 120, 33.6 km as 33.6 / 33.60 / 33,600"""
    out = {f"{v:g}"}
    if float(v).is_integer():
        out |= {str(int(v)), f"{v:.1f}", f"{int(v):,}"}
    else:
        out |= {f"{v:.1f}", f"{v:.2f}", f"{v:.3f}"}
    return out


def questions(cid: str) -> list[dict]:
    from . import dprgen
    d = dprgen.Design(cid)
    qs = []
    for what, n in (("vehicular underpasses", len(d.vup)), ("light vehicular underpasses", len(d.lvup)), ("pedestrian underpasses", len(d.pup)),
                    ("flyovers", len(d.flyovers)), ("major bridges", len(d.major))):
        if n:
            qs.append({"q": f"How many {what} are proposed?", "gold": float(n), "kind": "count"})
    qs.append({"q": "What is the design speed?", "gold": float(d.V), "kind": "value"})
    if d.vup:
        qs.append({"q": "What is the vertical clearance at a vehicular underpass?", "gold": float(d.vup[0]["vc"]), "kind": "value"})
    if d.flyovers:
        f = d.flyovers[0]
        from .ingest.chainage import fmt_ch
        qs.append({"q": f"How many spans does the flyover at {fmt_ch(f['ch'])} have?", "gold": float(f["n"]), "kind": "value"})
    return qs


def _row_text(a: dict) -> str:
    return " | ".join([a.get("head") or ""] + [str(c) for c in a.get("cells") or []] + [a.get("evidence", {}).get("row_text") or ""])


def _has(text: str, gold: float) -> bool:
    toks = set(re.findall(r"\d[\d,]*(?:\.\d+)?", text))
    return bool(toks & _nums(gold)) or any(_close(t, gold) for t in toks)


def _close(t: str, gold: float) -> bool:
    try:
        return abs(float(t.replace(",", "")) - gold) < 1e-6
    except ValueError:
        return False


def evaluate(cids: list[str]) -> dict:
    from . import ask
    from .twin.model import _review_cache
    t0 = time.time()
    rows, refusals = [], []
    for cid in cids:
        r = _review_cache(cid)
        for q in questions(cid):
            a = ask.ask(cid, q["q"], r)
            ans = a.get("answers") or []
            rank = next((i + 1 for i, x in enumerate(ans) if _has(_row_text(x), q["gold"])), None)
            rows.append({"cid": cid, **q, "rank": rank, "found": bool(a.get("found")), "top": _row_text(ans[0])[:140] if ans else None})
        for q in UNANSWERABLE:
            a = ask.ask(cid, q, r)
            refusals.append({"cid": cid, "q": q, "refused": not a.get("found"), "top": _row_text((a.get("answers") or [{}])[0])[:140] if a.get("answers") else None})
    n = len(rows)
    hit = {f"hit@{k}": round(sum(1 for x in rows if x["rank"] and x["rank"] <= k) / n, 3) if n else None for k in K}
    mrr = round(sum(1 / x["rank"] for x in rows if x["rank"]) / n, 3) if n else None
    by_kind = {}
    for kind in sorted({x["kind"] for x in rows}):
        xs = [x for x in rows if x["kind"] == kind]
        by_kind[kind] = {"n": len(xs), "hit@3": round(sum(1 for x in xs if x["rank"] and x["rank"] <= 3) / len(xs), 3)}
    return {"dprs": len(cids), "questions": n, **hit, "mrr": mrr, "by_kind": by_kind,
            "refusal_rate": round(sum(x["refused"] for x in refusals) / len(refusals), 3) if refusals else None, "unanswerable": len(refusals),
            "misses": [x for x in rows if not x["rank"] or x["rank"] > 3][:20], "wrongly_answered": [x for x in refusals if not x["refused"]][:10],
            "seconds": round(time.time() - t0, 1), "method": "Questions and true values from the DPR generator; found = true value in a top-k row"}
