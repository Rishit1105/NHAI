"""Compare two versions of a DPR: what the consultant fixed, left, broke, or changed without being asked.

A finding that disappears is not proof of a fix: the page may have been dropped, or the requirement lowered to suit the
design. So a finding counts as fixed only when its entry is found again in the new version, read and passing.
"""
from __future__ import annotations

import csv
import io
import math
import re
import threading
import time
from collections import defaultdict

from .dprgen import split
from .ingest.chainage import fmt_ch
from .twin.model import _review_cache, has_dpr, is_synthetic, is_upload, package_folder, upload_ids

NEAR = 150.0        # metres a finding may move and still be the same one
LABEL = {"fixed": "Fixed", "moved": "Passes, design unchanged", "changed": "Changed, still wrong", "open": "Not fixed",
         "gone": "Entry gone, check by hand", "unchecked": "Not checked in the new version", "withdrawn": "Not accepted by the officer", "new": "New"}
_lock = threading.Lock()


def _review(cid: str) -> dict:
    with _lock:             # two requests must not generate the same package at once
        return _review_cache(cid)


def versions(cid: str) -> list[dict]:
    out, cid = [], split(cid)[0]
    if has_dpr(cid) and not is_upload(cid):
        out.append({"id": cid, "label": "First submission" if is_synthetic(cid) else "DPR on file"})
    if is_synthetic(cid):
        out.append({"id": f"{cid}-r1", "label": "Revision 1 (synthetic example)"})
    ups = sorted(((package_folder(u).stat().st_mtime, u) for u in upload_ids()), reverse=True)
    return out + [{"id": u, "label": f"Uploaded {time.strftime('%d %b %Y, %H:%M', time.localtime(t))}"} for t, u in ups]


# ------------------------------------------------------------------------------------------------ matching findings
def _shape(s: str) -> str:
    """text with its numbers blanked, so a changed value still matches"""
    return re.sub(r"\s+", " ", re.sub(r"\d[\d,.+/]*", "#", s or "")).strip().lower()


def _words(o: dict) -> tuple:
    return (o["title"], str(o.get("extracted")), str(o.get("expected")))


def _score(a: dict, b: dict) -> float:
    """0 when these cannot be the same finding; higher is a surer match"""
    if a["rule_id"] != b["rule_id"]:
        return 0
    same = _shape(a["title"]) == _shape(b["title"])
    exact = 4.0 * (_words(a) == _words(b))
    if a["ch_from"] is None and b["ch_from"] is None:
        nums = set(re.findall(r"\d[\d,.]*", a["title"])) & set(re.findall(r"\d[\d,.]*", b["title"]))
        return 1 + exact + 0.1 * len(nums) if same else 0
    if a["ch_from"] is None or b["ch_from"] is None:
        return 0
    start, end = abs(a["ch_from"] - b["ch_from"]), abs(a["ch_to"] - b["ch_to"])
    if start > NEAR:
        return 0
    return 1 + exact + same + (1 - start / NEAR) + (end <= NEAR) * 0.5


def match(old: list[dict], new: list[dict]) -> dict[str, dict]:
    pairs = sorted(((s, i, j) for i, a in enumerate(old) for j, b in enumerate(new) if (s := _score(a, b))), key=lambda p: (-p[0], p[1], p[2]))
    out, used = {}, set()
    for _, i, j in pairs:
        if old[i]["id"] not in out and j not in used:
            out[old[i]["id"]] = new[j]
            used.add(j)
    return out


# ------------------------------------------------------------------------------------------------ finding an entry again
def _anchor(row: str) -> str:
    """what names a row, whatever its values: its first chainage, or its words"""
    cells = [c.strip() for c in row.split("|")]
    if len(cells) == 1:
        return _shape(row) if re.search(r"[A-Za-z]{3}", row) else ""
    if m := re.search(r"\d+\+\d{3}", row):
        return m[0]
    names = [c.lower() if re.fullmatch(r"[A-Za-z]+-\d+", c) else _shape(c) for c in cells]
    return "|".join(n for n in names if re.search(r"[a-z]", n))


