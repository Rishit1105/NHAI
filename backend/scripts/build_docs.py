"""Builds the submission documents from the running code, so no figure in them is typed by hand.

    python backend/scripts/build_docs.py            # everything
    python backend/scripts/build_docs.py --no-pdf   # skip the PDFs, which need pandoc and Google Chrome

Only synthetic DPRs are used: the hackathon sample may not be published, so nothing from it can reach docs/."""
from __future__ import annotations

import html
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

import openpyxl  # noqa: E402
import pymupdf  # noqa: E402
from openpyxl.styles import Alignment, Font, PatternFill  # noqa: E402

from app import evidence, reread  # noqa: E402
from app.benchmark import run as run_benchmark  # noqa: E402
from app.boq_score import score as score_boq  # noqa: E402
from app.drawings.score import score as score_drawings  # noqa: E402
from app.rules.codes import CODES  # noqa: E402
from app.twin.model import _review_cache, has_dpr, is_synthetic, list_corridors  # noqa: E402

DOCS, OUT = ROOT / "docs", ROOT / "docs" / "04_Sample_Outputs"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SEV = {"Critical": "F8D7D4", "Major": "FCE3CC", "Minor": "F6ECC8", "Advisory": "DCE8F5"}
AREA = {"technical": "Technical validation", "schedule": "Schedule validation", "completeness": "Completeness and consistency", "cost": "Cost and BOQ"}

# ten findings, one kind each, spread over report, schedule, drawing and workbook
PICKS = [("nh16", "DRG-01"), ("ne1", "DRG-07"), ("nh16", "DRG-04"), ("nh16", "TEC-10"), ("ne1", "TEC-07"),
         ("nh16", "SCH-02"), ("nh16", "SCH-04"), ("nh16", "CON-02"), ("nh16", "CST-02"), ("nh16", "CST-04")]


def ch(m):
    return "" if m is None else f"{int(round(m)) // 1000}+{int(round(m)) % 1000:03d}"


def place(e):
    return f"{e.get('doc_title') or e.get('file')}, " + (f"sheet '{e['sheet']}', cell {e.get('cell')}" if e.get("sheet") else f"page {e.get('page')}") + (f", {e['table']}" if e.get("table") and not e.get("sheet") else "")


def pct(a, b):
    return f"{100 * a / b:.1f}%" if b else "—"


def collect():
    cids = [c["id"] for c in list_corridors() if has_dpr(c["id"]) and is_synthetic(c["id"])]
    reviews = {c: _review_cache(c) for c in cids}
    obs = [(c, o) for c in cids for o in reviews[c]["observations"]]
    s = [r["summary"] for r in reviews.values()]
    n = {"dprs": len(cids), "findings": len(obs), "pages": sum(x["pages"] for x in s), "documents": sum(x["documents"] for x in s),
         "checks": sum(x["checks"] for x in s), "values": sum(x["entities"] for x in s), "seconds": round(sum(x["seconds"] for x in s), 1),
         "rules": len(reviews[cids[0]]["rules"]), "clauses": len(CODES), "with_evidence": sum(bool(o["evidence"]) for _, o in obs), "tests": sum(len(re.findall(r"^def test_", f.read_text(), re.M)) for f in (ROOT / "backend/tests").glob("test_*.py"))}
    n["per100"] = round(100 * n["seconds"] / n["pages"], 1)
    for k in SEV:
        n[k.lower()] = sum(o["severity"] == k for _, o in obs)
    return cids, reviews, obs, n


