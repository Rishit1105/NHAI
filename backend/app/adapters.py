"""Files for NHAI's own systems: Datalake/PMIS, eOffice, PM Gati Shakti and Bhoomi Rashi.

PRAMAAN has no connection to any of them and does not know their import formats. Each export is a plain, documented
file in an open format (JSON, GeoJSON, CSV, ZIP), with PRAMAAN's own field names, that an officer can upload or that an
integration team can map once they have that system's specification. Every file carries a manifest saying so.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import time
import zipfile

from . import interop, land, memo
from .screens import ALL_STRUCT, _structures, at

NOTE = "PRAMAAN file export. No live connection to this system; field names are PRAMAAN's own and need mapping to the system's import format."
SYSTEMS = {
    "pmis": {"name": "Datalake / PMIS", "what": "Appraisal status and every finding, for a project monitoring record", "format": "JSON"},
    "eoffice": {"name": "eOffice", "what": "A file bundle: draft noting, the observation memo in Hindi and English, findings, manifest with SHA-256", "format": "ZIP"},
    "gatishakti": {"name": "PM Gati Shakti", "what": "Alignment, structures and findings as map layers (WGS 84)", "format": "GeoJSON"},
    "bhoomirashi": {"name": "Bhoomi Rashi", "what": "Stretches that need extra land, with chainage and coordinates; survey numbers left for the revenue records", "format": "CSV"},
}


def _iso(t=None):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t or time.time()))


def _counts(review: dict, reviews: dict) -> dict:
    sev, st = {}, {}
    for o in review["observations"]:
        rv = reviews.get(o["id"]) or {}
        s = rv.get("severity") or o["severity"]
        sev[s] = sev.get(s, 0) + 1
        k = rv.get("status") or o["status"]
        st[k] = st.get(k, 0) + 1
    return {"by_severity": sev, "by_status": st, "total": len(review["observations"])}


def pmis(cid: str, review: dict, reviews: dict, engine: str, synthetic: bool, corridor: dict | None) -> dict:
    c = _counts(review, reviews)
    pending = c["by_status"].get("pending_review", 0)
    return {"schema": "pramaan.pmis-status.v1", "note": NOTE, "generated_at": _iso(), "synthetic": synthetic,
            "project": {"id": cid, "name": review["package"]["name"], "state": (corridor or {}).get("state"), "mode": (corridor or {}).get("mode"),
                        "lanes": (corridor or {}).get("lanes"), "stage": (corridor or {}).get("stage")},
            "appraisal": {"status": "complete" if not pending and c["total"] else "in review", "findings": c, "engine": engine,
                          "critical_open": sum(1 for o in review["observations"] if (reviews.get(o["id"]) or {}).get("status", o["status"]) in ("pending_review", "accepted", "modified")
                                               and ((reviews.get(o["id"]) or {}).get("severity") or o["severity"]) == "Critical")},
            "observations": interop.export(cid, review, reviews, engine, synthetic)["observations"]}


def noting(review: dict, reviews: dict, synthetic: bool) -> str:
    c = _counts(review, reviews)
    s = c["by_severity"]
    lines = [f"Subject: Appraisal of the DPR, {review['package']['name']}", "",
             f"1. The DPR has been appraised with PRAMAAN. It raised {c['total']} observations: " + ", ".join(f"{s[k]} {k.lower()}" for k in memo.SEV_ORDER if s.get(k)) + ".",
             f"2. {c['total'] - c['by_status'].get('pending_review', 0)} of these have been decided by the reviewing officer; {c['by_status'].get('pending_review', 0)} are pending.",
             "3. The observation memo to the consultant is placed opposite for approval.", "",
             "Submitted for consideration.", "", "(Draft noting prepared by PRAMAAN for the reviewing officer to edit and sign.)"]
    if synthetic:
        lines.insert(0, "SYNTHETIC DPR: not an NHAI document. For demonstration only.\n")
    return "\n".join(lines) + "\n"


def eoffice_zip(cid: str, review: dict, reviews: dict, engine: str, synthetic: bool, officer: str | None) -> bytes:
    files = {
        "01_noting_draft.txt": noting(review, reviews, synthetic).encode(),
        "02_observation_memo_hi_en.html": memo.render(review, reviews, "bi", synthetic, officer).encode(),
        "03_observations.v1.json": json.dumps(interop.export(cid, review, reviews, engine, synthetic), ensure_ascii=False, indent=1).encode(),
    }
    manifest = {"schema": "pramaan.eoffice-bundle.v1", "note": NOTE, "generated_at": _iso(), "dpr": review["package"]["name"], "synthetic": synthetic,
                "files": [{"name": k, "bytes": len(v), "sha256": hashlib.sha256(v).hexdigest()} for k, v in files.items()],
                "how": "Upload the memo (print it to PDF first) and the noting into the eFile; keep this manifest to show the files are unaltered."}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for k, v in files.items():
            z.writestr(k, v)
        z.writestr("manifest.json", json.dumps(manifest, indent=1))
    return buf.getvalue()


def gatishakti(cid: str, review: dict, reviews: dict, points: list[dict], synthetic: bool) -> dict:
    feats = [{"type": "Feature", "geometry": {"type": "LineString", "coordinates": [[round(p["lon"], 6), round(p["lat"], 6)] for p in points]},
              "properties": {"layer": "alignment", "name": review["package"]["name"], "from_ch_m": points[0]["ch"], "to_ch_m": points[-1]["ch"]}}]
    for s in _structures(review, ALL_STRUCT):
        la, lo = at(points, s["ch"])
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(lo, 6), round(la, 6)]},
                      "properties": {"layer": "structure", "kind": s["kind"], "ch_m": s["ch"], "source": "Schedule B of the DPR"}})
    for o in review["observations"]:
        if o.get("ch_from") is None:
            continue
        rv = reviews.get(o["id"]) or {}
        if o.get("ch_to") and o["ch_to"] - o["ch_from"] > 50:
            seg = [p for p in points if o["ch_from"] <= p["ch"] <= o["ch_to"]]
            geom = {"type": "LineString", "coordinates": [[round(p["lon"], 6), round(p["lat"], 6)] for p in seg]} if len(seg) > 1 else None
        else:
            geom = None
        if geom is None:
            la, lo = at(points, o["ch_from"])
            geom = {"type": "Point", "coordinates": [round(lo, 6), round(la, 6)]}
        feats.append({"type": "Feature", "geometry": geom, "properties": {"layer": "finding", "id": o["id"], "rule": o["rule_id"], "title": o["title"],
                      "severity": rv.get("severity") or o["severity"], "status": rv.get("status") or o["status"], "ch_from_m": o["ch_from"], "ch_to_m": o.get("ch_to")}})
    return {"type": "FeatureCollection", "name": f"PRAMAAN_{cid}", "pramaan": {"schema": "pramaan.geo.v1", "note": NOTE, "crs": "WGS 84 (EPSG:4326)",
            "generated_at": _iso(), "synthetic": synthetic, "alignment_source": "OpenStreetMap via OSRM (ODbL)"}, "features": feats}


def bhoomirashi_csv(d: dict, points: list[dict], synthetic: bool) -> str:
    f = io.StringIO()
    w = csv.writer(f)
    w.writerow([NOTE])
    w.writerow(["PRAMAAN estimate of extra land, not a survey. Village and survey numbers must come from the revenue records." + (" SYNTHETIC DPR." if synthetic else "")])
    w.writerow(["From chainage", "To chainage", "From lat", "From lon", "To lat", "To lon", "Land use", "Existing width (m)", "Widest needed (m)",
                "Length short (m)", "Extra land (ha)", "District", "Tehsil", "Village", "Survey numbers"])
    for s in d["stretches"]:
        a = at(points, s["from"]) if points else (None, None)
        b = at(points, s["to"]) if points else (None, None)
        r = lambda v: round(v, 6) if v is not None else ""     # noqa: E731
        w.writerow([land.fmt_ch(s["from"]), land.fmt_ch(s["to"]), r(a[0]), r(a[1]), r(b[0]), r(b[1]), s["use"], s["have"], s["widest"], s["short_m"], s["extra_ha"], "", "", "", ""])
    return "﻿" + f.getvalue()
