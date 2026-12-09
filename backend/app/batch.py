"""Review many DPRs at once, one process per DPR.

Reading PDFs and workbooks is CPU work in C libraries, so threads would queue behind each other; separate processes use every
core. Each worker reviews one DPR from its files and writes the review to the cache, exactly as a single review would; the
main process then drops its in-memory copies so the next request reads the new ones.
"""
from __future__ import annotations

import os
import threading
import time
from concurrent.futures import ProcessPoolExecutor, as_completed


def _one(cid: str) -> dict:
    from .twin.model import fresh_review, save_review
    t = time.perf_counter()
    r = fresh_review(cid)
    save_review(cid, r)
    s = r["summary"]
    return {"cid": cid, "seconds": round(time.perf_counter() - t, 2), "pages": s.get("pages") or 0, "documents": s.get("documents") or 0,
            "checks": s.get("checks") or 0, "findings": len(r["observations"]), "pid": os.getpid()}


def default_workers() -> int:
    return max(1, min(8, (os.cpu_count() or 2) - 1))


def run(cids: list[str], workers: int | None = None, on_done=None) -> dict:
    workers = max(1, min(workers or default_workers(), len(cids) or 1))
    t = time.perf_counter()
    out, errors = [], []
    if workers == 1:
        for c in cids:
            try:
                out.append(_one(c))
            except Exception as e:      # one broken package must not stop the rest
                errors.append({"cid": c, "error": f"{type(e).__name__}: {e}"})
            if on_done:
                on_done(len(out) + len(errors))
    else:
        with ProcessPoolExecutor(workers) as ex:
            futs = {ex.submit(_one, c): c for c in cids}
            for f in as_completed(futs):
                try:
                    out.append(f.result())
                except Exception as e:
                    errors.append({"cid": futs[f], "error": f"{type(e).__name__}: {e}"})
                if on_done:
                    on_done(len(out) + len(errors))
    wall = time.perf_counter() - t
    from .twin import model
    model._REV.clear()
    pages = sum(r["pages"] for r in out)
    return {"workers": workers, "dprs": len(out), "errors": errors, "wall_seconds": round(wall, 2),
            "cpu_seconds": round(sum(r["seconds"] for r in out), 2), "pages": pages, "pages_per_second": round(pages / wall, 1) if wall else None,
            "dprs_per_minute": round(len(out) * 60 / wall, 1) if wall else None, "results": sorted(out, key=lambda r: r["cid"]), "cpus": os.cpu_count()}


# ---------------------------------------------------------------------------- one batch at a time, in the background
STATE: dict = {"running": False}
_lock = threading.Lock()


def start(cids: list[str], workers: int | None = None) -> dict:
    with _lock:
        if STATE.get("running"):
            return STATE
        STATE.clear()
        STATE.update({"running": True, "total": len(cids), "done": 0, "started": time.time(), "workers": workers or default_workers()})

    def go():
        try:
            res = run(cids, workers, on_done=lambda n: STATE.update(done=n))
            STATE.update(res)
        except Exception as e:
            STATE.update(error=f"{type(e).__name__}: {e}")
        finally:
            STATE.update(running=False, finished=time.time())
    threading.Thread(target=go, daemon=True).start()
    return STATE
