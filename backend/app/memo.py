"""The observation memo to the consultant, in English or in Hindi and English side by side.

The memo's frame is translated: headings, labels, severities, the covering paragraph and the signature block. Each finding's
own text, the clause it cites and the values stay exactly as the rule wrote them, in English, and the memo says so. There is no
reliable offline translator for engineering text, and a mistranslated requirement is worse than an untranslated one.
"""
from __future__ import annotations

import html
import time

SEV_ORDER = ("Critical", "Major", "Minor", "Advisory")
HI = {
    "title": "टिप्पणी ज्ञापन", "subject": "विस्तृत परियोजना रिपोर्ट (डीपीआर) पर टिप्पणियाँ",
    "intro": "डीपीआर के मूल्यांकन में निम्नलिखित टिप्पणियाँ पाई गई हैं। सलाहकार से अनुरोध है कि प्रत्येक का समाधान कर अनुपालन विवरण के साथ डीपीआर पुनः प्रस्तुत करें।",
    "note": "प्रत्येक टिप्पणी का विवरण, उद्धृत प्रावधान और मान नियम द्वारा लिखित अंग्रेज़ी में हैं; इनका मशीनी अनुवाद नहीं किया गया है।",
    "Critical": "अति गंभीर", "Major": "गंभीर", "Minor": "मामूली", "Advisory": "परामर्श",
    "where": "स्थान", "in_dpr": "डीपीआर में", "required": "अपेक्षित", "action": "अपेक्षित कार्रवाई", "evidence": "साक्ष्य", "page": "पृष्ठ", "sheet": "शीट",
    "status": "स्थिति", "accepted": "स्वीकृत", "modified": "संशोधित", "pending_review": "लंबित", "date": "दिनांक", "officer": "समीक्षा अधिकारी",
    "signature": "हस्ताक्षर", "project": "परियोजना", "count": "टिप्पणियों की संख्या", "no": "क्र. सं.",
    "synthetic": "कृत्रिम डीपीआर: यह NHAI का दस्तावेज़ नहीं है। यह ज्ञापन केवल प्रदर्शन के लिए है।",
    "draft": "मसौदा: अभी तक किसी अधिकारी ने कोई टिप्पणी तय नहीं की है, इसलिए सभी लंबित टिप्पणियाँ शामिल हैं।",
}
EN = {
    "title": "Observation memo", "subject": "Observations on the Detailed Project Report (DPR)",
    "intro": "The appraisal of the DPR found the observations below. The consultant is requested to address each one and resubmit the DPR with a compliance statement.",
    "note": "", "where": "Location", "in_dpr": "In the DPR", "required": "Required", "action": "Action required", "evidence": "Evidence", "page": "page", "sheet": "sheet",
    "status": "Status", "accepted": "Accepted", "modified": "Accepted, severity changed", "pending_review": "Pending", "date": "Date", "officer": "Reviewing Officer",
    "signature": "Signature", "project": "Project", "count": "Observations", "no": "No.",
    "synthetic": "Synthetic DPR: not an NHAI document. This memo is for demonstration only.",
    "draft": "Draft: no observation has been decided by an officer yet, so every pending observation is included.",
    **{s: s for s in SEV_ORDER},
}


def _e(x) -> str:
    return html.escape("" if x is None else str(x))


def _ch(m) -> str:
    if m is None:
        return ""
    m = float(m)
    return f"{int(m // 1000)}+{int(round(m % 1000)):03d}"


def label(key: str, lang: str) -> str:
    if lang == "bi":
        return f'<span lang="hi">{_e(HI[key])}</span> <span class="en">/ {_e(EN[key])}</span>' if EN.get(key) else f'<span lang="hi">{_e(HI[key])}</span>'
    return _e(EN[key])


def pick(observations: list[dict], reviews: dict) -> tuple[list[dict], bool]:
    """the observations an officer accepted, or every pending one while nothing is decided"""
    st = {o["id"]: (reviews.get(o["id"]) or {}).get("status", "pending_review") for o in observations}
    taken = [{**o, "status": st[o["id"]], "severity": (reviews.get(o["id"]) or {}).get("severity") or o["severity"]} for o in observations if st[o["id"]] in ("accepted", "modified")]
    if taken:
        return taken, False
    return [{**o, "status": "pending_review"} for o in observations if st[o["id"]] == "pending_review"], True