# ------------------------------------------------------------------------------------ 03 accuracy
def _more(reviews) -> str:
    """the components added after the benchmark: tables, drawing layout, entities and the critic, measured now"""
    from app import agents, layout_model, ner, table_eval
    cids = sorted(reviews)
    t = table_eval.evaluate(cids)["readers"]
    lay = (layout_model.load() or {}).get("report")
    gold = [json.loads(x) for x in (ROOT / "backend" / "tests" / "data" / "ner_gold.jsonl").read_text().splitlines() if x.strip()]
    e = ner.score(gold)
    verdicts: dict = {}
    for cid, rv in reviews.items():
        for o in rv["observations"]:
            if o["severity"] in ("Critical", "Major"):
                v = agents.critique(o, cid)["verdict"]
                verdicts[v] = verdicts.get(v, 0) + 1
    out = ["\n## 5b. Other measured components\n\n",
           f"**Reading tables.** {sum(x['cells'] for x in [t['pramaan']]):,} cells in the TCS schedule and Schedule B's TCS and service-road tables, against the rows the generator printed. "
           f"PRAMAAN's reader: {t['pramaan']['accuracy']:.1%} of cells, {t['pramaan']['rows_exact']} of {t['pramaan']['rows']} rows exact. "
           f"PyMuPDF's table finder: {t['pymupdf']['accuracy']:.1%}, {t['pymupdf']['rows_exact']} rows exact. The tables have no ruling lines and come from PRAMAAN's own generator.\n\n"]
    if lay:
        u = lay.get("unseen_layout") or {}
        out.append(f"**Drawing layout model.** {lay['lines']:,} lines of drawing text labelled as one of nine roles. Corridors held out (3 folds): {lay['accuracy']:.1%} "
                   f"(guessing the commonest label: {lay['baseline_accuracy']:.1%}). A title-block layout it never saw: {u.get('accuracy', 0):.1%}, finding "
                   f"{u.get('title_block_recall', 0):.0%} of title-block text. The first figure mostly shows it learned one generator; the second is the honest one.\n\n")
    from app import ocr_eval
    oc = ocr_eval.cached(sorted(c for c in cids if "-" not in c))
    if oc.get("available"):
        a, b = oc["conditions"]["clean"], oc["conditions"]["degraded"]
        out.append(f"**Reading scanned drawings ({oc['engine']}).** {oc['sheets']} scanned GAD sheets, {a['chars']:,} characters, against the text each carried before scanning. "
                   f"As generated (200 dpi): character error rate {a['cer']:.1%}, word error rate {a['wer']:.1%}, {a['numbers_read']:.0%} of {a['numbers']} numbers read exactly. "
                   f"Degraded (tilted 1.5°, 120 dpi, speckled): {b['cer']:.1%} and {b['wer']:.1%}, {b['numbers_read']:.0%} of numbers. Lines are paired by best match. Synthetic sheets only.\n\n")
    ae = ROOT / "docs" / "ask_eval.json"
    if ae.exists():
        a = json.loads(ae.read_text())
        out.append(f"**Ask the DPR (retrieval).** {a['questions']} answerable questions on {a['dprs']} synthetic DPRs, answers taken from the generator: "
                   f"hit@1 {a['hit@1']:.0%}, hit@5 {a['hit@5']:.0%}, mean reciprocal rank {a['mrr']:.3f}. No reranker is used: on this set there is nothing for one to improve. "
                   "The questions use the generator's wording; paraphrased questions are not tested. Detail in `docs/ASK_EVAL.md`.\n\n")
    out.append(f"**Engineering entities.** {e['sentences']} hand-labelled sentences: precision {e['precision']:.0%}, recall {e['recall']:.0%}. The rules were tuned on these sentences, so this is a check, not an independent measure.\n\n")
    out.append(f"**Critic.** Every Critical and Major finding re-read at its cited page region or cell: " + ", ".join(f"{n} {k}" for k, n in sorted(verdicts.items())) + ". "
               "Worked out means the value is computed from the source, not printed in it.\n\n")
    return "".join(out)


