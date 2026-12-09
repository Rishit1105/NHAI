"""Every outside dataset PRAMAAN uses, its terms, and whether it is on this machine now.

The rows repeat docs/DATA_SOURCES.md; 'present' is checked on disk, not assumed. When terms are not confirmed, the row says so.
"""
from __future__ import annotations

import json
from pathlib import Path

from .config import CACHE, DATA

APP = Path(__file__).resolve().parent


def _count(path: Path, pattern: str) -> int:
    return len(list(path.glob(pattern))) if path.exists() else 0


def _osm_dates() -> list[str]:
    out = set()
    for f in (DATA / "osm").glob("*.json") if (DATA / "osm").exists() else []:
        try:
            out.add(json.loads(f.read_text("utf-8")).get("fetched"))
        except Exception:
            pass
    return sorted(x for x in out if x)


def rows() -> list[dict]:
    corr = _count(DATA / "corridors", "*.json")
    osm = len([p for p in (DATA / "osm").glob("*.json") if not p.stem.endswith(("_forest", "_wet"))]) if (DATA / "osm").exists() else 0
    tiles = _count(CACHE / "tiles", "**/*") if (CACHE / "tiles").exists() else 0
    return [
        {"name": "OpenStreetMap: corridor alignments", "url": "https://www.openstreetmap.org/copyright", "use": "Alignments of the nine corridors",
         "licence": "ODbL 1.0", "open": True, "attribution": "© OpenStreetMap contributors", "present": corr > 0, "detail": f"{corr} corridor files"},
        {"name": "OpenStreetMap: features near each alignment", "url": "https://www.openstreetmap.org/copyright", "use": "Drainage, railway and heritage screens",
         "licence": "ODbL 1.0", "open": True, "attribution": "© OpenStreetMap contributors", "present": osm > 0,
         "detail": f"{osm} corridors fetched{' on ' + ', '.join(_osm_dates()) if osm else ''}; run backend/scripts/fetch_osm.py. Not in git"},
        {"name": "OSRM demo server", "url": "https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy", "use": "Tracing the alignments once, when they were built",
         "licence": "Light use with attribution", "open": True, "attribution": "OSRM", "present": None, "detail": "Not called when the app runs"},
        {"name": "AWS Terrain Tiles", "url": "https://github.com/tilezen/joerd/blob/master/docs/attribution.md", "use": "Ground levels for the twins",
         "licence": "Open data; each underlying source needs credit", "open": True, "attribution": "© Mapzen, OpenStreetMap and others; SRTM, 3DEP and GMTED2010 courtesy of USGS",
         "present": None, "detail": "Fetched through the tile proxy, the one outbound path the offline lock allows"},
        {"name": "Esri World Imagery", "url": "https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9", "use": "Ground pictures under the twins and the design overlay",
         "licence": "Esri terms: free to view with credit; not an open licence", "open": False, "attribution": "© Esri and its data providers",
         "present": None, "detail": "Terms for tile caching not yet checked; an open fallback is still to be built"},
        {"name": "MoSPI IPMD Flash Reports", "url": None, "use": "Training the overrun model", "licence": "Government publication; reuse terms not yet confirmed", "open": None,
         "attribution": "Ministry of Statistics and Programme Implementation", "present": (APP / "ml" / "models" / "meta.json").exists(),
         "detail": "Only the trained model is here; the reports stay off git"},
        {"name": "UK Government GHG Conversion Factors 2026", "url": "https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026",
         "use": "Carbon of aggregates, asphalt and concrete", "licence": "Open Government Licence v3.0", "open": True,
         "attribution": "Contains public sector information licensed under the Open Government Licence v3.0", "present": True, "detail": "Six values in backend/app/carbon.py; UK factors, shown as such"},
        {"name": "IRC and MoRTH standards", "url": None, "use": "Clauses cited by the rules", "licence": "Copyright of IRC and MoRTH", "open": False,
         "attribution": "Code and clause number", "present": None, "detail": "Cited in short, never reproduced"},
        {"name": "NHAI sample DPR (NH-753B)", "url": None, "use": "Hackathon appraisal only", "licence": "May not be shared, published or used otherwise", "open": False,
         "attribution": "—", "present": (DATA / "corridors" / "nh753b.json").exists(), "detail": "Never in git, never sent off the machine"},
        {"name": "Synthetic DPRs", "url": None, "use": "Demonstration, tests and the document classifier", "licence": "Made by PRAMAAN", "open": True, "attribution": "—",
         "present": _count(DATA / "synthetic_dpr", "*") > 0, "detail": "Stamped SYNTHETIC on every page"},
    ] + ([{"name": "Cached map tiles", "url": None, "use": "Faster twins", "licence": "As their source", "open": None, "attribution": "—", "present": True, "detail": f"{tiles} files"}] if tiles else [])
