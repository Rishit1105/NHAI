"""Build corridor geometry for the digital twin.

* NH-753B: authentic design alignment (KMZ chainage labels) + design vertical profile (VCR PVIs).
* Other corridors: real road geometry from OpenStreetMap via the public OSRM router, validated by the
  share of route distance whose OSM `ref` matches the target highway.
Elevation for terrain is sampled from AWS Terrarium elevation tiles (public, no key).
Output: backend/data/corridors/<id>.json
"""
from __future__ import annotations

import io
import json
import math
import sys
import time
from pathlib import Path

import requests
import urllib3.util.connection

# some networks accept IPv6 lookups but never answer on IPv6, which hangs the connect; tiles are fetched over IPv4
urllib3.util.connection.HAS_IPV6 = False
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.extract.reports import extract_alignment, extract_curve_report  # noqa: E402

OUT = ROOT / "data" / "corridors"
OUT.mkdir(parents=True, exist_ok=True)
TILE_CACHE = ROOT / "data" / "cache" / "terrarium"
TILE_CACHE.mkdir(parents=True, exist_ok=True)
UA = {"User-Agent": "pramaan-dpr-twin/0.1 (research prototype)"}

CORRIDORS = [
    {"id": "nh753b", "name": "NH-753B (sample DPR)", "ref": "NH753B", "state": "Gujarat", "lanes": "2L → 4L + PS",
     "mode": "HAM", "stage": "DPR appraisal", "source": "design"},
    {"id": "ne1", "name": "NE-1 Ahmedabad – Vadodara Expressway", "ref": "NE1", "state": "Gujarat", "lanes": "4L/6L expressway",
     "mode": "—", "stage": "Widening (simulated)", "source": "osrm", "via": [(72.6526, 23.0040), (72.98, 22.62), (73.1460, 22.3600)]},
    {"id": "nh275", "name": "NH-275 Bengaluru – Mysuru Expressway", "ref": "NH275", "state": "Karnataka", "lanes": "6L + 2×2L service",
     "mode": "HAM", "stage": "Construction (simulated)", "source": "osrm", "via": [(77.4630, 12.8900), (77.18, 12.72), (76.70, 12.34)]},
    {"id": "ne3", "name": "NE-3 Delhi – Meerut Expressway", "ref": "NE3", "state": "Delhi / Uttar Pradesh", "lanes": "6L/14L",
     "mode": "EPC/HAM", "stage": "Construction (simulated)", "source": "osrm", "via": [(77.2560, 28.5870), (77.4500, 28.6500), (77.6350, 28.9300)]},
    {"id": "ne2", "name": "NE-II Eastern Peripheral Expressway (Kundli – Dasna)", "ref": "NE2", "state": "Haryana / Uttar Pradesh", "lanes": "6L access-controlled",
     "mode": "EPC", "stage": "Construction (simulated)", "source": "osrm", "via": [(77.1300, 28.8780), (77.5200, 28.6200)]},
    {"id": "nh44", "name": "NH-44 Panipat – Karnal", "ref": "NH44", "state": "Haryana", "lanes": "6L + service roads",
     "mode": "BOT", "stage": "Capacity augmentation (simulated)", "source": "osrm", "via": [(76.9700, 29.3800), (76.9850, 29.6900)]},
    {"id": "ne4", "name": "NE-4 Delhi – Mumbai Expressway (Sohna – Dausa)", "ref": "NE4", "state": "Haryana / Rajasthan", "lanes": "8L expressway",
     "mode": "EPC", "stage": "Construction (simulated)", "source": "osrm", "via": [(77.0880, 28.2350), (76.95, 27.80), (76.62, 27.25), (76.4300, 26.9100)]},
    {"id": "nh66", "name": "NH-66 Thalappady – Chengala (Kerala)", "ref": "NH66", "state": "Kerala", "lanes": "2L → 6L",
     "mode": "HAM", "stage": "Construction (simulated)", "source": "osrm", "via": [(74.8650, 12.7520), (74.9500, 12.6200), (75.0400, 12.5300)]},
    {"id": "nh48", "name": "NH-48 Gurugram – Kotputli", "ref": "NH48", "state": "Haryana / Rajasthan", "lanes": "6L + service roads",
     "mode": "BOT", "stage": "Safety upgrade (simulated)", "source": "osrm", "via": [(77.0300, 28.4300), (76.80, 28.10), (76.40, 27.85), (76.2000, 27.7000)]},
    {"id": "nh16", "name": "NH-16 Chennai – Tada", "ref": "NH16", "state": "Tamil Nadu / Andhra Pradesh", "lanes": "6L + service roads",
     "mode": "HAM", "stage": "Widening (simulated)", "source": "osrm", "via": [(80.2000, 13.1500), (80.15, 13.35), (80.0600, 13.5900)]},
]


