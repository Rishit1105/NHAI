"""Fetch public OpenStreetMap features near each corridor's alignment, once, for the site screens.

    python scripts/fetch_osm.py [cid ...]            waterways, railways, heritage
    python scripts/fetch_osm.py --forest [cid ...]   forest land and protected areas
    python scripts/fetch_osm.py --wet [cid ...]      wetlands, lakes, ponds and reservoirs

Sends only points along the corridor's public alignment (data/corridors/*.json) to the Overpass API; never DPR content.
Saves data/osm/<cid>.json: waterways, railways and heritage features within RADIUS m of the alignment.
OSM data © OpenStreetMap contributors, ODbL 1.0. The files are not committed; run this script to rebuild them.
"""
import json
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
CORR = ROOT / "data" / "corridors"
OUT = ROOT / "data" / "osm"
URL = "https://overpass-api.de/api/interpreter"
RADIUS = 500
STEP = 400          # metres between alignment points sent


def line(cid):
    pts = json.loads((CORR / f"{cid}.json").read_text("utf-8"))["points"]
    keep, last = [], -1e9
    for p in pts:
        if p["ch"] - last >= STEP:
            keep.append(p)
            last = p["ch"]
    if keep[-1] is not pts[-1]:
        keep.append(pts[-1])
    return ",".join(f"{p['lat']:.6f},{p['lon']:.6f}" for p in keep)


def query(poly):
    a = f"(around:{RADIUS},{poly})"
    return f"""[out:json][timeout:180];
(
  way["waterway"~"^(river|stream|canal|drain|ditch)$"]{a};
  way["railway"~"^(rail|light_rail|narrow_gauge)$"]{a};
  node["historic"~"^(monument|archaeological_site|fort|castle|ruins|memorial|temple|tomb)$"]{a};
  way["historic"~"^(monument|archaeological_site|fort|castle|ruins|tomb)$"]{a};
  node["heritage"]{a};
  way["heritage"]{a};
);
out tags geom;"""


def query_forest(poly):
    a = f"(around:{RADIUS},{poly})"
    return f"""[out:json][timeout:240];
(
  way["landuse"="forest"]{a};
  relation["landuse"="forest"]{a};
  way["boundary"="protected_area"]{a};
  relation["boundary"="protected_area"]{a};
  way["leisure"="nature_reserve"]{a};
  relation["leisure"="nature_reserve"]{a};
);
out tags geom;"""


def query_wet(poly):
    a = f"(around:{RADIUS},{poly})"
    return f"""[out:json][timeout:240];
(
  way["natural"="wetland"]{a};
  relation["natural"="wetland"]{a};
  way["natural"="water"]{a};
  relation["natural"="water"]{a};
  way["landuse"="reservoir"]{a};
  way["landuse"="basin"]{a};
);
out tags geom;"""


def main(cids):
    OUT.mkdir(parents=True, exist_ok=True)
    mode = next((c for c in cids if c in ("--forest", "--wet")), None)
    cids = [c for c in cids if not c.startswith("--")] or sorted(p.stem for p in CORR.glob("*.json"))
    if "nh753b" in cids:
        print("nh753b skipped: its alignment comes from the NHAI sample DPR and is never sent to an outside service")
        cids = [c for c in cids if c != "nh753b"]
    q, suffix = {"--forest": (query_forest, "_forest"), "--wet": (query_wet, "_wet")}.get(mode, (query, ""))
    for cid in cids:
        r = None
        for attempt in range(4):
            try:
                r = requests.post(URL, data={"data": q(line(cid))}, timeout=240, headers={"User-Agent": "PRAMAAN-prototype/1.0"})
                if r.status_code == 200:
                    break
                print(cid, "HTTP", r.status_code, "retrying")
            except requests.RequestException as e:
                print(cid, "error", e, "retrying")
            time.sleep(20 * (attempt + 1))
        if not r or r.status_code != 200:
            print(cid, "failed")
            continue
        els = r.json().get("elements", [])
        (OUT / f"{cid}{suffix}.json").write_text(json.dumps({"cid": cid, "fetched": time.strftime("%Y-%m-%d"), "radius_m": RADIUS,
                                                     "source": "OpenStreetMap via Overpass API", "licence": "ODbL 1.0, © OpenStreetMap contributors",
                                                     "elements": els}), "utf-8")
        print(cid, len(els), "features")
        time.sleep(8)


if __name__ == "__main__":
    main(sys.argv[1:])
