"""Site screens from public OpenStreetMap data: where the alignment crosses a waterway or a railway with no structure listed
near it in Schedule B, and heritage features close to the road.

These are screens, not findings: OSM is open, community-mapped and may be incomplete or out of date, and the distances that
count as "near" are PRAMAAN's own, stated in each result. For heritage, the Ancient Monuments and Archaeological Sites and
Remains Act sets a prohibited area of 100 m and a regulated area up to 300 m around a centrally protected monument; OSM does not
say which features are protected, so each one is a question for the Archaeological Survey of India, not a ruling.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from .config import DATA

OSM = DATA / "osm"
CORR = DATA / "corridors"
R = 6371000.0
WATER_NEAR = {"river": 300.0, "canal": 200.0, "stream": 150.0, "drain": 100.0, "ditch": 100.0}
RAIL_NEAR = 250.0
HERITAGE = (100.0, 300.0)
WATER_STRUCT = ("new_major_bridges", "new_minor_bridges", "recon_bridges", "new_pipe_culverts", "new_box_culverts", "recon_culverts", "flyovers")
BRIDGES = ("new_major_bridges", "new_minor_bridges", "recon_bridges", "flyovers")      # a river or canal needs a bridge, not a culvert
RAIL_STRUCT = ("flyovers", "new_major_bridges", "new_minor_bridges", "recon_bridges", "vup", "lvup")
LABEL = {"new_major_bridges": "major bridge", "new_minor_bridges": "minor bridge", "recon_bridges": "bridge (reconstructed)", "new_pipe_culverts": "pipe culvert",
         "new_box_culverts": "box culvert", "recon_culverts": "culvert (reconstructed)", "flyovers": "flyover", "vup": "VUP", "lvup": "LVUP"}


class Proj:
    """equirectangular metres about the corridor's middle; error is negligible over a corridor's width"""
    def __init__(self, lat0, lon0):
        self.lat0, self.lon0, self.k = lat0, lon0, math.cos(math.radians(lat0))

    def xy(self, lat, lon):
        return (math.radians(lon - self.lon0) * R * self.k, math.radians(lat - self.lat0) * R)


def _seg_x(p1, p2, q1, q2):
    """where segment p1-p2 meets q1-q2, as the fraction along p, or None"""
    d = (p2[0] - p1[0]) * (q2[1] - q1[1]) - (p2[1] - p1[1]) * (q2[0] - q1[0])
    if abs(d) < 1e-9:
        return None
    t = ((q1[0] - p1[0]) * (q2[1] - q1[1]) - (q1[1] - p1[1]) * (q2[0] - q1[0])) / d
    u = ((q1[0] - p1[0]) * (p2[1] - p1[1]) - (q1[1] - p1[1]) * (p2[0] - p1[0])) / d
    return t if 0 <= t <= 1 and 0 <= u <= 1 else None


def _nearest(pt, line, chs):
    """(distance m, chainage) of pt to the polyline"""
    best = (float("inf"), None)
    for i in range(len(line) - 1):
        (x1, y1), (x2, y2) = line[i], line[i + 1]
        dx, dy = x2 - x1, y2 - y1
        L2 = dx * dx + dy * dy or 1e-9
        t = max(0.0, min(1.0, ((pt[0] - x1) * dx + (pt[1] - y1) * dy) / L2))
        d = math.hypot(pt[0] - (x1 + t * dx), pt[1] - (y1 + t * dy))
        if d < best[0]:
            best = (d, chs[i] + t * (chs[i + 1] - chs[i]))
    return best


def _structures(review: dict | None, keys) -> list[dict]:
    sb = ((review or {}).get("extracted") or {}).get("schedule_b") or {}
    return [{"ch": x["ch"], "kind": LABEL[k], "ev": x.get("ev")} for k in keys for x in (sb.get(k) or []) if x.get("ch") is not None]


ALL_STRUCT = WATER_STRUCT + ("vup", "lvup", "pup")
LABEL["pup"] = "PUP"


def at(pts, ch):
    """latitude and longitude at a chainage, along the alignment"""
    lo, hi = 0, len(pts) - 1
    if ch <= pts[0]["ch"]:
        return pts[0]["lat"], pts[0]["lon"]
    if ch >= pts[-1]["ch"]:
        return pts[-1]["lat"], pts[-1]["lon"]
    while hi - lo > 1:
        m = (lo + hi) // 2
        lo, hi = (m, hi) if pts[m]["ch"] <= ch else (lo, m)
    a, b = pts[lo], pts[hi]
    t = (ch - a["ch"]) / ((b["ch"] - a["ch"]) or 1)
    return a["lat"] + t * (b["lat"] - a["lat"]), a["lon"] + t * (b["lon"] - a["lon"])


def available(cid: str) -> bool:
    return (OSM / f"{cid}.json").exists()


def screen(cid: str, review: dict | None) -> dict:
    corr = json.loads((CORR / f"{cid}.json").read_text("utf-8"))
    osm = json.loads((OSM / f"{cid}.json").read_text("utf-8"))
    pts = corr["points"]
    mid = pts[len(pts) // 2]
    P = Proj(mid["lat"], mid["lon"])
    line = [P.xy(p["lat"], p["lon"]) for p in pts]
    chs = [p["ch"] for p in pts]
    water_s, bridge_s, rail_s = _structures(review, WATER_STRUCT), _structures(review, BRIDGES), _structures(review, RAIL_STRUCT)
    cross, heritage, seen = [], [], set()
    for el in osm["elements"]:
        tags = el.get("tags") or {}
        name = tags.get("name:en") or tags.get("name")
        if el["type"] == "way" and ("waterway" in tags or "railway" in tags) and el.get("geometry"):
            g = [P.xy(n["lat"], n["lon"]) for n in el["geometry"]]
            kind = "railway" if "railway" in tags else "waterway"
            sub = tags.get("railway") or tags.get("waterway")
            if kind == "railway" and (sub == "subway" or tags.get("tunnel") in ("yes", "building_passage")):
                continue                    # runs underground, so the road does not meet it
            for i in range(len(line) - 1):
                for j in range(len(g) - 1):
                    t = _seg_x(line[i], line[i + 1], g[j], g[j + 1])
                    if t is None:
                        continue
                    ch = chs[i] + t * (chs[i + 1] - chs[i])
                    key = (kind, round(ch / 50))
                    if key in seen:
                        continue
                    seen.add(key)
                    near = WATER_NEAR.get(sub, 150.0) if kind == "waterway" else RAIL_NEAR
                    pool = rail_s if kind == "railway" else bridge_s if sub in ("river", "canal") else water_s
                    best = min(pool, key=lambda s: abs(s["ch"] - ch), default=None)
                    gap = abs(best["ch"] - ch) if best else None
                    lat = pts[i]["lat"] + t * (pts[i + 1]["lat"] - pts[i]["lat"])
                    lon = pts[i]["lon"] + t * (pts[i + 1]["lon"] - pts[i]["lon"])
                    cross.append({"kind": kind, "type": sub, "name": name, "osm": f"{el['type']}/{el['id']}", "ch": round(ch), "lat": lat, "lon": lon,
                                  "near_m": near, "nearest": {"kind": best["kind"], "ch": best["ch"], "gap_m": round(gap), "ev": best["ev"]} if best else None,
                                  "covered": bool(best and gap <= near)})
        elif "historic" in tags or "heritage" in tags:
            if el["type"] == "node":
                lat, lon = el["lat"], el["lon"]
            elif el.get("geometry"):
                lat = sum(n["lat"] for n in el["geometry"]) / len(el["geometry"])
                lon = sum(n["lon"] for n in el["geometry"]) / len(el["geometry"])
            else:
                continue
            d, ch = _nearest(P.xy(lat, lon), line, chs)
            if d <= HERITAGE[1]:
                heritage.append({"name": name, "type": tags.get("historic") or "heritage", "heritage": tags.get("heritage"), "osm": f"{el['type']}/{el['id']}",
                                 "lat": lat, "lon": lon, "ch": round(ch), "distance_m": round(d), "zone": "prohibited" if d <= HERITAGE[0] else "regulated"})
    cross.sort(key=lambda c: c["ch"])
    heritage.sort(key=lambda h: h["distance_m"])
    w = [c for c in cross if c["kind"] == "waterway"]
    r = [c for c in cross if c["kind"] == "railway"]
    step = max(1, len(pts) // 3000)
    structs = [{**x, "lat": (ll := at(pts, x["ch"]))[0], "lon": ll[1]} for x in _structures(review, ALL_STRUCT)]
    return {"alignment": [[p["ch"], round(p["lat"], 6), round(p["lon"], 6)] for p in pts[::step]], "structures": sorted(structs, key=lambda x: x["ch"]),
            "cid": cid, "fetched": osm.get("fetched"), "licence": osm.get("licence"), "radius_m": osm.get("radius_m"),
            "synthetic": bool(review and review.get("synthetic")), "crossings": cross, "heritage": heritage,
            "summary": {"waterways": len(w), "waterways_uncovered": sum(not c["covered"] for c in w), "railways": len(r),
                        "railways_uncovered": sum(not c["covered"] for c in r), "heritage": len(heritage),
                        "heritage_100": sum(h["zone"] == "prohibited" for h in heritage)},
            "rules": {"water_near_m": WATER_NEAR, "rail_near_m": RAIL_NEAR, "heritage_m": HERITAGE}}


# ------------------------------------------------------------------ forest land and protected areas

def _rings(el) -> list[list[tuple[float, float]]]:
    """outer rings of a closed way or a multipolygon relation, joined from member ways end to end"""
    if el["type"] == "way":
        g = [(n["lat"], n["lon"]) for n in el.get("geometry") or []]
        return [g] if len(g) >= 4 and g[0] == g[-1] else []
    parts = [[(n["lat"], n["lon"]) for n in m.get("geometry") or []] for m in el.get("members") or [] if m.get("role") in ("outer", "") and m.get("type") == "way"]
    parts = [p for p in parts if len(p) >= 2]
    rings = []
    while parts:
        ring = parts.pop(0)
        grew = True
        while ring[0] != ring[-1] and grew:
            grew = False
            for i, p in enumerate(parts):
                if p[0] == ring[-1]:
                    ring += p[1:]
                elif p[-1] == ring[-1]:
                    ring += p[::-1][1:]
                elif p[-1] == ring[0]:
                    ring = p[:-1] + ring
                elif p[0] == ring[0]:
                    ring = p[::-1][:-1] + ring
                else:
                    continue
                parts.pop(i)
                grew = True
                break
        if len(ring) >= 4 and ring[0] == ring[-1]:
            rings.append(ring)
    return rings


def _inside(lat, lon, ring) -> bool:
    c = False
    for (y1, x1), (y2, x2) in zip(ring, ring[1:]):
        if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / ((y2 - y1) or 1e-12) + x1:
            c = not c
    return c


def forest_available(cid: str) -> bool:
    return (OSM / f"{cid}_forest.json").exists()


def wet_available(cid: str) -> bool:
    return (OSM / f"{cid}_wet.json").exists()


def _forest_kind(tags: dict) -> str:
    return "protected area" if tags.get("boundary") == "protected_area" or tags.get("leisure") == "nature_reserve" else "forest"


def _wet_kind(tags: dict) -> str:
    return "wetland" if tags.get("natural") == "wetland" else "water body"


def forest(cid: str, step: float = 20.0) -> dict:
    """how much of the alignment runs through mapped forest or protected areas, and where"""
    return _through(cid, "_forest", _forest_kind, step)


def wet(cid: str, step: float = 20.0) -> dict:
    """how much of the alignment runs through mapped wetlands, lakes, ponds and reservoirs, and where"""
    return _through(cid, "_wet", _wet_kind, step)


def _through(cid: str, suffix: str, kind_of, step: float) -> dict:
    corr = json.loads((CORR / f"{cid}.json").read_text("utf-8"))
    osm = json.loads((OSM / f"{cid}{suffix}.json").read_text("utf-8"))
    pts = corr["points"]
    samples = []
    ch = pts[0]["ch"]
    while ch <= pts[-1]["ch"]:
        samples.append((ch, *at(pts, ch)))
        ch += step
    areas = []
    for el in osm["elements"]:
        tags = el.get("tags") or {}
        rings = _rings(el)
        if not rings:
            continue
        lats = [p[0] for r in rings for p in r]
        lons = [p[1] for r in rings for p in r]
        box = (min(lats), max(lats), min(lons), max(lons))
        hit = [c for c, la, lo in samples if box[0] <= la <= box[1] and box[2] <= lo <= box[3] and any(_inside(la, lo, r) for r in rings)]
        kind = kind_of(tags)
        runs = []
        for c in hit:
            if runs and c - runs[-1][1] <= step * 1.5:
                runs[-1][1] = c
            else:
                runs.append([c, c])
        areas.append({"name": tags.get("name:en") or tags.get("name"), "kind": kind, "protect_class": tags.get("protect_class"), "designation": tags.get("protection_title") or tags.get("designation"),
                      "osm": f"{el['type']}/{el['id']}", "crossed_m": round(len(hit) * step), "runs": [{"from": round(a), "to": round(b + step)} for a, b in runs],
                      "lat": sum(lats) / len(lats), "lon": sum(lons) / len(lons)})
    areas.sort(key=lambda a: -a["crossed_m"])
    return {"cid": cid, "fetched": osm.get("fetched"), "licence": osm.get("licence"), "step_m": step, "areas": areas,
            "summary": {"areas": len(areas), "crossed": sum(a["crossed_m"] > 0 for a in areas),
                        **{k.replace(" ", "_").replace("protected_area", "protected") + "_m": sum(a["crossed_m"] for a in areas if a["kind"] == k)
                           for k in ("forest", "protected area", "wetland", "water body")}}}