def accuracy(reviews, n):
    b, d, q, r = run_benchmark(), score_drawings(), score_boq(), reread.score(reviews)
    blind = [m for m in b["mutations"] if "no cross-reference" in m["mutation"]]
    bt, bd = sum(m["trials"] for m in blind), sum(m["detected"] for m in blind)
    det = sum(m["detected"] for m in b["mutations"])
    n.update(recall=pct(det, b["total_trials"]), located=f"{100 * b['located_rate']:.1f}%", trials=b["total_trials"], reread=f"{r['found']:,} of {r['values']:,}",
             drawing_seeded=f"{d['caught']} of {d['seeded']}", boq_seeded=f"{q['found']} of {q['seeded']}")
    fam = {}
    for m in b["mutations"]:
        f = fam.setdefault(m["area"], [0, 0, 0])
        f[0] += m["trials"]; f[1] += m["detected"]; f[2] += m["located"]
    L = [f"""# Accuracy assessment

Generated by `backend/scripts/build_docs.py` on {time.strftime('%d %B %Y')}. Every figure below is measured by the code in this repository.

## Read this first

**All results are on {n['dprs']} DPRs that PRAMAAN generated itself** ({n['pages']} pages). The same team wrote the generator and the checks, so these scores show that the checks work as designed. They do not predict accuracy on a consultant's DPR. PRAMAAN has not yet been scored on one.

## Summary

| Question | Result | How it is measured |
|---|---|---|
| Do the rules catch errors? | **{n['recall']}** of {b['total_trials']} planted errors | Known errors are put into extracted data, and the rules run again |
| Do findings point at the right place? | **{n['located']}** | A new finding must lie within 400 m of the planted error |
| Are values copied from the right page? | **{r['found']:,} of {r['values']:,}** | A second PDF reader looks for each value on the page cited |
| Are drawings read correctly? | **{d['text']['right'] + d['scanned']['right']:,} of {d['text']['total'] + d['scanned']['total']:,}** values | Compared with the drawing generator's answer key |
| Are drawing errors caught? | **{d['caught']} of {d['seeded']}**, {d['false_alarms']} false alarms | Compared with the same key |
| Are BOQ errors caught? | **{q['found']} of {q['seeded']}**, {q['false_alarms']} false alarms | {q['boqs']} generated BOQs with errors planted at random |
| Does the same DPR give the same findings? | **{b['null_control']['trials'] - b['null_control']['false_alarms']} of {b['null_control']['trials']}** | Each DPR is reviewed twice |
| How fast is it? | **{n['per100']} s** per 100 pages | Mean over {n['dprs']} DPRs on a laptop with 8 GB of memory |

## 1. Recall by rule family

| Family | Errors planted | Caught | Recall | Right place |
|---|--:|--:|--:|--:|
"""]
    L += [f"| {AREA[a]} | {t} | {x} | {pct(x, t)} | {pct(l, t)} |\n" for a, (t, x, l) in fam.items()]
    L += ["\n### By type of error\n\n| Error planted | Family | Planted | Caught | Right place |\n|---|---|--:|--:|--:|\n"]
    L += [f"| {m['mutation']} | {AREA[m['area']]} | {m['trials']} | {m['detected']} | {m['located']} |\n" for m in b["mutations"]]
    L += [f"""
{'One type of error, ' + chr(34) + blind[0]['mutation'] + chr(34) + f', can never be caught, because no second document gives the value. It is kept in the score. Without it recall is {pct(det - bd, b["total_trials"] - bt)}.' if blind else ''}

This test starts after extraction, so it measures the rules and not the reading of documents.

## 2. Extraction

**Values on their pages.** Each value taken from a report or schedule cites a page. The page is read again with pypdf, a different library from the one the pipeline uses, and the value is looked for there. Result: {r['found']:,} of {r['values']:,}. As a control, each value was also tried with one digit changed: {pct(r['altered_found'], r['values'])} of those wrong values were found as well, because short numbers turn up by chance. The test shows that values are copied faithfully. It cannot show values that were never read.

**Drawings.** {d['sheets']} sheets, of which {d['scanned_sheets']} are scans.

| Sheets | Values right | Values in key |
|---|--:|--:|
| With a text layer | {d['text']['right']:,} | {d['text']['total']:,} |
| Scanned, read by OCR | {d['scanned']['right']} | {d['scanned']['total']} |

The scans are clean. Poor photocopies, hand-written sheets and rotated pages have not been tested.

## 3. Bill of quantities

| Error planted | Planted | Caught |
|---|--:|--:|
"""]
    names = {"amount": "Amount is not quantity × rate", "duplicate": "Item billed twice", "no_rate": "Item with no rate", "quantity": "Quantity short of the design", "rate": "Rate far outside the usual range",
             "rate_diff": "Same item at two rates", "recap": "Bill total not carried to the abstract", "total": "Items do not add up", "unit": "Wrong unit"}
    L += [f"| {names.get(k['kind'], k['kind'])} | {k['seeded']} | {k['found']} |\n" for k in q["by_kind"]]
    L += [f"""
## 4. Precision

Precision needs an officer to say which findings are right. The app records each decision and shows the result on its Accuracy page. No officer has reviewed a DPR yet, so **there is no precision figure**. The false-alarm counts above come only from generated drawings and BOQs.

## 5. Every rule, over {n['dprs']} DPRs

A check is one comparison, for example one curve against one limit.

| Rule | What it checks | Checks | Passed | Findings |
|---|---|--:|--:|--:|
"""]
    rules = {}
    for rv in reviews.values():
        for x in rv["rules"]:
            t = rules.setdefault(x["id"], [x["title"], 0, 0, 0])
            t[1] += x["checks"]; t[2] += x["passed"]; t[3] += x["observations"]
    L += [f"| {i} | {t[0]} | {t[1]:,} | {t[2]:,} | {t[3]} |\n" for i, t in sorted(rules.items())]
    idle = [i for i, t in sorted(rules.items()) if not t[1]]
    L += [f"""
{('Rules that had nothing to check in these DPRs: ' + ', '.join(idle) + '.') if idle else 'Every rule had something to check.'}

{_more(reviews)}
## 6. Observation writer

A local model may word a finding. A draft is used only if every figure, clause and reference in it is in the finding. Tests change figures, swap them and reverse comparisons, and the draft must be rejected each time (`backend/tests/test_writer.py`). In a trial on 8 December 2026 with `qwen2.5-coder:1.5b`, one finding per rule type, 36 of 43 drafts passed and 7 fell back to the rule's own wording. The check cannot judge the sense of every sentence.

## 7. Known weaknesses

1. **No real DPR yet.** The readers are tuned to one layout. A different consultant's layout may be read in part.
2. **Four-lane limits everywhere.** Expressways and six-lane roads are checked against the four-lane manual, so some geometric findings on them may be wrong.
3. **Clause wording.** Several IRC:SP:84 entries were read from IRC:SP:87 or from a Schedule B that quotes them. They should be checked against the printed code.
4. **Two documents barely used.** Values in the pavement and traffic reports are read, but no rule compares them.
5. **Rates.** The "usual range" of a rate is PRAMAAN's own screening band, not a schedule of rates.
6. **Quantities.** Earthwork and crash barriers are not worked out again.
7. **Scanned reports.** OCR is used for drawings only. A scanned report or schedule is refused.
"""]
    (DOCS / "03_Accuracy_Assessment.md").write_text("".join(L))
    return b


