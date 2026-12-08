"""Drawings for the synthetic DPR packages: general arrangement drawings (GADs) and typical cross sections.

Each structure in Schedule B gets an A3 GAD sheet (elevation, cross section, dimension chain, title block) and each
cross-section type gets a dimensioned sheet. A few sheets carry a deliberate error, and one is a scan with no text layer.
`drawings_key.json` records what every sheet says and which errors were seeded, so reading and checking can be scored.
Uses its own random stream: adding drawings leaves the rest of a package unchanged.
"""
from __future__ import annotations

import json
import random
from pathlib import Path

import pymupdf

W, H = 1191, 842            # A3 landscape
KINDS = {"flyover": ("FLYOVER", "FO"), "major_bridge": ("MAJOR BRIDGE", "MJB"), "minor_bridge": ("MINOR BRIDGE", "MNB"),
         "vup": ("VEHICULAR UNDERPASS", "VUP"), "lvup": ("LIGHT VEHICULAR UNDERPASS", "LVUP"), "pup": ("PEDESTRIAN UNDERPASS", "PUP")}
DEFECTS = ("span", "chainage", "missing", "orphan", "revision", "dim_chain", "tcs_width")
LABELS = [  # two house styles of title block
    {"no": "DRAWING NO.", "title": "TITLE", "rev": "REVISION", "scale": "SCALE", "ch": "CHAINAGE", "sid": "STRUCTURE ID", "date": "DATE", "cons": "CONSULTANT"},
    {"no": "DRG. NO.", "title": "DRAWING TITLE", "rev": "REV.", "scale": "SCALE", "ch": "DESIGN CH.", "sid": "STR. NO.", "date": "DATE", "cons": "DESIGN CONSULTANT"},
]


def _ch(m: float) -> str:
    m = int(round(m))
    return f"{m // 1000}+{m % 1000:03d}"


