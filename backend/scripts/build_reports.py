"""Build the project report and the technical report as designed PDFs.

    python backend/scripts/build_reports.py            # both
    python backend/scripts/build_reports.py project    # one

Sources are Markdown in docs/reports/ (pandoc's Markdown, so ::: fenced divs and raw HTML work). Each report gets a cover
made from the landing page's own 3-D view (docs/img/report/), section openers, a contents page with real page numbers, and
a running header and footer. Needs pandoc and Google Chrome; everything runs on this machine.
"""
from __future__ import annotations

import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
SRC = DOCS / "reports"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
FONTS = ROOT / "frontend" / "node_modules" / "@fontsource-variable" / "dm-sans" / "files"
MONO = ROOT / "frontend" / "public" / "fonts" / "jetbrains-mono-latin.woff2"
TEAM = ["Swayam Panchal", "Rishit Lahoti", "Jeevesh Bodhani", "Shreyas Kale"]
REPO = "github.com/Rishit1105/NHAI"

REPORTS = {
    "project": {"src": "project_report.md", "out": "PRAMAAN_Project_Report.pdf", "kind": "Project report", "cover": "cover-1.jpg",
                "kicker": "Every page read · Every finding proven",
                "lede": "AI-assisted appraisal of highway Detailed Project Reports: every page read, every value traced to its source, every "
                        "finding checked against IRC, MoRTH and the contract schedules, and shown on the road it affects. It runs offline, on NHAI's own servers.",
                "stats": [("56", "rules run on every DPR, each tied to a verified clause"), ("93.1%", "of planted errors caught on synthetic DPRs"),
                          ("1 click", "from any finding to the marked value on its page"), ("0", "outbound connections in offline mode")]},
    "technical": {"src": "technical_report.md", "out": "PRAMAAN_Technical_Report.pdf", "kind": "Technical report", "cover": "cover-2.jpg",
                  "kicker": "Architecture · Methods · Measurements",
                  "lede": "How PRAMAAN reads a DPR package, builds an evidence graph, runs 56 deterministic rules, writes and audits observations, "
                          "models the corridor in 3-D, and fits NHAI's systems: design, algorithms, data model, interfaces, operations and measured results.",
                  "stats": [("380", "automated backend tests, all passing"), ("126+", "documented API endpoints (OpenAPI)"),
                            ("8,216 / 8,216", "table cells read correctly on synthetic tables"), ("0.36%", "OCR character error on clean scans")]},
}

# the other submission documents, in the same design; their Markdown is plain, so each "## Heading" becomes a section opener
STD_STATS = [("56", "rules on every DPR, each tied to a verified clause"), ("93.1%", "of planted errors caught on synthetic DPRs"),
             ("380", "automated backend tests, all passing"), ("0", "outbound connections in offline mode")]
REPORTS.update({
    "concept": {"md": "01_Concept_Note.md", "out": "01_Concept_Note.pdf", "kind": "Concept note", "cover": "cover-1.jpg",
                "kicker": "Deliverable 1 · The problem and the solution",
                "lede": "What PRAMAAN is, the problem it solves for NHAI's DPR appraisal, how it meets each requirement of the problem statement, and where it would be used.",
                "stats": STD_STATS},
    "techdoc": {"md": "02_Technical_Documentation.md", "out": "02_Technical_Documentation.pdf", "kind": "Technical documentation", "cover": "cover-2.jpg",
                "kicker": "Deliverable 4 · How it works",
                "lede": "Architecture, the path from a DPR package to findings, every validation rule, privacy, data, API, installation and limits.",
                "stats": STD_STATS},
    "accuracy": {"md": "03_Accuracy_Assessment.md", "out": "03_Accuracy_Assessment.pdf", "kind": "Accuracy assessment", "cover": "cover-1.jpg",
                 "kicker": "Deliverable 4 · What was measured",
                 "lede": "What was measured, how, and what the figures do not show: recall on planted errors, extraction, BOQ, precision and every rule over nine DPRs.",
                 "stats": STD_STATS},
    "samples": {"md": "04_Sample_Outputs/README.md", "out": "04_Sample_Outputs/Sample_Outputs.pdf", "kind": "Sample outputs", "cover": "cover-2.jpg",
                "kicker": "Deliverable 3 · Findings with their evidence",
                "lede": "Ten findings from synthetic DPRs, one of each kind, each with the marked evidence on its page, the requirement and the action.",
                "stats": STD_STATS, "numbered": False},
    "demo": {"md": "05_Demo_Script.md", "out": "05_Demo_Script.pdf", "kind": "Demo script", "cover": "cover-1.jpg",
             "kicker": "Deliverable 2 · Five minutes, step by step",
             "lede": "The five-minute walk through the working prototype: what to click, what to say, the points for each criterion and the questions to expect.",
             "stats": STD_STATS},
    "adoption": {"md": "07_Adoption_Plan.md", "out": "07_Adoption_Plan.pdf", "kind": "Adoption plan", "cover": "cover-2.jpg",
                 "kicker": "Deliverable 4 · Running it at NHAI",
                 "lede": "How NHAI runs PRAMAAN on its own servers and systems: where it fits in today's work, measured server sizing, rollout, upkeep and honest limits.",
                 "stats": STD_STATS},
})


