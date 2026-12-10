"""Proof-check triage: which structures of a DPR fall in scope for independent design verification.

NHAI announced (reported Nov 2026, effective December 2026) that designs of critical bridges are verified
independently, by IITs and similar institutes, before construction. The criteria as reported: any span of 40 m
or more, or a design discharge of 3,000 m³/s or more. Both thresholds are kept here as named values so an
office can change them when the circular itself is in hand.

PRAMAAN reads spans from Schedule B's structure lists. Discharge is not in the schedules, so a structure is
marked "discharge not stated" rather than cleared.
"""
from __future__ import annotations

SPAN_M = 40.0
DISCHARGE = 3000.0
SOURCE = ("NHAI: independent design verification of critical bridges by IITs, effective December 2026 "
          "(as reported by Swarajya, Nov 2026; circular not on file)")
BRIDGES = {"major_bridge", "minor_bridge", "flyover", "rob", "vup", "lvup", "pup"}


def triage(structures: list[dict]) -> dict:
    rows = []
    for s in structures:
        if s.get("kind") not in BRIDGES:
            continue
        spans = [float(L) for _, L in (s.get("spans") or []) if L]
        longest = max(spans) if spans else None
        q = s.get("discharge")
        why = []
        if longest is not None and longest >= SPAN_M:
            why.append(f"span {longest:g} m ≥ {SPAN_M:g} m")
        if q is not None and q >= DISCHARGE:
            why.append(f"discharge {q:g} m³/s ≥ {DISCHARGE:g} m³/s")
        if why:
            status = "in_scope"
        elif longest is None:
            status = "unknown"
        elif s["kind"] in ("major_bridge", "minor_bridge") and q is None:
            status = "check_discharge"
        else:
            status = "out_of_scope"
        rows.append({"id": s["id"], "kind": s["kind"], "label": s.get("label"), "ch": s.get("ch"), "spans": s.get("spans") or [],
                     "longest": longest, "length": s.get("length"), "discharge": q, "status": status, "why": why,
                     "source": s.get("source")})
    order = {"in_scope": 0, "check_discharge": 1, "unknown": 2, "out_of_scope": 3}
    rows.sort(key=lambda r: (order[r["status"]], -(r["longest"] or 0)))
    count = {k: sum(1 for r in rows if r["status"] == k) for k in order}
    return {"criteria": {"span_m": SPAN_M, "discharge_m3s": DISCHARGE, "source": SOURCE}, "structures": rows, "count": count}