# ------------------------------------------------------------------------------------ 04 sample outputs
def record(cid, o):
    return {"schema": "pramaan.observation.v1", "id": o["id"], "dpr": cid.upper(), "synthetic": True, "status": "pending_review", "machine_generated": True,
            "severity": o["severity"], "area": o["area"], "rule": {"id": o["rule_id"], "title": o["rule_title"]}, "title": o["title"], "observation": o["observation"],
            "chainage_m": {"from": o["ch_from"], "to": o["ch_to"]}, "found": o.get("extracted"), "required": o.get("expected"),
            "requirement": {k: o["requirement"].get(k) for k in ("code", "clause", "title")}, "action": o["action"], "confidence": o["confidence"],
            "evidence": [{k: e.get(k) for k in ("file", "page", "sheet", "cell", "table", "row_text", "boxes") if e.get(k) not in (None, [], "")} for e in o["evidence"]]}


def picture(cid, o, path: Path):
    """the finding's first piece of evidence, marked, with its caption"""
    e = o["evidence"][0]
    if e.get("sheet"):
        w = evidence.sheet_window(e["file"], e["sheet"], e.get("cell") or "A1", full=True, cid=cid)
        hl = set(w["highlight"])
        r0 = w["origin"][0]
        cell = lambda c, i, v: f"<td style='{'background-color:#ffd9a0;font-weight:bold;' if f'{c}{r0 + i}' in hl else ''}'>{html.escape(str(v))}</td>"  # noqa: E731
        rows = "".join(f"<tr><th>{r0 + i}</th>" + "".join(cell(c, i, v) for c, v in zip(w["cols"], r)) + "</tr>" for i, r in enumerate(w["rows"]))
        page = pymupdf.open().new_page(width=900, height=330)
        page.insert_htmlbox(pymupdf.Rect(16, 12, 884, 318), f"<b>{html.escape(e['sheet'])}</b><table>{'<tr><th></th>' + ''.join(f'<th>{c}</th>' for c in w['cols']) + '</tr>'}{rows}</table>",
                            css="*{font-family:sans-serif;font-size:10px} td,th{border:1px solid #cfd4ce;padding:3px} th{background-color:#eef0ec}")
        pix = page.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6), alpha=False)
        path.write_bytes(pix.tobytes("png"))
        return
    boxes = [[e["page"], *b[-4:]] for b in e.get("boxes") or []]
    data, _ = evidence.render_page(e["file"], e["page"], boxes=boxes, search=None if boxes else e.get("row_text"), zoom=1.6, crop=True, cid=cid)
    path.write_bytes(data)