def plain(md: str, numbered: bool = True) -> str:
    """a plain Markdown document in the report design: the title goes to the cover, each ## section gets an opener"""
    md = re.sub(r"\A\s*# .*\n", "", md)
    k = iter(range(1, 99))

    def op(m):
        t = re.sub(r"^\d+[a-z]?\.\s*", "", m.group(1).strip()) if numbered else m.group(1).strip()
        return f'::: {{.opener data-n="{next(k):02d}" data-sub=""}}\n# {t}\n:::'
    md = re.sub(r"^## (.+)$", op, md, flags=re.M)
    md = re.sub(r'<a\s+href="(?!https?:)[^"]*"[^>]*>(.*?)</a>', r"\1", md)
    return re.sub(r"(?<!!)\[([^\]]+)\]\((?!https?:|mailto:)[^)]*\)", r"\1", md)     # links to files here would not open from a PDF

CSS = r"""
@font-face{font-family:'DM Sans';src:url('FONTS/dm-sans-latin-wght-normal.woff2') format('woff2');font-weight:100 1000}
@font-face{font-family:'JB';src:url('MONO') format('woff2');font-weight:100 800}
@page{size:A4;margin:22mm 17mm 20mm 17mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{font:12pt/1.42 'Times New Roman',Times,serif;color:#1c1917;text-align:justify;hyphens:auto;-webkit-hyphens:auto}
body{margin:0}
p{margin:0 0 6pt}
a{color:#0b6b3a;text-decoration:none}
strong{font-weight:650}
code{font:9.6pt 'JB',monospace;background:#f1efe9;padding:0 3px;border-radius:2px}
pre{text-align:left;font:8.4pt/1.45 'JB',monospace;background:#1c1917;color:#ece8df;padding:10px 12px;border-radius:3px;white-space:pre-wrap;break-inside:avoid;margin:6pt 0 10pt}
pre code{background:none;padding:0;color:inherit}
h1,h2,h3,h4{font-weight:700;letter-spacing:-.015em;break-after:avoid;color:#1c1917}
h2{font-family:'DM Sans',sans-serif;font-size:13.5pt;margin:12pt 0 5pt;padding-left:9pt;border-left:4px solid #0b6b3a;line-height:1.2}
h3{font-family:'DM Sans',sans-serif;font-size:11.5pt;margin:9pt 0 3pt}
h4{font-family:'DM Sans',sans-serif;font-size:10.5pt;margin:7pt 0 2pt;color:#0b6b3a}
ul,ol{margin:0 0 6pt;padding-left:16pt}
li{margin:1pt 0}
table{border-collapse:collapse;width:100%;margin:4pt 0 9pt;font-size:10pt;line-height:1.3;break-inside:auto;text-align:left}
thead{display:table-header-group}
tr{break-inside:avoid}
th{font-family:'DM Sans',sans-serif;font-size:8.6pt;background:#1c1917;color:#f6f4ef;text-align:left;font-weight:600;padding:4.5pt 6pt;vertical-align:bottom}
td{padding:3pt 5pt;border-bottom:1px solid #e3ded3;vertical-align:top}
tbody tr:nth-child(even) td{background:#faf9f6}
td:first-child{font-weight:600}
td{hyphens:auto}
.plain td:first-child{font-weight:400}
blockquote{margin:7pt 0 10pt;padding:7pt 11pt;background:#f6f4ef;border-left:3px solid #f2b705;break-inside:avoid}
blockquote p:last-child{margin:0}
img{max-width:100%}
figure{margin:5pt 0 8pt;break-inside:avoid}
figure img{display:block;width:100%;border:1px solid #d3ccbe}
/* a lone screenshot floats beside the text, so a page never ends in a gap waiting for it */
figure.side{float:right;width:54%;margin:2pt 0 6pt 10pt}

.twocol figure.side{float:none;width:auto;margin:5pt 0 8pt}
figure.side figcaption{font-size:8.6pt;line-height:1.3}
.opener,.layers,.flow,.stats,.timeline,.twocol{clear:both}
.twocol figure img{max-height:none;width:100%}
p,li{orphans:2;widows:2}
figcaption{font-size:9.5pt;text-align:left;color:#57514a;margin-top:4pt}
figcaption b{color:#0b6b3a}
hr{border:0;border-top:1px solid #e3ded3;margin:12pt 0}

/* section opener: asphalt with a lane marking */
.opener{break-before:auto;break-inside:avoid;break-after:avoid;font-family:'DM Sans',sans-serif;text-align:left;background:#1c1917;color:#f6f4ef;padding:12pt 16pt 11pt;margin:14pt 0 10pt;position:relative;border-bottom:4px dashed #f2b705}
.opener .k{font:600 8pt 'JB',monospace;letter-spacing:.16em;text-transform:uppercase;color:#f2b705}
.opener h1{color:#fff;font-size:23pt;line-height:1.02;letter-spacing:-.03em;margin:5pt 0 6pt}
.opener p{color:#d6d0c6;font-size:10pt;line-height:1.45;margin:0;max-width:150mm}
.first{margin-top:0}
.newpage{break-before:page}

/* figures, tiles, callouts */
.stats{font-family:'DM Sans',sans-serif;text-align:left;display:grid;grid-template-columns:repeat(4,1fr);gap:7pt;margin:8pt 0 12pt;break-inside:avoid}
.stats.three{grid-template-columns:repeat(3,1fr)}
.stat{border-left:3px solid #0b6b3a;background:#f6f4ef;padding:7pt 9pt}
.stat b{display:block;font-size:17pt;line-height:1.05;letter-spacing:-.02em}
.stat span{display:block;font-size:7.8pt;color:#57514a;margin-top:3pt;line-height:1.35}
.stat.y{border-left-color:#f2b705}.stat.r{border-left-color:#c0261d}
.note{font-size:11.5pt;background:#f6f4ef;border-left:3px solid #f2b705;padding:7pt 11pt;margin:7pt 0 11pt;break-inside:avoid}
.limit{background:#fdf1ef;border-left:3px solid #c0261d;padding:7pt 11pt;margin:7pt 0 11pt;break-inside:avoid}
.good{background:#eef6f0;border-left:3px solid #0b6b3a;padding:7pt 11pt;margin:7pt 0 11pt;break-inside:avoid}
.note p:last-child,.limit p:last-child,.good p:last-child{margin:0}
.lead{display:block;font-size:12.5pt;line-height:1.45;color:#2b2622;margin-bottom:10pt}
.oneline{display:block;font-size:12.5pt;font-weight:650;line-height:1.4;margin:4pt 0 8pt}
.twocol{display:grid;grid-template-columns:1fr 1fr;gap:10pt;break-inside:avoid}
.pb{break-before:page}

/* diagrams drawn in HTML */
.flow{font-family:'DM Sans',sans-serif;text-align:left;display:flex;align-items:stretch;gap:0;margin:8pt 0 12pt;break-inside:avoid}
.flow>div{flex:1;background:#f6f4ef;border:1px solid #d3ccbe;padding:6pt 7pt;font-size:7.6pt;line-height:1.35;position:relative}
.flow>div b{display:block;font-size:8.4pt;margin-bottom:2pt;color:#1c1917}
.flow>div+div{margin-left:9pt}
.flow>div+div:before{content:'';position:absolute;left:-9pt;top:50%;border:4.5pt solid transparent;border-left:6pt solid #0b6b3a;transform:translateY(-50%)}
.flow>div.dark{background:#1c1917;color:#d6d0c6;border-color:#1c1917}.flow>div.dark b{color:#f2b705}
.layers{font-family:'DM Sans',sans-serif;text-align:left;margin:8pt 0 12pt;font-size:8pt}
.layer{display:grid;grid-template-columns:28mm 1fr;border:1px solid #d3ccbe;margin-top:-1px}
.layer>div:first-child{background:#1c1917;color:#f2b705;font:600 7.4pt 'JB',monospace;letter-spacing:.1em;text-transform:uppercase;padding:6pt 7pt}
.layer>div:last-child{display:flex;flex-wrap:wrap;gap:4pt;padding:5pt 6pt;background:#fbfaf7}
.chip{background:#fff;border:1px solid #d3ccbe;padding:2.5pt 6pt;border-radius:2pt;font-size:7.8pt}
.chip.g{border-color:#0b6b3a;color:#0b6b3a;font-weight:600}
.bar{font-family:'DM Sans',sans-serif;display:grid;grid-template-columns:46mm 1fr 18mm;gap:6pt;align-items:center;font-size:8pt;margin:3pt 0}
.bar .t{height:8pt;background:#ece8df;position:relative}.bar .t i{position:absolute;left:0;top:0;bottom:0;background:#0b6b3a}
.bar .t i.y{background:#f2b705}.bar .t i.r{background:#c0261d}
.bar .v{font-weight:650;text-align:right}
.timeline{font-family:'DM Sans',sans-serif;text-align:left;display:grid;grid-template-columns:repeat(4,1fr);gap:0;margin:8pt 0 12pt;break-inside:avoid}
.timeline>div{border-top:4px solid #0b6b3a;padding:6pt 8pt 0 0;font-size:8pt}
.timeline>div:nth-child(2){border-top-color:#2f8a5a}.timeline>div:nth-child(3){border-top-color:#f2b705}.timeline>div:nth-child(4){border-top-color:#1c1917}
.timeline b{display:block;font-size:9pt}
.timeline span{display:block;font:600 7pt 'JB',monospace;letter-spacing:.12em;color:#57514a;text-transform:uppercase;margin-bottom:2pt}

/* contents */
.toc{margin-top:4pt;font-family:'DM Sans',sans-serif;text-align:left}
.toc a{display:grid;grid-template-columns:12mm 1fr 12mm;align-items:baseline;padding:6pt 0;border-bottom:1px solid #e3ded3;color:#1c1917}
.toc .n{font:600 10pt 'JB',monospace;color:#0b6b3a}
.toc .t b{font-size:11pt;display:block}.toc .t span{font-size:8.2pt;color:#57514a}
.toc .p{text-align:right;font:600 9pt 'JB',monospace}
"""