def _key(e: dict) -> tuple:
    return (e.get("doc"), e.get("table"), _anchor(e.get("row_text") or ""))


def _entries(extracted: dict) -> dict[tuple, list[dict]]:
    """every sourced row of a version"""
    out, seen = defaultdict(list), set()

    def add(e):
        if not (e.get("row_text") and e.get("table")):
            return
        k = (e.get("file"), e.get("page"), e.get("sheet"), e.get("cell"), e["table"], e["row_text"])
        if k not in seen:
            seen.add(k)
            out[_key(e)].append(e)

    def walk(x):
        if isinstance(x, dict):
            if isinstance(x.get("ev"), dict):
                add(x["ev"])
            for k, v in x.items():
                if k != "ev":
                    walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(extracted)
    c = extracted.get("cost_estimate") or {}
    for bill in c.get("boq") or []:          # bill items keep their cells, not a ready-made source
        for it in bill.get("items", []):
            cells = it.get("cells") or {}
            # quantity, rate and amount are part of the row; code and position are not
            add({"doc": "cost_estimate", "doc_title": re.sub(r"\.\w+$", "", c.get("file", "")), "file": c.get("file"), "sheet": bill["sheet"],
                 "cell": ", ".join(cells[k] for k in ("desc", "qty", "rate") if cells.get(k)) or "A1", "table": f"Workbook sheet '{bill['sheet']}'",
                 "row_text": f"{it.get('code')} | {it.get('desc')} | {it.get('unit')} | {it.get('qty')} | {it.get('rate')}"})
    return out


def _bill_key(e: dict) -> tuple | None:
    """a bill finding writes its row its own way; the item's description names it"""
    if e.get("doc") == "cost_estimate" and (m := re.match(r"\s*[\w.]+ \| ([^|]+)", e.get("row_text") or "")):
        return (e.get("sheet"), m[1].strip().lower())
    return None


def _norm(row: str) -> str:
    """a row without its serial number, which shifts when rows are added"""
    return re.sub(r"\s+", " ", re.sub(r"^\s*\d+\s*\|", "", row)).strip()


def _again(e: dict, old: dict, new: dict) -> dict | None:
    """the same entry in the new version. The k-th of several rows with one name is matched to the k-th."""
    k = _key(e)
    was, now = old.get(k, []), new.get(k, [])
    if not now:
        want = _bill_key(e)
        hits = [x for rows in new.values() for x in rows if want and _bill_key(x) == want]
        return hits[0] if len(hits) == 1 else None
    if len(now) == 1 and len(was) <= 1:
        return now[0]
    if len(was) != len(now):
        return None
    i = next((i for i, x in enumerate(was) if x["row_text"] == e.get("row_text")), None)
    return now[i] if i is not None else None


# ------------------------------------------------------------------------------------------------ comparison
def _show(v) -> str:
    return " × ".join(str(x) for x in v) if isinstance(v, list) else str(v)


def _why(status: str, a: dict, b: dict | None, missing: list[str], part: dict | None) -> str:
    if status == "fixed":
        return "The entry is in the new version and now passes this check."
    if status == "moved":
        return "The design figure is unchanged. " + (f"What it is checked against changed instead: {part['before']} became {part['after']}." if part else "It passes because something it is checked against changed.")
    if status == "changed":
        if a["title"] != b["title"]:
            return f"It now reads: {b['title']}."
        return f"It was {_show(a.get('extracted'))} and is now {_show(b.get('extracted'))}, which still fails." if a.get("extracted") != b.get("extracted") else "The requirement changed, but the check still fails."
    if status == "open":
        return "The same finding is in the new version."
    if status == "gone":
        return "The check no longer fails, but the original entry was not found again. It may have been corrected, reworded or removed."
    if status == "unchecked":
        return f"Not submitted or not readable: {', '.join(missing)}." if missing else "This check did not run on the new version."
    return "The officer did not accept this finding, so it is not counted."


