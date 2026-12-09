"""A knowledge graph of the appraisal: codes, their clauses, the rules that rely on them, the documents those rules read,
and the DPRs where they found something. Built from what is already here; nothing is inferred.

Nodes: code (e.g. IRC:SP:84-2019), clause, rule, area, document type, DPR.
Edges: clause -> code (part of), rule -> clause (relies on), rule -> area (checks), rule -> document type (read, from the evidence
of its findings), rule -> DPR (found, weighted by the number of findings), finding clause -> rule when a finding cites a clause
other than its rule's own.
"""
from __future__ import annotations

from collections import Counter


def build(rules, codes: dict, reviewed: list[dict], doc_labels: dict) -> dict:
    nodes: dict[str, dict] = {}
    edges: Counter = Counter()

    def node(nid, kind, label, **kw):
        nodes.setdefault(nid, {"id": nid, "kind": kind, "label": label, **kw})
        return nid

    def clause_node(key, c):
        code = node(f"code:{c['code']}", "code", c["code"])
        cl = node(f"clause:{key}", "clause", f"{c['code']} {c.get('clause') or ''}".strip(), title=c.get("title"), text=c.get("text"))
        edges[(cl, code, "part of")] += 1
        return cl

    for r in rules:
        rn = node(f"rule:{r.id}", "rule", r.id, title=r.title, area=r.area)
        edges[(rn, node(f"area:{r.area}", "area", r.area), "checks")] += 1
        if r.clause in codes:
            edges[(rn, clause_node(r.clause, codes[r.clause]), "relies on")] += 1
    for d in reviewed:
        dn = node(f"dpr:{d['cid']}", "dpr", d["name"], synthetic=d.get("synthetic"))
        for o in d["observations"]:
            rn = f"rule:{o['rule_id']}"
            if rn not in nodes:
                continue
            edges[(rn, dn, "found in")] += 1
            req = o.get("requirement") or {}
            if isinstance(req, dict) and req.get("id") and req["id"] in codes and req["id"] != next((r.clause for r in rules if r.id == o["rule_id"]), None):
                edges[(rn, clause_node(req["id"], codes[req["id"]]), "cites")] += 1
            for ev in o.get("evidence") or []:
                if ev.get("doc"):
                    edges[(rn, node(f"doc:{ev['doc']}", "document", doc_labels.get(ev["doc"], ev["doc"])), "reads")] += 1
    for n in nodes.values():
        n["degree"] = sum(w for (a, b, _), w in edges.items() if n["id"] in (a, b))
    return {"nodes": list(nodes.values()), "edges": [{"from": a, "to": b, "rel": rel, "weight": w} for (a, b, rel), w in edges.items()],
            "counts": dict(Counter(n["kind"] for n in nodes.values()))}


def neighbours(g: dict, nid: str) -> dict:
    """everything one step from a node, grouped by relation"""
    out: dict[str, list] = {}
    label = {n["id"]: n for n in g["nodes"]}
    for e in g["edges"]:
        if e["from"] == nid:
            out.setdefault(e["rel"], []).append({**label[e["to"]], "weight": e["weight"]})
        elif e["to"] == nid:
            out.setdefault(f"← {e['rel']}", []).append({**label[e["from"]], "weight": e["weight"]})
    return out