COVER = """<!doctype html><meta charset=utf-8><style>
@font-face{font-family:'DM Sans';src:url('FONTS/dm-sans-latin-wght-normal.woff2') format('woff2');font-weight:100 1000}
@font-face{font-family:'JB';src:url('MONO') format('woff2');font-weight:100 800}
@page{size:A4;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;width:210mm;height:297mm;font-family:'DM Sans',sans-serif;overflow:hidden}
.img{position:absolute;inset:0 0 auto 0;height:168mm;background:url('IMG') center/cover}
.pills{position:absolute;top:11mm;left:13mm;right:13mm;display:flex;justify-content:space-between}
.pill{background:#1c1917;color:#f6f4ef;font:600 7.4pt 'JB',monospace;letter-spacing:.16em;text-transform:uppercase;padding:5pt 10pt;border-radius:20pt}
.lane{position:absolute;top:168mm;left:0;right:0;height:0;border-top:5px dashed #f2b705;z-index:2}
.band{position:absolute;top:168mm;left:0;right:0;bottom:0;background:#1c1917;color:#f6f4ef;padding:12mm 15mm 11mm}
.k{font:600 8pt 'JB',monospace;letter-spacing:.18em;text-transform:uppercase;color:#f2b705}
h1{font-size:50pt;line-height:.92;letter-spacing:-.045em;margin:5mm 0 0;font-weight:750}
h1 span{display:block;color:#f2b705;font-size:27pt;letter-spacing:-.03em;margin-top:2.5mm;font-weight:650}
.lede{font-size:10.6pt;line-height:1.45;color:#d6d0c6;margin:5mm 0 0;max-width:165mm}
.stats{font-family:'DM Sans',sans-serif;text-align:left;display:grid;grid-template-columns:repeat(4,1fr);margin-top:7mm;border-top:1px solid #3a3530}
.stats div{padding:4mm 4mm 0 0;border-right:1px solid #3a3530;margin-right:4mm}.stats div:last-child{border:0}
.stats b{display:block;font-size:17pt;letter-spacing:-.02em;color:#fff}.stats div:nth-child(2) b{color:#f2b705}
.stats span{display:block;font-size:7.6pt;color:#a8a097;line-height:1.35;margin-top:1.5mm}
.foot{position:absolute;left:15mm;right:15mm;bottom:10mm;display:flex;justify-content:space-between;align-items:flex-end}
.team .k{font-size:7pt;color:#f2b705}.team p{margin:2mm 0 0;font-size:9.4pt;font-weight:600;line-height:1.5;color:#f6f4ef}
.links{text-align:right;font-size:7.8pt;color:#a8a097;line-height:1.6}.links b{color:#f6f4ef;font-weight:600}
.credit{position:absolute;left:4mm;top:162mm;font-size:5.6pt;color:#fff;background:rgba(28,25,23,.55);padding:1pt 4pt}
</style><body><div class=img></div>
<div class=pills><span class=pill>KIND · NHAI Hackathon 8.0</span><span class=pill>DPR appraisal · National Highways</span></div>
<div class=credit>3-D view from the PRAMAAN prototype · Imagery © Esri World Imagery · Elevation: AWS Terrain Tiles · Roads © OpenStreetMap contributors</div>
<div class=lane></div><div class=band><div class=k>KICKER</div><h1>PRAMAAN<span>AI-assisted DPR appraisal and road digital twin</span></h1>
<p class=lede>LEDE</p><div class=stats>STATS</div></div>
<div class=foot><div class=team><div class=k>Team Outliers</div><p>TEAM</p></div><div class=links><b>Source</b> REPO<br><b>Prototype</b> runs offline · docker compose up</div></div></body>"""