def render(review: dict, reviews: dict, lang: str = "bi", synthetic: bool = False, officer: str | None = None) -> str:
    obs, draft = pick(review["observations"], reviews)
    obs.sort(key=lambda o: (SEV_ORDER.index(o["severity"]) if o["severity"] in SEV_ORDER else 9, o.get("ch_from") or 0))
    L = lambda k: label(k, lang)       # noqa: E731
    name = review["package"].get("name", "DPR")
    rows = []
    for n, o in enumerate(obs, 1):
        ev = (o.get("evidence") or [{}])[0]
        where = f"{_ch(o.get('ch_from'))}{' – ' + _ch(o['ch_to']) if o.get('ch_to') and o.get('ch_to') != o.get('ch_from') else ''}"
        src = f"{_e(ev.get('doc_title') or ev.get('file') or '')}" + (f", {EN['page']} {ev['page']}" if ev.get("page") else f", {EN['sheet']} {_e(ev.get('sheet'))} {_e(ev.get('cell') or '')}" if ev.get("sheet") else "")
        req = o.get("requirement")
        req = req.get("ref") or req.get("title") if isinstance(req, dict) else req
        rows.append(f"""<section class="obs sev-{_e(o['severity'])}">
<div class="head"><span class="no">{n}</span><span class="sev">{L(o['severity']) if o['severity'] in SEV_ORDER else _e(o['severity'])}</span>
<span class="rule">{_e(o['rule_id'])}</span><span class="st">{L(o['status'])}</span></div>
<h3>{_e(o['title'])}</h3><p>{_e(o['observation'])}</p>
<table><tr><th>{L('in_dpr')}</th><td>{_e(o.get('extracted'))}</td><th>{L('required')}</th><td>{_e(o.get('expected'))}{' · ' + _e(req) if req else ''}</td></tr>
<tr><th>{L('where')}</th><td>{where or '—'}</td><th>{L('evidence')}</th><td>{src or '—'}</td></tr>
<tr><th>{L('action')}</th><td colspan="3">{_e(o.get('action'))}</td></tr></table></section>""")
    banner = "".join(f'<p class="flag">{L(k)}</p>' for k, on in (("synthetic", synthetic), ("draft", draft)) if on)
    note = f'<p class="note" lang="hi">{_e(HI["note"])}</p>' if lang == "bi" else ""
    return f"""<!DOCTYPE html><html lang="{'hi' if lang == 'bi' else 'en'}"><head><meta charset="utf-8"><title>{_e(EN['title'])} · {_e(name)}</title>
<style>
body{{font:14px/1.5 -apple-system,"Segoe UI","Noto Sans","Noto Sans Devanagari","Kohinoor Devanagari",sans-serif;color:#1b2125;max-width:880px;margin:32px auto;padding:0 24px}}
h1{{font-size:30px;letter-spacing:-.03em;margin:0}} h2{{font-size:16px;font-weight:600;margin:6px 0 18px}} h3{{font-size:15px;margin:6px 0 4px}}
.en{{color:#5b6266;font-weight:400}} .meta{{display:grid;grid-template-columns:auto 1fr;gap:2px 14px;font-size:13px;border-top:2px solid #1b2125;border-bottom:1px solid #c9c4b8;padding:8px 0;margin-bottom:14px}}
.flag{{background:#fdf0d5;border-left:3px solid #c27c0e;padding:6px 10px;font-size:12.5px;margin:6px 0}} .note{{font-size:12.5px;color:#5b6266}}
.obs{{border-top:1px solid #c9c4b8;padding:12px 0;break-inside:avoid}} .head{{display:flex;gap:10px;align-items:baseline;font-size:12px}}
.no{{font-weight:700;font-size:18px;color:#e2641a}} .sev{{font-weight:700}} .sev-Critical .sev{{color:#b42318}} .sev-Major .sev{{color:#b54708}} .rule{{font-family:ui-monospace,monospace;color:#5b6266}} .st{{margin-left:auto;color:#5b6266}}
table{{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px}} th{{text-align:left;font-weight:600;color:#5b6266;width:15%;vertical-align:top;padding:3px 8px 3px 0}} td{{vertical-align:top;padding:3px 12px 3px 0}}
.sign{{margin-top:40px;display:grid;grid-template-columns:1fr 1fr;gap:24px;font-size:13px}} .sign div{{border-top:1px solid #1b2125;padding-top:6px}}
@media print{{body{{margin:0}} .flag{{-webkit-print-color-adjust:exact;print-color-adjust:exact}}}}
</style></head><body>
<h1>{L('title')}</h1><h2>{L('subject')}</h2>
<div class="meta"><b>{L('project')}</b><span>{_e(name)}</span><b>{L('date')}</b><span>{time.strftime('%d.%m.%Y')}</span><b>{L('count')}</b><span>{len(obs)}</span></div>
{banner}<p>{_e(EN['intro']) if lang == 'en' else f'<span lang="hi">{_e(HI["intro"])}</span><br><span class="en">{_e(EN["intro"])}</span>'}</p>{note}
{''.join(rows)}
<div class="sign"><div>{L('officer')}{(': ' + _e(officer)) if officer else ''}</div><div>{L('signature')} / {L('date')}</div></div>
</body></html>"""


