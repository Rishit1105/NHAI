"""Scale test: review every synthetic DPR and its revision with 1, 2, 4 ... worker processes, and report throughput.

    python scripts/scale_test.py [workers ...]

Writes docs/SCALE_TEST.md and docs/scale_test.json. Every run reviews the packages from their files (no cache).
"""
from __future__ import annotations

import json
import os
import platform
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import batch, dprgen  # noqa: E402
from app.twin.model import list_corridors  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def main(argv):
    base = [c["id"] for c in list_corridors() if c["id"] in dprgen.PROFILES]
    cids = base + [f"{c}-r1" for c in base]
    for c in cids:                      # generate first, so the timings are of reviewing, not of making the PDFs
        if not dprgen.is_current(c):
            dprgen.generate(c)
    cpus = os.cpu_count() or 1
    plan = [int(a) for a in argv] or sorted({1, 2, 4, max(1, cpus - 1)})
    runs = []
    for w in plan:
        r = batch.run(cids, w)
        r.pop("results")
        runs.append(r)
        print(f"{w} workers: {r['wall_seconds']} s, {r['dprs_per_minute']} DPRs/min, {r['pages_per_second']} pages/s", file=sys.stderr)
    one = next((r for r in runs if r["workers"] == 1), runs[0])
    for r in runs:
        r["speedup"] = round(one["wall_seconds"] / r["wall_seconds"], 2)
        r["efficiency"] = round(r["speedup"] / r["workers"], 2)
    info = {"date": time.strftime("%Y-%m-%d %H:%M"), "machine": f"{platform.system()} {platform.machine()}, {cpus} logical CPUs",
            "python": platform.python_version(), "dprs": len(cids), "pages": runs[0]["pages"], "runs": runs}
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "docs" / "scale_test.json").write_text(json.dumps(info, indent=1), "utf-8")
    md = ["# Scale test", "", f"Run {info['date']} on {info['machine']}, Python {info['python']}, with `backend/scripts/scale_test.py`.", "",
          f"Each run reviews **{len(cids)} synthetic DPR packages** ({len(base)} corridors and their revisions, {info['pages']:,} pages in all) from their files, "
          "with no cached results, one worker process per DPR at a time.", "",
          "| Workers | Wall time | DPRs a minute | Pages a second | Speed-up | Efficiency |", "|---:|---:|---:|---:|---:|---:|"]
    md += [f"| {r['workers']} | {r['wall_seconds']:.1f} s | {r['dprs_per_minute']} | {r['pages_per_second']} | {r['speedup']}× | {r['efficiency']:.0%} |" for r in runs]
    best = max(runs, key=lambda r: r["dprs_per_minute"])
    per = one["cpu_seconds"] / max(1, one["dprs"])
    md += ["", f"One DPR takes about {per:.1f} s of CPU. At the best setting ({best['workers']} workers) this machine reviews "
           f"{best['dprs_per_minute']} DPRs a minute, about {best['dprs_per_minute'] * 60:,.0f} an hour.", "",
           "Limits: the synthetic packages are about 100 pages each, far shorter than a real DPR of several thousand pages, and their PDFs are "
           "text, not scans. Time grows roughly with pages, and scanned sheets also need OCR. Speed-up below the number of workers comes from "
           "start-up cost per process and from cores the operating system shares with other work.", ""]
    (ROOT / "docs" / "SCALE_TEST.md").write_text("\n".join(md), "utf-8")
    print("\n".join(md))


if __name__ == "__main__":
    main(sys.argv[1:])