def _elsewhere(a: dict, b: dict) -> bool:
    """both alignments are known and neither end of one is within about 5 km of the other's"""
    p, q = ((x.get("alignment_kml") or {}).get("points") or [] for x in (a, b))
    if not p or not q:
        return False
    return all(min(math.hypot(u["lat"] - v["lat"], u["lon"] - v["lon"]) for v in (q[0], q[-1])) > 0.05 for u in (p[0], p[-1]))


def diff(a: dict, b: dict, reviews: dict) -> dict:
    """a and b are reviews, earlier version first"""
    oe, ne = _entries(a["extracted"]), _entries(b["extracted"])
    pair = match(a["observations"], b["observations"])
    ran = {r["id"]: r for r in b["rules"]}
    read = {d["role"] for d in b["package"]["documents"] if not d.get("error") and any((d.get("entities") or {}).values())}
    titles = {e["doc"]: e.get("doc_title") for rows in oe.values() for e in rows}
    items, asked = [], set()
    for o in a["observations"]:
        rv = reviews.get(o["id"]) or {}
        hit = pair.get(o["id"])
        ev = o["evidence"]
        after = [_again(e, oe, ne) for e in ev]
        part, missing, show = None, [], 0
        if rv.get("status") == "rejected":
            status = "withdrawn"
        elif hit:
            status = "open" if _words(o) == _words(hit) else "changed"
        else:
            missing = sorted({titles.get(e["doc"]) or e.get("doc_title") or e["doc"] for e in ev if e.get("doc") and e["doc"] not in read})
            r = ran.get(o["rule_id"])
            if missing or not r or r.get("error"):
                status = "unchecked"
            elif not ev or not after[0] or not r.get("checks"):      # some checks only count what they find
                status = "gone"
            else:
                status = "fixed"
                # a finding may name several rows of one design document; correcting any of them is a fix
                own = [(e, x) for e, x in zip(ev, after) if e.get("doc") == ev[0].get("doc")]
                edited = next((i for i, (e, x) in enumerate(zip(ev, after)) if (e, x) in own and (not x or _norm(e.get("row_text") or "") != _norm(x["row_text"]))), None)
                if edited is not None:
                    show = edited if after[edited] else 0
                elif o["area"] == "technical":
                    part = next(({"before": _norm(e["row_text"]), "after": _norm(x["row_text"])} for e, x in zip(ev[1:], after[1:])
                                 if x and e.get("doc") != ev[0].get("doc") and _norm(e["row_text"]) != _norm(x["row_text"])), None)
                    status = "moved"
        if status != "withdrawn":
            asked |= {_key(e) for e in ev} | {k for e in ev if (k := _bill_key(e))}
        # for a swapped requirement, show the source that did change
        i = next((i for i, x in enumerate(after) if part and x and _norm(x["row_text"]) == part["after"]), show)
        items.append({"id": o["id"], "status": status, "rule_id": o["rule_id"], "title": o["title"], "observation": o["observation"], "action": o["action"],
                      "severity": rv.get("severity") or o["severity"], "ch_from": o["ch_from"], "ch_to": o["ch_to"], "why": _why(status, o, hit, missing, part),
                      "now": hit["title"] if hit else None, "before": ev[i] if ev else None,
                      "after": (hit["evidence"][0] if hit and hit["evidence"] else after[i] if after else None)})
    matched = {x["id"] for x in pair.values()}
    for o in b["observations"]:
        if o["id"] not in matched:
            rv = reviews.get(o["id"]) or {}
            e = o["evidence"][0] if o["evidence"] else None
            back = _again(e, ne, oe) if e else None
            items.append({"id": o["id"], "status": "new", "rule_id": o["rule_id"], "title": o["title"], "observation": o["observation"], "action": o["action"],
                          "severity": rv.get("severity") or o["severity"], "ch_from": o["ch_from"], "ch_to": o["ch_to"], "now": o["title"], "before": back, "after": e,
                          "why": "This is not a finding in the earlier version." if rv.get("status") != "rejected" else "Not in the earlier version. The officer did not accept it."})
    changes = [c for c in _changes(oe, ne, read) if c.pop("key") not in asked]
    n = {k: sum(x["status"] == k for x in items) for k in LABEL}
    return {"items": items, "changes": changes, "unrelated": _elsewhere(a["extracted"], b["extracted"]) or (bool(oe) and bool(ne) and len(set(oe) & set(ne)) < 0.2 * min(len(oe), len(ne))), "counts": n, "asked": len(a["observations"]) - n["withdrawn"], "labels": LABEL}


