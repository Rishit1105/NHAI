"""Fetch every public dataset PRAMAAN uses, in one go. None of it is DPR content, and none of it is committed.

    python scripts/fetch_public_data.py            what is missing
    python scripts/fetch_public_data.py --all      everything again
    python scripts/fetch_public_data.py --list     only list the sources, their licences and what is present

Each source is fetched by its own script, which sends only public data (the corridors' public alignments) to the source:
  OpenStreetMap features near each alignment (Overpass API)       ODbL 1.0, © OpenStreetMap contributors   scripts/fetch_osm.py
  Corridor geometry (OSM via OSRM) and elevation (AWS Terrain)    ODbL 1.0 / open terrain tiles           scripts/build_corridors.py
  Whisper speech model, base (Systran's CTranslate2 conversion)   MIT                                     huggingface_hub
Map imagery is fetched live by the tile proxy and not stored. The full list, with dates and attributions, is
docs/DATA_SOURCES.md. Run this on a connected machine; for a closed server see docs/INSTALL_AIRGAPPED.md.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PY = sys.executable


CONFIDENTIAL = {"nh753b"}      # its alignment comes from the NHAI sample DPR: it is never sent to any outside service


def corridors() -> list[str]:
    return sorted(p.stem for p in (DATA / "corridors").glob("*.json") if p.stem not in CONFIDENTIAL)


def steps(force: bool) -> list[tuple[str, str, list[str], bool]]:
    """(what, licence, command, present)"""
    cs = corridors()
    out = []
    if not cs:
        out.append(("Corridor geometry and elevation", "ODbL 1.0 (OSM via OSRM); AWS Terrain Tiles", [PY, "scripts/build_corridors.py"], False))
    for flag, suffix, what in (("", "", "OSM waterways, railways and heritage"), ("--forest", "_forest", "OSM forest and protected areas"),
                               ("--wet", "_wet", "OSM wetlands and water bodies")):
        missing = cs if force else [c for c in cs if not (DATA / "osm" / f"{c}{suffix}.json").exists()]
        out.append((f"{what} ({len(cs) - len(missing)} of {len(cs)} corridors present)", "ODbL 1.0, © OpenStreetMap contributors",
                    [PY, "scripts/fetch_osm.py", *([flag] if flag else []), *missing], not missing))
    w = DATA / "models" / "whisper-base"
    out.append(("Whisper speech model (base)", "MIT", [PY, "-c", "from huggingface_hub import snapshot_download as s; "
                f"s('Systran/faster-whisper-base', local_dir={str(w)!r})"], (w / "model.bin").exists() and not force))
    return out


def main(argv: list[str]):
    force, only_list = "--all" in argv, "--list" in argv
    for what, lic, cmd, present in steps(force):
        print(f"{'present' if present else 'to fetch':>9}  {what}  [{lic}]")
        if present or only_list:
            continue
        r = subprocess.run(cmd, cwd=ROOT)
        if r.returncode:
            print(f"           failed ({r.returncode}); the rest of PRAMAAN works without it")


if __name__ == "__main__":
    main(sys.argv[1:])