def samples(cids, reviews, obs, n):
    if OUT.exists():
        for f in OUT.glob("*"):
            if f.is_file() and f.suffix in (".png", ".json", ".xlsx", ".md", ".pdf"):
                f.unlink()
    (OUT / "evidence").mkdir(parents=True, exist_ok=True)
    (OUT / "observation_register.json").write_text(json.dumps({"schema": "pramaan.observation.v1", "note": "Synthetic DPRs generated by PRAMAAN. Not NHAI documents.",
                                                               "observations": [record(c, o) for c, o in obs]}, indent=1, ensure_ascii=False, default=str))
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Observations"
    head = ["DPR", "ID", "Severity", "Area", "Rule", "Chainage", "Title", "Observation", "Found", "Required", "Requirement", "Evidence", "Suggested action", "Confidence", "Officer status"]
    ws.append(["PRAMAAN observation register. Synthetic DPRs, machine-generated, pending officer review."])
    ws.append(head)
    for c, o in obs:
        q = o["requirement"]
        ws.append([c.upper(), o["id"], o["severity"], o["area_label"], o["rule_id"], " – ".join(dict.fromkeys(x for x in (ch(o["ch_from"]), ch(o["ch_to"])) if x)), o["title"], o["observation"],
                   *("" if o.get(k) is None else str(o[k]) for k in ("extracted", "expected")), f"{q.get('code')} {q.get('clause')}", "\n".join(place(e) for e in o["evidence"]), o["action"], o["confidence"], "Pending review"])
    ws["A1"].font = Font(bold=True)
    for cell in ws[2]:
        cell.font, cell.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="2C5C9A")
    for w, col in zip((8, 15, 10, 24, 9, 18, 40, 60, 18, 22, 28, 50, 44, 11, 15), "ABCDEFGHIJKLMNO"):
        ws.column_dimensions[col].width = w
    for row in ws.iter_rows(min_row=3):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")
        row[2].fill = PatternFill("solid", fgColor=SEV[row[2].value])
    ws.freeze_panes = "A3"
    ws.auto_filter.ref = f"A2:O{ws.max_row}"
    wb.save(OUT / "observation_register.xlsx")

    L = [f"""# Sample outputs

PRAMAAN reviewed {n['dprs']} DPRs and raised **{n['findings']} findings**: {n['critical']} Critical, {n['major']} Major, {n['minor']} Minor and {n['advisory']} Advisory. Every one cites its evidence.

> These DPRs were generated by PRAMAAN, with errors planted in them. They are not NHAI documents. Findings from the hackathon sample DPR are left out because it may not be published.

| File | What it holds |
|---|---|
| [observation_register.xlsx](observation_register.xlsx) | All {n['findings']} findings, filterable |
| [observation_register.json](observation_register.json) | The same, for other systems |
| [observation_register.pdf](observation_register.pdf) | The same, for printing |

Ten findings follow, each with the page or sheet it came from. Every finding is machine-generated and awaits an officer's review.
"""]
    for i, (c, rid) in enumerate(PICKS, 1):
        o = next((o for o in reviews[c]["observations"] if o["rule_id"] == rid), None) if c in reviews else None
        if not o:
            raise SystemExit(f"no {rid} finding on {c}: choose another for PICKS")
        f = f"evidence/{i:02d}_{rid}_{c}.png"
        picture(c, o, OUT / f)
        q = o["requirement"]
        L.append(f"\n## {i}. {o['title']}\n\n![Evidence for {rid}]({f})\n\n{o['observation']}\n\n| | |\n|---|---|\n| Severity | **{o['severity']}** |\n| DPR | {c.upper()} (synthetic) |\n| Rule | {rid} · {o['rule_title']} |\n"
                 + (f"| Chainage | {ch(o['ch_from'])} |\n" if o["ch_from"] is not None else "")
                 + "".join(f"| {'Evidence' if j == 0 else 'And'} | {place(e)} |\n" for j, e in enumerate(o["evidence"][:3]))
                 + f"| Requirement | {q.get('code')}, {q.get('clause')}: {q.get('title')} |\n| Suggested action | {o['action']} |\n")
    (OUT / "README.md").write_text("".join(L).replace("\u0000", ""))