class Sheet:
    def __init__(self, doc, stamp: str):
        self.p = doc.new_page(width=W, height=H)
        self.p.draw_rect(pymupdf.Rect(20, 20, W - 20, H - 20), width=1.2)
        self.text(320, 815, stamp, 8, (0.7, 0.1, 0.1))

    def text(self, x, y, s, size=9, color=(0, 0, 0), bold=False):
        self.p.insert_text((x, y), str(s), fontsize=size, fontname="hebo" if bold else "helv", color=color)

    def ctext(self, x, y, s, size=9):
        self.text(x - pymupdf.get_text_length(str(s), fontsize=size) / 2, y, s, size)

    def line(self, x0, y0, x1, y1, w=0.7):
        self.p.draw_line((x0, y0), (x1, y1), width=w)

    def rect(self, x0, y0, x1, y1, w=0.8):
        self.p.draw_rect(pymupdf.Rect(x0, y0, x1, y1), width=w)

    def dim(self, x0, x1, y, s, size=8):
        self.line(x0, y, x1, y, 0.4)
        for x in (x0, x1):
            self.line(x, y - 6, x, y + 6, 0.4)
            self.line(x - 3, y + 3, x + 3, y - 3, 0.6)
        self.ctext((x0 + x1) / 2, y - 3, s, size)

    def title_block(self, style: int, v: dict):
        lab, keys = LABELS[style], ["cons", "title", "no", "rev", "scale", "ch", "sid", "date"]
        if style == 0:      # a column at the right: label above its value
            x, y = W - 280, H - 340
            for k in keys:
                self.rect(x, y, W - 20, y + 40)
                self.text(x + 6, y + 12, lab[k], 6.5, (0.35, 0.35, 0.35))
                self.text(x + 6, y + 30, v[k], 8.5 if len(v[k]) < 48 else 7, bold=True)
                y += 40
        else:               # a block of "label : value" cells at the bottom right
            x0, y = W - 620, H - 180
            for i, k in enumerate(keys):
                x = x0 + (i % 2) * 300
                yy = y + (i // 2) * 40
                self.rect(x, yy, x + 300, yy + 40)
                self.text(x + 6, yy + 24, f"{lab[k]} : {v[k]}", 8 if len(v[k]) < 40 else 6.2)


def _gad(doc, d, stamp, style, v, g):
    s = Sheet(doc, stamp)
    s.text(50, 60, f"GENERAL ARRANGEMENT DRAWING OF {v['name']} AT CH {_ch(g['ch'])}", 13, bold=True)
    x0, x1, yd = 90, 860, 190
    n, span = g["n"], g["span"]
    step = (x1 - x0) / n
    s.text(50, 95, "ELEVATION", 9, bold=True)
    s.rect(x0 - 30, yd, x1 + 30, yd + 14, 1.2)
    s.text(x0, yd - 48, f"DECK LEVEL RL {g['rl']:.3f}", 8)
    for i in range(n + 1):
        x = x0 + i * step
        s.rect(x - 4, yd + 14, x + 4, yd + 90)
        s.rect(x - 14, yd + 90, x + 14, yd + 102)
        s.ctext(x, yd + 160, f"{'A' if i in (0, n) else 'P'}{1 if i == 0 else 2 if i == n else i}", 7)
    for i in range(40):     # ground hatching
        s.line(60 + i * 21, yd + 112, 52 + i * 21, yd + 120, 0.4)
    s.line(50, yd + 112, 900, yd + 112, 0.6)
    for i in range(n):
        s.dim(x0 + i * step, x0 + (i + 1) * step, yd + 138, f"{span:.3f}", 7)
    s.dim(x0, x1, yd - 24, f"OVERALL LENGTH = {g['overall']:.3f}")
    s.text(50, 400, "CROSS SECTION", 9, bold=True)
    cx0, cx1 = 120, 420
    s.rect(cx0, 450, cx1, 466, 1.2)
    s.rect(cx0, 438, cx0 + 8, 450)
    s.rect(cx1 - 8, 438, cx1, 450)
    for x in (170, 270, 370):
        s.rect(x - 6, 466, x + 6, 496)
    s.dim(cx0, cx1, 425, f"DECK WIDTH = {g['width']:.3f}")
    y = 560
    for t in [f"SPAN ARRANGEMENT : {n} x {span:.1f} m", f"SKEW ANGLE : {g['skew']:.0f} DEG",
              *([f"VERTICAL CLEARANCE : {g['vc']:.2f} m"] if g.get("vc") else []), f"FOUNDATION TYPE : {g['foundation']}",
              "ALL DIMENSIONS ARE IN METRES UNLESS NOTED OTHERWISE"]:
        s.text(60, y, t, 8.5)
        y += 16
    s.title_block(style, v)


def _tcs(doc, stamp, style, v, t):
    s = Sheet(doc, stamp)
    s.text(50, 60, f"TYPICAL CROSS SECTION {t['tcs']}", 13, bold=True)
    s.text(50, 80, t["desc"].upper(), 9)
    parts = [("PAVED SHOULDER", t["ps"]), ("CARRIAGEWAY", t["cw"]), ("MEDIAN", t["median"]), ("CARRIAGEWAY", t["cw"]), ("PAVED SHOULDER", t["ps"])]
    tot = sum(p[1] for p in parts)
    k, x = 780 / tot, 100
    widths = [max(70, p[1] * k) for p in parts]
    f = 780 / sum(widths)
    for (lab, val), w in zip(parts, widths):
        w *= f
        s.rect(x, 240 if lab != "MEDIAN" else 228, x + w, 262)
        for i in range(int(w // 10)):
            s.line(x + i * 10, 262, x + i * 10 + 8, 254, 0.3)
        s.dim(x, x + w, 300, f"{val:.3f}")
        s.ctext(x + w / 2, 318, lab, 6.5)
        x += w
    s.line(100, 262, 50, 320)
    s.line(x, 262, x + 50, 320)
    s.text(60, 420, "ALL DIMENSIONS ARE IN METRES", 8.5)
    s.title_block(style, v)


def _index(doc, stamp, rows, revised: dict):
    for a in range(0, len(rows), 30):
        s = Sheet(doc, stamp)
        s.text(50, 60, "LIST OF DRAWINGS", 14, bold=True)
        xs, y = [50, 100, 330, 800, 930, 1010], 80
        for r in [("SR.", "DRAWING NO.", "TITLE", "CHAINAGE", "REV")] + [
                (str(a + i + 1), r["no"], r["title"], _ch(r["ch"]) if r.get("ch") is not None else "-", revised.get(r["no"], r["rev"])) for i, r in enumerate(rows[a:a + 30])]:
            for i, c in enumerate(r):
                s.rect(xs[i], y, xs[i + 1], y + 22, 0.5)
                s.text(xs[i] + 5, y + 15, c, 8)
            y += 22


def _scan(doc, i):
    """replace page i with a picture of itself, as a scanned sheet arrives"""
    pix = doc[i].get_pixmap(dpi=200, colorspace=pymupdf.csGRAY)
    doc.delete_page(i)
    doc.new_page(i, width=W, height=H).insert_image(pymupdf.Rect(0, 0, W, H), stream=pix.tobytes("jpeg", jpg_quality=70))


def write_drawings(d, folder: Path, stamp: str) -> dict:
    r = random.Random(f"drg::{d.cid}")
    q = d.p["quality"]
    style = r.randrange(2)
    seeded = [k for k in DEFECTS if r.random() < 1.05 - q]
    if getattr(d, "revised", False):
        seeded = [k for k in seeded if k not in ("tcs_width", "revision")]
    st = []
    for kind, items in (("flyover", d.flyovers), ("major_bridge", d.major), ("minor_bridge", d.new_minor + d.recon_bridges),
                        ("vup", d.vup), ("lvup", d.lvup), ("pup", d.pup)):
        for k, x in enumerate(sorted(items, key=lambda x: x["ch"]), 1):
            n = x.get("n", 1)
            st.append({"kind": kind, "ch": x["ch"], "n": n, "span": x["span"], "overall": n * x["span"], "vc": x.get("vc"), "skew": 0,
                       "width": x.get("rw") or 2 * (d.p["lanes"] * 1.75 + 2.0), "rl": round(60 + r.random() * 120, 3),
                       "foundation": r.choice(["OPEN", "PILE"]), "sid": f"{KINDS[kind][1]}-{k:02d}", "recon": x in d.recon_bridges})
    key = []
    free = [s for s in st if not s["recon"]]
    r.shuffle(free)

    def hit(kind, rule, s, **kw):
        key.append({"defect": kind, "rule": rule, "ch": s["ch"], "sid": s["sid"], **kw})

    if "span" in seeded and free:
        s = free.pop()
        hit("span", "DRG-01", s)
        if s["n"] > 1:
            s["n"] -= 1
        else:
            s["span"] -= 2.0
        s["overall"] = s["n"] * s["span"]
    if "chainage" in seeded and free:
        s = free.pop()
        hit("chainage", "DRG-02", s)
        s["ch"] += r.choice([-120, -60, 60, 120])
    if "missing" in seeded and len(free) > 2:
        s = free.pop()
        hit("missing", "DRG-03", s)
        st.remove(s)
    if "dim_chain" in seeded and free:
        s = free.pop()
        hit("dim_chain", "DRG-06", s)
        s["overall"] += 5.0
    if "orphan" in seeded:
        y = next((y for y in range(1500, d.L - 1000, 370) if all(abs(y - x["ch"]) > 1500 for x in st if x["kind"] in ("minor_bridge", "major_bridge"))), None)
        if y:
            s = {"kind": "minor_bridge", "ch": y, "n": 2, "span": 10.0, "overall": 20.0, "vc": None, "skew": 0, "width": 25.0, "rl": 88.5,
                 "foundation": "OPEN", "sid": "MNB-90", "recon": True}
            st.append(s)
            hit("orphan", "DRG-04", s)
    pre = d.short.replace("-", "")

    def block(no, title, rev, chainage, sid, scale):
        return {"cons": d.p["consultant"], "title": title, "no": no, "rev": rev, "scale": scale, "ch": chainage, "sid": sid, "date": f"{r.randint(1, 28):02d}-0{r.randint(1, 9)}-2025"}

    truth, rows, revised = [], [], {}
    body = pymupdf.open()
    for s in st:
        no, rev, title = f"{pre}/GAD/{s['sid']}", r.choice(["R0", "R1", "R2"]), f"GAD OF {KINDS[s['kind']][0]}"
        v = {**block(no, title, rev, _ch(s["ch"]), s["sid"], "1:200"), "name": KINDS[s["kind"]][0]}
        _gad(body, d, stamp, style, v, s)
        rows.append({"no": no, "title": f"{title} AT CH {_ch(s['ch'])}", "ch": s["ch"], "rev": rev})
        truth.append({"file": "gad", "no": no, "rev": rev, "kind": s["kind"], "ch": s["ch"], "spans": [[s["n"], s["span"]]], "overall": s["overall"],
                      "sid": s["sid"], "vc": s["vc"], "skew": s["skew"], "foundation": s["foundation"], "scale": v["scale"], "date": v["date"]})
    if "revision" in seeded and free:
        s = free.pop()
        row = next(x for x in rows if x["no"].endswith("/" + s["sid"]))
        revised[row["no"]] = f"R{int(row['rev'][1:]) + 1}"
        hit("revision", "DRG-05", s)
    marked = {k["sid"] for k in key}
    clean = [i for i, s in enumerate(st) if s["sid"] not in marked]
    if clean:
        i = r.choice(clean)
        _scan(body, i)
        truth[i]["scanned"] = True
    gad = pymupdf.open()
    _index(gad, stamp, rows, revised)
    off = gad.page_count
    gad.insert_pdf(body)
    for i, t in enumerate(truth):
        t["page"] = off + i + 1
    gad.save(folder / f"GAD Drawings ({d.short}) SYNTHETIC.pdf", deflate=True, garbage=3)

    tcs = pymupdf.open()
    types = sorted({t["tcs"] for t in d.tcs})
    comparable = [t for t in types if t in ("TCS-1", "TCS-2", "TCS-7B", "TCS-10")]
    bad = r.choice(comparable) if "tcs_width" in seeded and comparable else None
    for k, t in enumerate(types, 1):
        x = {"tcs": t, "desc": next(a["desc"] for a in d.tcs if a["tcs"] == t), "median": float(d.median), "cw": d.p["lanes"] / 2 * 3.5,
             "ps": 3.0 if t == "TCS-7B" else 2.0}
        if t == bad:
            x["ps"] -= 0.5
            key.append({"defect": "tcs_width", "rule": "DRG-07", "tcs": t, "ch": None})
        no, rev = f"{pre}/TCS/{k:02d}", "R0"
        v = block(no, f"TYPICAL CROSS SECTION {t}", rev, "-", t, "NTS")
        _tcs(tcs, stamp, style, v, x)
        truth.append({"file": "tcs", "no": no, "rev": rev, "kind": "tcs", "tcs": t, "paved_width": 2 * (x["cw"] + x["ps"]), "median": x["median"], "page": k,
                      "scale": v["scale"], "date": v["date"]})
    tcs.save(folder / f"TCS Drawings ({d.short}) SYNTHETIC.pdf", deflate=True, garbage=3)
    out = {"style": style, "defects": key, "sheets": truth}
    (folder / "drawings_key.json").write_text(json.dumps(out, indent=1), "utf-8")
    return out