def docx(review: dict, reviews: dict, lang: str = "bi", synthetic: bool = False, officer: str | None = None) -> bytes:
    """the same memo as a Word file, for an eOffice eFile: Hindi set in a Devanagari font, findings verbatim in English"""
    import io as _io

    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml.ns import qn
    from docx.shared import Pt, RGBColor

    obs, draft = pick(review["observations"], reviews)
    obs.sort(key=lambda o: (SEV_ORDER.index(o["severity"]) if o["severity"] in SEV_ORDER else 9, o.get("ch_from") or 0))
    doc = Document()
    st = doc.styles["Normal"]
    st.font.name, st.font.size = "Calibri", Pt(10.5)
    st.element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:cs"), "Nirmala UI")         # Devanagari; Word falls back to any installed Hindi font

    def lab(k: str) -> str:
        return f"{HI[k]} / {EN[k]}" if lang == "bi" and EN.get(k) else (HI[k] if lang == "bi" else EN[k])

    def para(text, size=10.5, bold=False, color=None, align=None):
        p = doc.add_paragraph()
        r = p.add_run(text)
        r.font.size, r.bold = Pt(size), bold
        r._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:cs"), "Nirmala UI")
        if color:
            r.font.color.rgb = RGBColor(*color)
        if align:
            p.alignment = align
        return p

    para(lab("title"), 18, True)
    para(lab("subject"), 11.5, True)
    t = doc.add_table(rows=3, cols=2)
    t.style = "Table Grid"
    for i, (k, v) in enumerate((("project", review["package"].get("name", "DPR")), ("date", time.strftime("%d.%m.%Y")), ("count", str(len(obs))))):
        t.cell(i, 0).text, t.cell(i, 1).text = lab(k), v
    for k, on in (("synthetic", synthetic), ("draft", draft)):
        if on:
            para(lab(k), 9.5, True, (0x9a, 0x5b, 0x0a))
    if lang == "bi":
        para(HI["intro"])
    para(EN["intro"])
    if lang == "bi":
        para(HI["note"], 9, color=(0x5b, 0x62, 0x66))
    for n, o in enumerate(obs, 1):
        sev = lab(o["severity"]) if o["severity"] in SEV_ORDER else o["severity"]
        para(f"{n}.  {sev}  ·  {o['rule_id']}  ·  {lab(o['status'])}", 9.5, True, (0xb4, 0x23, 0x18) if o["severity"] == "Critical" else None)
        para(o["title"], 11, True)
        para(o["observation"])
        req = o.get("requirement")
        req = (req.get("ref") or " ".join(x for x in (req.get("code"), req.get("clause")) if x)) if isinstance(req, dict) else req
        ev = (o.get("evidence") or [{}])[0]
        src = (ev.get("doc_title") or ev.get("file") or "") + (f", {EN['page']} {ev['page']}" if ev.get("page") else f", {EN['sheet']} {ev.get('sheet')} {ev.get('cell') or ''}" if ev.get("sheet") else "")
        where = _ch(o.get("ch_from")) + (f" – {_ch(o['ch_to'])}" if o.get("ch_to") and o.get("ch_to") != o.get("ch_from") else "")
        tb = doc.add_table(rows=4, cols=2)
        tb.style = "Table Grid"
        for i, (k, v) in enumerate((("in_dpr", o.get("extracted")), ("required", f"{o.get('expected') or ''}{' · ' + req if req else ''}"),
                                     ("where", f"{where or '—'}  ·  {lab('evidence')}: {src or '—'}"), ("action", o.get("action")))):
            tb.cell(i, 0).text, tb.cell(i, 1).text = lab(k), "" if v is None else str(v)
    doc.add_paragraph()
    s = doc.add_table(rows=1, cols=2)
    s.cell(0, 0).text = lab("officer") + (f": {officer}" if officer else "")
    s.cell(0, 1).text = f"{lab('signature')} / {lab('date')}"
    for c in s.rows[0].cells:
        c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.LEFT
    buf = _io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