def _changes(oe: dict, ne: dict, read: set) -> list[dict]:
    """rows whose values differ. A document missing from the new version is reported by the findings, not row by row."""
    out = []
    for k in sorted(set(oe) | set(ne), key=str):
        was, now = oe.get(k, []), ne.get(k, [])
        if k[0] not in read:
            continue
        if len(was) == len(now):
            rows = [(x, y) for x, y in zip(was, now) if _norm(x["row_text"]) != _norm(y["row_text"])]
        else:
            left = [_norm(y["row_text"]) for y in now]
            rows = []
            for x in was:
                t = _norm(x["row_text"])
                if t in left:
                    left.remove(t)
                else:
                    rows.append((x, None))
            gained = [_norm(x["row_text"]) for x in was]
            for y in now:
                t = _norm(y["row_text"])
                if t in gained:
                    gained.remove(t)
                else:
                    rows.append((None, y))
        for x, y in rows:
            e = y or x
            out.append({"key": _bill_key(e) or k, "doc": e["doc"], "doc_title": e.get("doc_title"), "table": k[1], "cost": k[0] == "cost_estimate" or "Cost Abstract" in k[1], "kind": "changed" if x and y else "added" if y else "removed",
                        "before": _norm(x["row_text"]) if x else None, "after": _norm(y["row_text"]) if y else None, "ev_before": x, "ev_after": y})
    return out


def compare(old: str, new: str, reviews: dict) -> dict:
    a, b = _review(old), _review(new)
    names = {x["id"]: x["label"] for c in (old, new) for x in versions(c)}
    info = lambda cid, r: {"id": cid, "label": names.get(cid, cid), "findings": len(r["observations"]), "documents": len(r["package"]["documents"]),  # noqa: E731
                           "synthetic": is_synthetic(cid), "upload": is_upload(cid)}
    d = diff(a, b, reviews)
    # an uploaded package keeps the review it was given, which an older build may have made
    stale = a.get("engine") != b.get("engine")
    return {"old": info(old, a), "new": info(new, b), "stale": stale, **d}


def to_csv(d: dict) -> str:
    """the compliance sheet that goes back to the consultant"""
    def safe(v):
        v = "" if v is None else str(v)
        return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v          # a spreadsheet would run it as a formula

    def src(e):
        return "" if not e else f"{e.get('doc_title') or ''}, " + (f"{e['sheet']}!{e.get('cell') or ''}" if e.get("sheet") else f"page {e.get('page')}")
    f = io.StringIO()
    w = csv.writer(f)
    w.writerow(["No.", "Status", "Severity", "Rule", "Chainage", "Finding", "Action asked", "What happened", "Earlier source", "New source", "Consultant's reply"])
    for i, x in enumerate(d["items"], 1):
        w.writerow([i] + [safe(v) for v in (LABEL[x["status"]], x["severity"], x["rule_id"], fmt_ch(x["ch_from"]) if x["ch_from"] is not None else "", x["title"], x["action"],
                                            x["why"], src(x["before"]), src(x["after"]), "")])
    return "﻿" + f.getvalue()