def haversine(a, b):
    R = 6371000.0
    la1, lo1, la2, lo2 = map(math.radians, (a[1], a[0], b[1], b[0]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def resample(pts, step=50.0):
    out = [pts[0]]
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        d = haversine(a, b)
        if d == 0:
            continue
        t = step - acc
        while t <= d:
            f = t / d
            out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
            t += step
        acc = d - (t - step)
    if out[-1] != pts[-1]:
        out.append(pts[-1])
    return out


# ---------------------------------------------------------------- terrarium elevation
def _tile(z, x, y):
    f = TILE_CACHE / f"{z}_{x}_{y}.png"
    if not f.exists():
        r = requests.get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", headers=UA, timeout=30)
        r.raise_for_status()
        f.write_bytes(r.content)
    return Image.open(f).convert("RGB")


_tiles = {}


def elevation(lon, lat, z=13):
    n = 2 ** z
    xf = (lon + 180) / 360 * n
    lr = math.radians(lat)
    yf = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n
    x, y = int(xf), int(yf)
    key = (z, x, y)
    if key not in _tiles:
        _tiles[key] = _tile(z, x, y)
    im = _tiles[key]
    px, py = min(255, int((xf - x) * 256)), min(255, int((yf - y) * 256))
    r, g, b = im.getpixel((px, py))
    return (r * 256 + g + b / 256) - 32768


# ---------------------------------------------------------------- OSRM
def osrm(via):
    coords = ";".join(f"{a:.5f},{b:.5f}" for a, b in via)
    url = f"https://router.project-osrm.org/route/v1/driving/{coords}?overview=full&geometries=geojson&steps=true"
    for _ in range(3):
        r = requests.get(url, headers=UA, timeout=60)
        if r.ok:
            return r.json()["routes"][0]
        time.sleep(2)
    r.raise_for_status()


def ref_share(route, ref):
    tot = 0.0
    hit = 0.0
    want = ref.replace("-", "").replace(" ", "").upper()
    for leg in route["legs"]:
        for st in leg["steps"]:
            tot += st["distance"]
            refs = (st.get("ref") or "").replace("-", "").replace(" ", "").upper().split(";")
            if want in refs:
                hit += st["distance"]
    return hit / tot if tot else 0.0


def build_nh753b():
    base = next((ROOT.parent / "dpr-samples" / "extracted").rglob("*.kmz")).parent
    al = extract_alignment(next(base.glob("*.kmz")))
    cr = extract_curve_report(next(base.glob("*Curve*.xlsx")))
    pvis = [(v["pvi"], v["elev"]) for v in cr["vcr"] if v["pvi"] is not None and v["elev"] is not None]
    pts = al["points"]

    def frl(ch):  # piecewise-linear grade line through PVIs (vertical curves smoothed client-side)
        for (a, ea), (b, eb) in zip(pvis, pvis[1:]):
            if a <= ch <= b:
                return ea + (eb - ea) * (ch - a) / (b - a)
        return pvis[0][1] if ch < pvis[0][0] else pvis[-1][1]

    out = []
    for p in pts:
        out.append({"ch": p["ch"], "lon": p["lon"], "lat": p["lat"], "frl": round(frl(p["ch"]), 3),
                    "ground": round(elevation(p["lon"], p["lat"]), 2)})
    return out, {"source": "Design alignment (KMZ) + Vertical Profile Report (VCR)", "ref_share": 1.0,
                 "ch_start": pts[0]["ch"], "ch_end": pts[-1]["ch"]}


def _norm(x):
    return [r.replace("-", "").replace(" ", "").upper() for r in (x or "").split(";")]


def on_ref_geometry(route, ref):
    """Longest run of route steps on the target highway (gaps of off-ref steps up to 1.5 km tolerated)."""
    want = ref.replace("-", "").upper()
    steps = [st for leg in route["legs"] for st in leg["steps"]]
    best, cur, gap = (0, None), None, 0.0
    for i, st in enumerate(steps):
        if want in _norm(st.get("ref")):
            if cur is None:
                cur = [i, i, 0.0]
            cur[1] = i
            cur[2] += st["distance"]
            gap = 0.0
            if cur[2] > best[0]:
                best = (cur[2], (cur[0], cur[1]))
        elif cur is not None:
            gap += st["distance"]
            if gap > 1500:
                cur, gap = None, 0.0
    if not best[1]:
        return route["geometry"]["coordinates"], 0.0
    a, b = best[1]
    coords = []
    for st in steps[a:b + 1]:
        g = st["geometry"]["coordinates"]
        coords.extend(g if not coords else g[1:])
    tot = sum(st["distance"] for st in steps[a:b + 1])
    hit = sum(st["distance"] for st in steps[a:b + 1] if want in _norm(st.get("ref")))
    return coords, hit / tot if tot else 0.0


def build_osrm(c):
    route = osrm([c["via"][0], c["via"][-1]])
    coords, share = on_ref_geometry(route, c["ref"])
    pts = resample([tuple(x) for x in coords], 100.0)
    out = []
    s = 0.0
    prev = None
    for p in pts:
        if prev:
            s += haversine(prev, p)
        prev = p
        g = elevation(p[0], p[1])
        out.append({"ch": round(s, 1), "lon": p[0], "lat": p[1], "frl": None, "ground": round(g, 2)})
    # design FRL: smoothed ground + embankment (moving average over ~1 km) — a road-like profile
    w = 10
    for i, p in enumerate(out):
        seg = out[max(0, i - w): i + w + 1]
        p["frl"] = round(sum(q["ground"] for q in seg) / len(seg) + 1.5, 2)
    return out, {"source": "OpenStreetMap road geometry via OSRM (router.project-osrm.org), trimmed to the on-highway run", "ref_share": round(share, 3),
                 "ch_start": 0.0, "ch_end": out[-1]["ch"]}


def main(only=None):
    for c in CORRIDORS:
        if only and c["id"] not in only:
            continue
        t = time.time()
        pts, meta = build_nh753b() if c["source"] == "design" else build_osrm(c)
        L = sum(haversine((a["lon"], a["lat"]), (b["lon"], b["lat"])) for a, b in zip(pts, pts[1:]))
        doc = {**{k: v for k, v in c.items() if k != "via"}, **meta, "length_m": round(L, 1), "points": pts}
        (OUT / f"{c['id']}.json").write_text(json.dumps(doc), "utf-8")
        print(f"{c['id']:8s} {len(pts):5d} pts  {L / 1000:7.2f} km  ref-share {meta['ref_share']:.0%}  {time.time() - t:.1f}s")
        time.sleep(1)


if __name__ == "__main__":
    main(set(sys.argv[1:]) or None)