def chrome_pdf(page: str, dst: Path, base: Path):
    with tempfile.TemporaryDirectory() as t:
        h = Path(t) / "p.html"
        h.write_text(page.replace("<head>", f"<head><base href='{base.as_uri()}/'>") if "<head>" in page else f"<base href='{base.as_uri()}/'>" + page)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--allow-file-access-from-files", f"--user-data-dir={t}/c",
                        "--virtual-time-budget=8000", f"--print-to-pdf={dst}", h.as_uri()], check=True, capture_output=True, timeout=240)


def fonts(s: str) -> str:
    return s.replace("FONTS/", FONTS.as_uri() + "/").replace("MONO", MONO.as_uri())


def body_html(md: str, toc: dict[str, int] | None) -> tuple[str, list[tuple[str, str, str]]]:
    page = subprocess.run(["pandoc", "-f", "markdown+fenced_divs+pipe_tables+raw_html-implicit_figures", "-t", "html5", "--wrap=none"],
                          input=md, capture_output=True, text=True, check=True).stdout
    # section openers: <div class="opener" data-n="01" data-sub="..."><h1>Title</h1><p>...</p></div>
    # pandoc writes a div that holds a heading as <section id=... class="opener" data-n=.. data-sub=..>
    opener = r'<(?:div|section)[^>]*class="opener[^"]*"[^>]*data-n="([^"]+)"[^>]*data-sub="([^"]*)"[^>]*>'
    sections = re.findall(opener + r'\s*<h1[^>]*>(.*?)</h1>', page, flags=re.S)
    page = re.sub(r'(<(?:div|section)[^>]*class="opener[^"]*"[^>]*data-n="([^"]+)"[^>]*>)', lambda m: m.group(1) + f'<div class="k">Section {m.group(2)}</div>', page)
    rows = "".join(f'<a><span class="n">{n}</span><span class="t"><b>{re.sub("<.*?>", "", t)}</b><span>{html.escape(sub)}</span></span>'
                   f'<span class="p">{(toc or {}).get(n, "")}</span></a>' for n, sub, t in sections)
    page = re.sub(r'<figure>(\s*<img src="[^"]*/app/)', r'<figure class="side">\1', page)   # in-app screenshots sit beside the text
    page = re.sub(r"<colgroup>.*?</colgroup>", "", page, flags=re.S)       # let columns size to their content
    n = iter(range(1, 999))
    page = re.sub(r"<b>Figure(?: \d+)?</b>", lambda m: f"<b>Figure {next(n)}</b>", page)    # number figures in order
    page = page.replace("<p>[[TOC]]</p>", f'<div class="toc">{rows}</div>')
    return f"<!doctype html><html><head><meta charset=utf-8><style>{fonts(CSS)}</style></head><body>{page}</body></html>", sections