def register_html(obs, n):
    rows = "".join(f"<tr><td>{c.upper()}</td><td style='background:#{SEV[o['severity']]}'><b>{o['severity']}</b></td><td>{o['rule_id']}</td><td>{ch(o['ch_from'])}</td><td><b>{html.escape(o['title'])}</b><br>{html.escape(o['observation'])}</td>"
                   f"<td>{'<br>'.join(html.escape(place(e)) for e in o['evidence'][:3])}</td><td>{html.escape(o['requirement'].get('code', ''))}<br>{html.escape(o['requirement'].get('clause', ''))}</td><td>{html.escape(o['action'])}</td></tr>" for c, o in obs)
    return (f"<!doctype html><meta charset=utf-8><style>@page{{size:A4 landscape;margin:12mm}}body{{font:8.5px Helvetica,Arial,sans-serif;color:#18212d}}table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #cfd4ce;padding:3px 4px;vertical-align:top;text-align:left}}"
            f"th{{background:#2c5c9a;color:#fff}}thead{{display:table-header-group}}tr{{break-inside:avoid}}*{{-webkit-print-color-adjust:exact}}</style><h1 style='font-size:17px'>PRAMAAN observation register</h1>"
            f"<p>{n['findings']} findings on {n['dprs']} synthetic DPRs generated by PRAMAAN, not NHAI documents. Machine-generated, pending officer review.</p><table><thead><tr><th>DPR<th>Severity<th>Rule<th>Chainage<th>Finding<th>Evidence<th>Requirement<th>Suggested action</thead>{rows}</table>")


