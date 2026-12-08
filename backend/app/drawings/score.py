"""How well drawings are read and checked, against the answer key written with each synthetic package.

The same team wrote the sheets and the reader, so these figures show that the reader works on this layout. They do not
predict how it does on another consultant's drawings.
"""
from __future__ import annotations

import json
from collections import Counter

GAD = {"no": "drawing_no", "rev": "revision", "scale": "scale", "date": "date", "spans": "spans", "overall": "overall", "sid": "structure_id", "skew": "skew",
       "foundation": "foundation", "vc": "clearance"}
TCS = {"no": "drawing_no", "rev": "revision", "scale": "scale", "date": "date", "tcs": "tcs", "paved_width": "paved_width", "median": "median"}


def score() -> dict:
    from .. import dprgen
    from ..twin.model import _review_cache
    right, total, misses, sheets = Counter(), Counter(), [], Counter()
    seeded = caught = raised = 0
    for cid in dprgen.PROFILES:
        review = _review_cache(cid)
        key = json.loads((dprgen.OUT / cid / "drawings_key.json").read_text("utf-8"))
        ex = {w: {s["page"]: s for s in (review["extracted"].get(f"{w}_drawings") or {}).get("sheets", [])} for w in ("gad", "tcs")}
        for t in key["sheets"]:
            g = "scanned" if t.get("scanned") else "text"
            sheets[g] += 1
            s = ex[t["file"]].get(t["page"]) or {"fields": {}, "kind": None, "ch": None}
            pairs = [(k, t.get(k), (s["fields"].get(f) or {}).get("value")) for k, f in (GAD if t["file"] == "gad" else TCS).items()] + [("kind", t["kind"], s["kind"])]
            if t["file"] == "gad":
                pairs.append(("chainage", t["ch"], s["ch"]))
            for k, want, got in pairs:
                if want is None and got is None:
                    continue
                total[g] += 1
                if want == got:
                    right[g] += 1
                else:
                    misses.append({"cid": cid, "drawing": t["no"], "field": k, "is": want, "read": got})
        obs = [o for o in review["observations"] if o["rule_id"].startswith("DRG")]
        # the finding must be by the right rule and point at the right sheet or chainage
        left = list(obs)
        for d in key["defects"]:
            hit = next((o for o in left if o["rule_id"] == d["rule"] and (
                d.get("tcs", "\0") in o["title"] or (d["ch"] is not None and o["ch_from"] is not None and o["ch_from"] - 1 <= d["ch"] <= o["ch_to"] + 1))), None)
            if hit:
                left.remove(hit)
                caught += 1
        seeded += len(key["defects"])
        raised += len(obs)
    return {"sheets": sum(sheets.values()), "scanned_sheets": sheets["scanned"],
            "text": {"right": right["text"], "total": total["text"]}, "scanned": {"right": right["scanned"], "total": total["scanned"]},
            "misses": misses[:50], "seeded": seeded, "caught": caught, "findings": raised, "false_alarms": raised - caught}