def openers(page: pymupdf.Page) -> set[str]:
    """section numbers whose yellow kicker ("SECTION 07") is on this page; body text that says "Section 7" does not count"""
    found = set()
    for b in page.get_text("dict")["blocks"]:
        for line in b.get("lines", []):
            t = "".join(sp["text"] for sp in line["spans"] if sp["color"] == 0xF2B705)
            m = re.match(r"SECTION(\d+)$", re.sub(r"\s", "", t.upper()))
            if m:
                found.add(m.group(1))
    return found


def stamp(pdf: pymupdf.Document, kind: str, sections: list[tuple[str, str, str]], first_body: int) -> dict[str, int]:
    """running header and footer on every page after the cover; returns the page each section starts on"""
    starts, cur = {}, ""
    marks = [(n, html.unescape(re.sub("<.*?>", "", t))) for n, _, t in sections]
    for i in range(first_body, pdf.page_count):
        pg = pdf[i]
        here = openers(pg)
        for n, t in marks:
            if n in here and n not in starts:
                starts[n] = i + 1
                cur = f"{n}  {t}"
        w, h = pg.rect.width, pg.rect.height
        ink, grey, green = (0.11, 0.098, 0.09), (0.42, 0.39, 0.36), (0.043, 0.42, 0.227)
        pg.insert_text((48, 34), "P R A M A A N", fontname="hebo", fontsize=7.2, color=ink)
        pg.insert_text((108, 34), f"·  {kind}", fontname="helv", fontsize=7.2, color=grey)
        if cur:
            tw = pymupdf.get_text_length(cur, fontname="hebo", fontsize=7.2)
            pg.insert_text((w - 48 - tw, 34), cur, fontname="hebo", fontsize=7.2, color=green)
        pg.draw_line((48, 40), (w - 48, 40), color=(0.89, 0.87, 0.83), width=0.6)
        pg.draw_line((48, h - 38), (w - 48, h - 38), color=(0.89, 0.87, 0.83), width=0.6)
        pg.insert_text((48, h - 26), "Team Outliers", fontname="hebo", fontsize=7, color=ink)
        pg.insert_text((100, h - 26), f"·  {', '.join(TEAM)}  ·  {REPO}", fontname="helv", fontsize=7, color=grey)
        num = str(i + 1)
        pg.insert_text((w - 48 - pymupdf.get_text_length(num, fontname="hebo", fontsize=8), h - 26), num, fontname="hebo", fontsize=8, color=ink)
    return starts