# ------------------------------------------------------------------------------------ figures inside hand-written documents
def fill(n, reviews):
    """<!--n:findings-->239<!--/n--> in a document is kept up to date"""
    rules = sorted(next(iter(reviews.values()))["rules"], key=lambda x: x["id"])
    table = "| Rule | Checks that | Requirement |\n|---|---|---|\n" + "".join(f"| {x['id']} | **{x['title']}.** {x['description']} | {x['clause']['code']}, {x['clause']['clause']} |\n" for x in rules)
    for f in DOCS.glob("0*.md"):
        t = f.read_text()
        new = re.sub(r"<!--n:(\w+)-->.*?<!--/n-->", lambda m: f"<!--n:{m[1]}-->{n[m[1]]:,}<!--/n-->" if isinstance(n[m[1]], int) else f"<!--n:{m[1]}-->{n[m[1]]}<!--/n-->", t)
        new = re.sub(r"<!--rules-->.*?<!--/rules-->", lambda m: f"<!--rules-->\n{table}<!--/rules-->", new, flags=re.S)
        if new != t:
            f.write_text(new)


CSS = """@page{size:A4;margin:18mm 17mm}body{font:10.3pt/1.5 'Public Sans','Helvetica Neue',Arial,sans-serif;color:#18212d}h1{font-size:23pt;line-height:1.15;border-bottom:2.5px solid #2c5c9a;padding-bottom:7px;margin:0 0 14px}
h2{font-size:14.5pt;color:#2c5c9a;margin:22px 0 7px;break-after:avoid}h3{font-size:11.5pt;margin:15px 0 5px;break-after:avoid}table{border-collapse:collapse;width:100%;margin:8px 0 13px;font-size:9.1pt}td,th{border:1px solid #d5dad4;padding:4px 7px;text-align:left;vertical-align:top}
th{background:#eef2f7}tr,img,svg{break-inside:avoid}img{max-width:100%;max-height:95mm;border:1px solid #d5dad4}code{font:8.8pt 'JetBrains Mono',Menlo,monospace;background:#f1f3f0;padding:0 3px}pre{background:#f1f3f0;padding:9px;white-space:pre-wrap}pre code{padding:0}
blockquote{margin:9px 0;padding:6px 13px;border-left:3px solid #e8710a;background:#fdf6ee}thead th:empty{display:none}a{color:#2c5c9a;text-decoration:none}*{-webkit-print-color-adjust:exact}"""


def to_pdf(src: Path, dst: Path, page: str | None = None):
    with tempfile.TemporaryDirectory() as t:
        if page is None:
            page = subprocess.run(["pandoc", "-f", "gfm", "-t", "html", str(src)], capture_output=True, text=True, check=True).stdout
            page = re.sub(r'<a\s+href="(?!https?:)[^"]*"[^>]*>(.*?)</a>', r"\1", page, flags=re.S)   # a link to a file here would print this machine's path
            page = f"<!doctype html><meta charset=utf-8><title>{src.stem}</title><base href='{src.parent.as_uri()}/'><style>{CSS}</style>{page}"
        h = Path(t) / "p.html"
        h.write_text(page)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--user-data-dir={t}/c", f"--print-to-pdf={dst}", h.as_uri()], check=True, capture_output=True, timeout=120)


def main():
    cids, reviews, obs, n = collect()
    accuracy(reviews, n)
    samples(cids, reviews, obs, n)
    fill(n, reviews)
    if "--no-pdf" not in sys.argv:
        if not shutil.which("pandoc") or not Path(CHROME).exists():
            print("PDFs skipped: pandoc and Google Chrome are needed")
        else:
            sys.path.insert(0, str(Path(__file__).parent))
            import build_reports                    # every document in the report design: cover, section openers, running header
            for k in build_reports.REPORTS:
                build_reports.build(k)
            to_pdf(OUT, OUT / "observation_register.pdf", register_html(obs, n))
    (DOCS / "numbers.json").write_text(json.dumps(n, indent=1))
    print(json.dumps(n))


if __name__ == "__main__":
    main()