def build(key: str):
    r = REPORTS[key]
    base = SRC
    if "md" in r:
        f = DOCS / r["md"]
        base = f.parent
        md = plain(f.read_text("utf-8"), r.get("numbered", True))
    else:
        md = (SRC / r["src"]).read_text("utf-8")
    for tag, f in (("[[TEAM]]", "team.md"), ("[[RULES]]", "rules_table.md")):   # shared pieces, written once
        md = md.replace(tag, (SRC / f).read_text("utf-8"))
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        stats = "".join(f"<div><b>{html.escape(a)}</b><span>{html.escape(b)}</span></div>" for a, b in r["stats"])
        cover = (fonts(COVER).replace("KIND", r["kind"]).replace("KICKER", r["kicker"]).replace("LEDE", html.escape(r["lede"]))
                 .replace("STATS", stats).replace("TEAM", " · ".join(TEAM)).replace("REPO", REPO).replace("IMG", (DOCS / "img" / "report" / r["cover"]).as_uri()))
        chrome_pdf(cover, tmp / "cover.pdf", DOCS)
        page, sections = body_html(md, None)
        chrome_pdf(page, tmp / "body.pdf", base)
        probe = pymupdf.open(tmp / "body.pdf")
        starts = {}
        for i in range(probe.page_count):          # first pass: where each section starts (cover is page 1)
            here = openers(probe[i])
            for n, _, _ in sections:
                if n in here and n not in starts:
                    starts[n] = i + 2
        page, _ = body_html(md, starts)            # second pass: the contents page with page numbers
        chrome_pdf(page, tmp / "body.pdf", base)
        out = pymupdf.open(tmp / "cover.pdf")
        out.insert_pdf(pymupdf.open(tmp / "body.pdf"))
        stamp(out, r["kind"], sections, 1)
        out.set_metadata({"title": f"PRAMAAN · {r['kind']}", "author": "Team Outliers: " + ", ".join(TEAM), "subject": "NHAI Hackathon 8.0", "creator": "PRAMAAN build_reports.py"})
        dst = DOCS / r["out"]
        out.save(dst, garbage=4, deflate=True)
        print(f"{dst.name}: {out.page_count} pages")


if __name__ == "__main__":
    for k in (sys.argv[1:] or list(REPORTS)):
        build(k)
