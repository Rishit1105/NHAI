"""PRAMAAN — FastAPI application."""
from __future__ import annotations

import asyncio
import os
import io
import json
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

import requests
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel

from . import auth, db
from .benchmark import VERSION as BENCH_VERSION, run as run_benchmark
from .config import CACHE, UPLOADS
from . import ask as ask_dpr, carbon, consultants, interop, warehouse, workload, calibrate, batch, peers, coverage, land, privacy, revisions, safety, submission
from .evidence import find_file, render_page, sheet_window
from .pipeline import discover, run_review
from . import portfolio_report
from .rules.codes import CODES
from .rules.engine import RULES
from .rules import packs as rpacks
from .boq_score import score as score_boq
from .drawings.score import score as score_drawings
from .twin.model import NoDpr, build_model, engine_version, geometry, has_dpr, is_synthetic, list_corridors, load_corridor, package_folder, save_review, upload_ids, _review_cache
from .twin import lab
from .twin.sim import HUB

app = FastAPI(title="PRAMAAN — Evidence-linked DPR Appraisal & Highway Digital Twin", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
if os.environ.get("PRAMAAN_STATIC"):     # one process serving the web app too (a hosted demo): compress the bundle and the JSON
    from fastapi.middleware.gzip import GZipMiddleware
    app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=1)   # level 1: nearly the same size, far less CPU on a small instance


@app.middleware("http")
async def _signed_in(request: Request, call_next):
    if not auth.gate(request.url.path, request):
        return JSONResponse({"detail": "Sign in first."}, status_code=401)
    return await call_next(request)


class LoginIn(BaseModel):
    name: str
    password: str


@app.get("/api/auth/me")
def auth_me(request: Request):
    u = auth.who(request)
    return {"enabled": auth.enabled(), "user": u, "roles": list(auth.ROLES)}


@app.post("/api/auth/login")
def auth_login(body: LoginIn):
    t = auth.login(body.name.strip(), body.password)
    if not t:
        raise HTTPException(401, "That name and password do not match.")
    r = JSONResponse({"ok": True, "user": {"name": body.name.strip()}})
    r.set_cookie(auth.COOKIE, t, max_age=auth.TTL, httponly=True, samesite="strict")
    return r


@app.post("/api/auth/logout")
def auth_logout(request: Request):
    auth.logout(request.cookies.get(auth.COOKIE))
    r = JSONResponse({"ok": True})
    r.delete_cookie(auth.COOKIE)
    return r

@app.get("/api/auth/oidc")
def auth_oidc_info():
    from . import oidc
    return {"enabled": oidc.enabled(), "issuer": oidc.issuer_host() or None}


@app.get("/api/auth/oidc/login")
def auth_oidc_login(request: Request):
    from fastapi.responses import RedirectResponse
    from . import oidc
    if not oidc.enabled():
        raise HTTPException(404, "Single sign-on is not set up on this server.")
    try:
        return RedirectResponse(oidc.start(str(request.base_url) + "api/auth/oidc/callback"), 302)
    except Exception as e:
        raise HTTPException(502, f"The identity server could not be reached: {type(e).__name__}")


@app.get("/api/auth/oidc/callback")
def auth_oidc_callback(code: str = "", state: str = "", error: str = ""):
    from fastapi.responses import RedirectResponse
    from . import oidc
    if error or not code:
        raise HTTPException(400, f"Sign-in was not completed{': ' + error if error else ''}.")
    try:
        token = oidc.finish(code, state)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, f"The identity server could not be reached: {type(e).__name__}")
    r = RedirectResponse("/app", 302)
    r.set_cookie(auth.COOKIE, token, httponly=True, samesite="lax", max_age=auth.TTL)
    return r


class HookIn(BaseModel):
    url: str


@app.get("/api/webhooks")
def webhooks_list(_u: dict = Depends(auth.need("admin"))):
    from . import webhooks
    return {"webhooks": webhooks.active(), "events": list(webhooks.EVENTS)}


@app.post("/api/webhooks")
def webhooks_add(body: HookIn, u: dict = Depends(auth.need("admin"))):
    from . import webhooks
    try:
        return webhooks.add(body.url, u.get("name") or "office")
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.delete("/api/webhooks/{wid}")
def webhooks_remove(wid: str, u: dict = Depends(auth.need("admin"))):
    from . import webhooks
    if not webhooks.remove(wid, u.get("name") or "office"):
        raise HTTPException(404, "no such webhook")
    return {"ok": True}


@app.post("/api/webhooks/{wid}/test")
def webhooks_test(wid: str, cid: str = "nh275", _u: dict = Depends(auth.need("admin"))):
    from . import webhooks
    h = next((h for h in webhooks.active() if h["id"] == wid), None)
    if not h:
        raise HTTPException(404, "no such webhook")
    return webhooks.send(h, webhooks.payload(cid, current_review(cid)))


if privacy.wanted():
    privacy.lock()

JOBS: dict[str, dict] = {}


HOSTED = os.environ.get("PRAMAAN_HOSTED") == "1"     # a public copy on a cloud host: synthetic DPRs only, and it says so


@app.get("/api/privacy")
def privacy_status():
    return {**privacy.status(), "hosted": HOSTED}


@app.exception_handler(NoDpr)
def _no_dpr(_req, exc):
    return JSONResponse({"detail": "no DPR for this corridor"}, status_code=404)


@app.on_event("startup")
def _startup():
    from . import chat as _c
    _c.warm()
    db.init()
    auth.init()
    from . import intake
    intake.init()
    intake._runner = _review_folder
    intake.inbox().mkdir(parents=True, exist_ok=True)
    intake.watch()
    from . import ops
    ops.nightly()
    try:
        _review_cache()
    except Exception as e:  # the sample DPR is not redistributed; the twins, Advisor and Sahayak still run without it
        print(f"[pramaan] DPR review unavailable ({type(e).__name__}: {e}). Place the sample DPR under dpr-samples/extracted/ to enable it.")
    for c in list_corridors():
        if c["id"] != "nh753b":
            try:
                _review_cache(c["id"])
            except Exception as e:
                print(f"[pramaan] synthetic DPR for {c['id']} unavailable ({type(e).__name__}: {e})")
    for c in list_corridors():
        HUB.get(c["id"])
    HUB.start()


def current_review(cid: str = "nh753b") -> dict:
    return _review_cache(cid)


def find_obs(obs_id: str) -> str:
    """which corridor's DPR an observation belongs to"""
    for cid in [c["id"] for c in list_corridors()] + upload_ids():
        try:
            if any(o["id"] == obs_id for o in _review_cache(cid)["observations"]):
                return cid
        except Exception:
            continue
    raise KeyError(obs_id)


# ------------------------------------------------------------------------------------ review
@app.get("/api/health")
def health():
    return {"ok": True, "rules": len(RULES), "corridors": len(list_corridors())}


@app.get("/metrics", include_in_schema=False)
def metrics():
    """for the office's monitoring (Prometheus format): jobs, decisions, intake, audit chain, backups, disk"""
    from . import intake, ops
    return Response(ops.metrics(JOBS, db.get_reviews(), intake.rows(), len(RULES)), media_type="text/plain; version=0.0.4")


@app.get("/api/admin/backup")
def backup_info(_u: dict = Depends(auth.need("admin"))):
    from . import ops
    d = ops.backup_dir()
    return {"dir": str(d) if d else None, "keep": ops.KEEP, "last": ops.last_backup(), "hour": int(os.environ.get("PRAMAAN_BACKUP_HOUR", "2"))}


@app.post("/api/admin/backup")
def backup_now(_u: dict = Depends(auth.need("admin"))):
    from . import ops
    d = ops.backup_dir()
    if not d:
        raise HTTPException(400, "set PRAMAAN_BACKUP_DIR to a disk or share the office controls")
    return ops.backup(d)


@app.get("/api/review")
def get_review(cid: str = "nh753b"):
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    reviews = db.get_reviews()
    obs = []
    for o in r["observations"]:
        rv = reviews.get(o["id"])
        obs.append({**o, "review": rv, "status": rv["status"] if rv else o["status"],
                    "severity_final": (rv or {}).get("severity") or o["severity"]})
    from . import grounding
    return {"package": r["package"], "summary": r["summary"], "rules": r["rules"], "observations": obs, "cid": cid,
            "groups": grounding.group(obs),  # regrouped with the officer's decisions, so each issue shows how far it is decided
            "synthetic": is_synthetic(cid)}


@app.get("/api/consistency")
def get_consistency(cid: str = "nh753b"):
    """one row per parameter, one column per document, each value with its source; conflicts linked to their observations"""
    from . import consistency
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    m = consistency.build_matrix(r["extracted"])
    return {**consistency.link_observations(m, r["observations"]), "cid": cid, "synthetic": is_synthetic(cid),
            "package": r["package"]["name"]}


@app.get("/api/dprs")
def dprs():
    """every corridor's DPR appraisal at a glance"""
    reviews = db.get_reviews()
    out = []
    for c in list_corridors():
        try:
            r = current_review(c["id"])
        except Exception:
            continue
        sev = {}
        done = 0
        for o in r["observations"]:
            rv = reviews.get(o["id"])
            s = (rv or {}).get("severity") or o["severity"]
            sev[s] = sev.get(s, 0) + 1
            done += 1 if rv and rv["status"] != "pending_review" else 0
        out.append({"cid": c["id"], "name": c["name"], "synthetic": c["id"] != "nh753b", "package": r["package"]["name"],
                    "documents": r["summary"]["documents"], "pages": r["summary"]["pages"], "checks": r["summary"]["checks"],
                    "passed": r["summary"]["passed"], "findings": len(r["observations"]), "by_severity": sev, "test_checked": done})
    return out


@app.get("/api/extracted")
def get_extracted(role: str | None = None, cid: str = "nh753b"):
    ex = current_review(cid)["extracted"]
    return ex.get(role) if role else {k: _summarise(v) for k, v in ex.items()}


def _summarise(v):
    if not isinstance(v, dict):
        return v
    out = {}
    for k, x in v.items():
        if isinstance(x, list):
            out[k] = {"count": len(x), "sample": x[:3]}
        else:
            out[k] = x
    return out


class ReviewIn(BaseModel):
    status: str
    officer: str = "Reviewing Officer"
    comment: str = ""
    severity: str | None = None


@app.post("/api/review/{obs_id}")
def post_review(obs_id: str, body: ReviewIn, u: dict = Depends(auth.need("officer"))):
    if body.status not in ("accepted", "rejected", "modified", "pending_review"):
        raise HTTPException(400, "bad status")
    prev = db.get_reviews().get(obs_id)
    officer = body.officer if u["open"] else u["name"]       # signed in, the record carries who it was, not what the page sent
    return db.set_review(obs_id, body.status, officer, body.comment, body.severity, prev)


class GroupIn(BaseModel):
    obs_ids: list[str]
    status: str
    officer: str = "Reviewing Officer"
    comment: str = ""


@app.post("/api/review/group")
def post_review_group(body: GroupIn, u: dict = Depends(auth.need("officer"))):
    """one decision for every instance of a grouped issue; each is still recorded on its own"""
    if body.status not in ("accepted", "rejected", "pending_review"):
        raise HTTPException(400, "bad status")
    officer = body.officer if u["open"] else u["name"]
    prev = db.get_reviews()
    return [db.set_review(i, body.status, officer, body.comment, None, prev.get(i)) for i in body.obs_ids]


class MoveIn(BaseModel):
    stage: str
    reply: str = ""
    note: str = ""
    by: str = "Reviewing Officer"


@app.get("/api/compliance")
def get_compliance(cid: str = "nh753b"):
    from . import compliance
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    return {**compliance.board(r["observations"], db.get_reviews()), "cid": cid, "synthetic": is_synthetic(cid)}


@app.post("/api/compliance/{obs_id}")
def post_compliance(obs_id: str, body: MoveIn, u: dict = Depends(auth.need("officer"))):
    from . import compliance
    rv = db.get_reviews().get(obs_id)
    if not rv or rv["status"] not in compliance.ACCEPTED:
        raise HTTPException(400, "only an accepted finding enters the compliance loop")
    try:
        return compliance.move(obs_id, body.stage, body.by if u["open"] else u["name"], body.reply, body.note)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/compliance/sheet.xlsx")
def compliance_sheet(cid: str = "nh753b"):
    from . import compliance
    r = current_review(cid)
    b = compliance.board(r["observations"], db.get_reviews())
    return Response(compliance.sheet(b, cid, is_synthetic(cid)), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_reply_sheet.xlsx"})


@app.post("/api/compliance/sheet")
async def compliance_import(cid: str = Form("nh753b"), file: UploadFile = File(...), u: dict = Depends(auth.need("officer"))):
    """a filled reply sheet: every row with a reply moves its point to 'Consultant replied'"""
    from . import compliance
    rows = compliance.read_sheet(await file.read())
    b = {i["id"]: i for i in compliance.board(current_review(cid)["observations"], db.get_reviews())["items"]}
    done, skipped = [], []
    for row in rows:
        it = b.get(row["id"])
        if not it or "replied" not in it["next"]:
            skipped.append({"id": row["id"], "why": "not awaiting a reply" if it else "not an open point of this DPR"})
            continue
        compliance.move(row["id"], "replied", "Consultant (reply sheet)", row["reply"], row["ref"])
        done.append(row["id"])
    return {"replied": done, "skipped": skipped}


@app.get("/api/proofcheck")
def get_proofcheck(cid: str = "nh753b"):
    """structures in scope for independent design verification, from the DPR's own structure lists"""
    from . import proofcheck
    try:
        m = build_model(cid)
    except (NoDpr, KeyError):
        raise HTTPException(404, "no DPR for this corridor")
    return {**proofcheck.triage(m["structures"]), "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/tor")
def get_tor(cid: str = "nh753b"):
    """the package against the deliverables of a DPR consultant's terms of reference"""
    from . import tor
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    out = tor.check(r["package"]["documents"])
    for it in out["items"]:
        for w in it["where"]:
            w.pop("path", None)
    return {**out, "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/penalty")
def get_penalty(cid: str = "nh753b", new: str | None = None):
    """key DPR quantities between two versions, against the consultant contract's tolerance bands"""
    from . import penalty, revisions
    vs = revisions.versions(cid)
    base = vs[0]["id"] if vs else cid
    other = new or next((v["id"] for v in vs[1:]), None)
    try:
        a = current_review(base)["extracted"]
        b = current_review(other)["extracted"] if other else None
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    return {**penalty.compare(a, b), "old": base, "new": other, "versions": vs, "synthetic": is_synthetic(base)}


@app.get("/api/clearances")
def get_clearances(cid: str = "nh753b"):
    """stretches and crossings that need another authority's consent, and what the DPR does about each"""
    from . import clearance
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    try:
        structures = build_model(cid)["structures"]
    except Exception:
        structures = []
    return {**clearance.register(r["extracted"], r["package"]["documents"], structures), "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/chainage-equation")
def get_chainage_equation(cid: str = "nh753b"):
    """existing km to design chainage from the DPR's own anchor points, and Schedule A's structures found again in Schedule B"""
    from . import chaineq
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    return {**chaineq.build(r["extracted"]), "cid": cid, "synthetic": is_synthetic(cid)}


def _struct_inputs(cid: str):
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    obs = r["observations"]
    st = db.get_reviews()
    obs = [{**o, "status": (st.get(o["id"]) or {}).get("status", o.get("status"))} for o in obs]
    return r["extracted"], build_model(cid)["structures"], obs


@app.get("/api/structures")
def get_structures(cid: str = "nh753b"):
    """every structure with the documents that describe it"""
    from . import structcard
    ex, st, obs = _struct_inputs(cid)
    return {"structures": structcard.index(ex, st, obs), "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/structures/{sid}")
def get_structure(sid: str, cid: str = "nh753b"):
    """one structure as every document describes it"""
    from . import structcard
    ex, st, obs = _struct_inputs(cid)
    c = structcard.card(ex, st, obs, sid)
    if not c:
        raise HTTPException(404, "no such structure")
    return {**c, "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/twin/{cid}/codecheck")
def twin_codecheck(cid: str):
    """curve radii, grades, crest sight lines and underpass envelopes, placed on the road for the 3-D overlay"""
    from . import codecheck
    _known(cid)
    try:
        ex = current_review(cid)["extracted"]
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    return {**codecheck.build(ex, build_model(cid)["structures"]), "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/audit/verify")
def audit_verify():
    return db.verify()


@app.get("/api/audit")
def get_audit(obs_id: str | None = None, limit: int = 200):
    return db.audit(limit, obs_id)


@app.get("/api/codes")
def get_codes():
    from . import clause_versions as cv
    used = {}
    for r in RULES:
        used.setdefault(r.clause, []).append(r.id)
    from . import code_register
    out = []
    for k, v in [*CODES.items(), *code_register.added().items()]:
        cur = cv.current(k)
        out.append({"id": k, **v, **(cur["record"] if cur else {}), "version": cur["version"] if cur else 1, "rules": used.get(k, []),
                    "origin": "built in" if k in CODES else "officer"})
    return out


@app.get("/api/codes/register")
def codes_register():
    from . import code_register
    return code_register.register()


class NewClause(BaseModel):
    code: str
    clause: str
    title: str
    text: str
    verified_from: str
    effective_from: str | None = None


@app.post("/api/codes")
def clause_add(body: NewClause, u: dict = Depends(auth.need("admin"))):
    from . import code_register
    try:
        return code_register.add(body.model_dump(), u.get("name") or "office")
    except ValueError as e:
        raise HTTPException(400, str(e))


class ClauseIn(BaseModel):
    record: dict
    note: str


@app.get("/api/codes/{cid}/history")
def clause_history(cid: str):
    from . import clause_versions as cv
    try:
        return cv.history(cid)
    except KeyError:
        raise HTTPException(404, "no such clause")


@app.post("/api/codes/{cid}/versions")
def clause_save(cid: str, body: ClauseIn, u: dict = Depends(auth.need("admin"))):
    from . import clause_versions as cv
    from .twin import model as _m
    try:
        out = cv.save(cid, body.record, body.note, u.get("name") or "office")
    except KeyError:
        raise HTTPException(404, "no such clause")
    except ValueError as e:
        raise HTTPException(400, str(e))
    _m._REV.clear()                 # findings re-cite the new wording
    return out


@app.post("/api/codes/{cid}/revert/{to}")
def clause_revert(cid: str, to: int, u: dict = Depends(auth.need("admin"))):
    from . import clause_versions as cv
    from .twin import model as _m
    try:
        out = cv.revert(cid, to, u.get("name") or "office")
    except KeyError:
        raise HTTPException(404, "no such clause or version")
    except ValueError as e:
        raise HTTPException(400, str(e))
    _m._REV.clear()
    return out


@app.get("/api/rules")
def get_rules(cid: str = "nh753b"):
    return current_review(cid)["rules"]


# ------------------------------------------------------------------------------------ evidence
@app.get("/api/evidence/page")
def evidence_page(file: str, page: int, boxes: str = "", search: str = "", crop: bool = False, zoom: float = 1.7, plain: bool = False, cid: str | None = None):
    bx = json.loads(boxes) if boxes else []
    try:
        png, meta = render_page(file, page, bx, search or None, zoom=zoom, crop=crop, plain=plain, cid=cid)
    except FileNotFoundError:
        raise HTTPException(404, "document not found")
    return Response(png, media_type="image/png", headers={"X-Meta": json.dumps(meta), "Access-Control-Expose-Headers": "X-Meta",
                                                          "Cache-Control": "max-age=3600"})


@app.get("/api/evidence/sheet")
def evidence_sheet(file: str, sheet: str, cell: str = "A1", full: bool = False, cid: str | None = None):
    try:
        return sheet_window(file, sheet, cell, full=full, cid=cid)
    except FileNotFoundError:
        raise HTTPException(404, "workbook not found")


@app.get("/api/coverage")
def get_coverage(cid: str = "nh753b"):
    c = current_review(cid).get("coverage")
    if not c:
        raise HTTPException(404, "this package was reviewed before coverage was recorded; upload it again")
    return {"docs": c["docs"], "queue": c["queue"]}


@app.get("/api/coverage/page")
def get_coverage_page(file: str, page: int, cid: str = "nh753b"):
    r = current_review(cid)
    path = find_file(file, cid)
    if not r.get("coverage") or not path or path.suffix.lower() != ".pdf":
        raise HTTPException(404, "page not found")
    try:
        return coverage.page_view(r, path, file, page)
    except IndexError:
        raise HTTPException(404, "page not found")


@app.get("/api/documents")
def documents(cid: str = "nh753b"):
    return current_review(cid)["package"]["documents"]


# ------------------------------------------------------------------------------------ road safety screen
def _safety(cid: str) -> dict:
    try:
        d = safety.audit(current_review(cid)["extracted"])
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    if d is None:
        raise HTTPException(404, "This DPR has no curve report or schedules to screen")
    return d


@app.get("/api/safety")
def get_safety(cid: str = "nh753b"):
    return {**_safety(cid), "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/safety/sheet.csv")
def get_safety_sheet(cid: str = "nh753b"):
    return Response(safety.to_csv(_safety(cid)), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=PRAMAAN_road_safety_issues.csv"})


@app.get("/api/ask")
def get_ask(q: str = Query("", max_length=300), cid: str = "nh753b"):
    """lines of the DPR that answer a question; nothing leaves this machine and no model writes the reply"""
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    return {**ask_dpr.ask(cid, q, r), "cid": cid, "synthetic": is_synthetic(cid)}


def _land(cid: str, slope: float, margin: float) -> dict:
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    try:
        points = load_corridor(cid)["points"]
    except FileNotFoundError:
        points = []       # an uploaded DPR has no ground profile
    d = land.estimate(r["extracted"], points, slope, margin)
    if d is None:
        raise HTTPException(404, "Schedule A gives no right of way, so there is nothing to estimate from")
    return {**d, "cid": cid, "synthetic": is_synthetic(cid)}


@app.get("/api/land")
def get_land(cid: str = "nh753b", slope: float = Query(2.0, ge=1, le=4), margin: float = Query(3.0, ge=0, le=15)):
    return _land(cid, slope, margin)


@app.get("/api/land/sheet.csv")
def get_land_sheet(cid: str = "nh753b", slope: float = Query(2.0, ge=1, le=4), margin: float = Query(3.0, ge=0, le=15)):
    return Response(land.to_csv(_land(cid, slope, margin)), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=PRAMAAN_land_estimate.csv"})


def _size(cid: str, ex: dict) -> tuple[float | None, int | None]:
    """length from the DPR, lanes from the corridor's description ("2L → 6L" is 6)"""
    km = (((ex.get("dpr_main") or {}).get("key_features") or {}).get("road_length") or {}).get("value")
    meta = next((c for c in list_corridors() if c["id"] == cid), {})
    lanes = max((int(n) for n in re.findall(r"(\d+)L", meta.get("lanes") or "")), default=None)
    return (km * 1000 if km else meta.get("length_m")), lanes


@app.get("/api/cost/peers")
def cost_peers(cid: str = "nh753b"):
    """this DPR's cost and rates against every other DPR read here"""
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    me = peers.profile(cid, r, _size(cid, r["extracted"])[1])
    if not me:
        raise HTTPException(404, "this DPR has no civil cost or project length")
    others, prates = [], []
    for c in list_corridors():
        if c["id"] == cid or not has_dpr(c["id"]):
            continue
        try:
            o = _review_cache(c["id"])
        except Exception:
            continue
        p = peers.profile(c["id"], o, _size(c["id"], o["extracted"])[1])
        if p:
            others.append(p)
        prates.append(peers.rates(o))
    out = peers.compare(me, others, peers.rates(r), prates)
    out["synthetic"] = is_synthetic(cid)
    return out


@app.get("/api/carbon")
def get_carbon(cid: str = "nh753b"):
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    d = carbon.estimate(r["extracted"], *_size(cid, r["extracted"]))
    if d is None:
        raise HTTPException(404, "This DPR has no bill of quantities")
    others = []
    for c in list_corridors():
        try:
            ex = current_review(c["id"])["extracted"]
            x = carbon.estimate(ex, *_size(c["id"], ex))
        except Exception:
            continue
        if x and x["per_km"]:
            others.append({"cid": c["id"], "ref": c.get("ref") or c["id"], "per_km": x["per_km"]})
    return {**d, "cid": cid, "synthetic": is_synthetic(cid), "corridors": sorted(others, key=lambda o: o["per_km"])}


@app.get("/api/export/observations.json")
def export_observations(cid: str = "nh753b"):
    """every finding of one DPR in the pramaan.observation.v1 shape"""
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    doc = interop.export(cid, r, db.get_reviews(), engine_version(), is_synthetic(cid))
    return JSONResponse(doc, headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_observations.v1.json"})


@app.get("/api/exchange")
def exchange_systems(cid: str = "nh753b"):
    from . import adapters
    try:
        has_geo = bool(load_corridor(cid).get("points"))
    except FileNotFoundError:
        has_geo = False
    return {"note": adapters.NOTE, "systems": [{"key": k, **v, "ready": k not in ("gatishakti", "bhoomirashi") or has_geo} for k, v in adapters.SYSTEMS.items()]}


@app.get("/api/exchange/{system}")
def exchange_export(system: str, request: Request, cid: str = "nh753b", slope: float = Query(2.0, ge=1, le=4), margin: float = Query(3.0, ge=0, le=15)):
    """a file for one of NHAI's systems; no live connection"""
    from . import adapters
    if system not in adapters.SYSTEMS:
        raise HTTPException(404, "unknown system")
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    syn, rv, stamp = is_synthetic(cid), db.get_reviews(), time.strftime("%Y%m%d")
    try:
        corr = load_corridor(cid)
    except FileNotFoundError:
        corr = None
    db.log("exchange file exported", {"system": system, "cid": cid}, (auth.who(request) or {}).get("name") or "office")
    if system == "pmis":
        return JSONResponse(adapters.pmis(cid, r, rv, engine_version(), syn, corr), headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_pmis_{stamp}.json"})
    if system == "eoffice":
        u = auth.who(request) or {}
        return Response(adapters.eoffice_zip(cid, r, rv, engine_version(), syn, u.get("name")), media_type="application/zip",
                        headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_eoffice_{stamp}.zip"})
    if not corr or not corr.get("points"):
        raise HTTPException(404, "This DPR has no alignment to place on a map.")
    if system == "gatishakti":
        return JSONResponse(adapters.gatishakti(cid, r, rv, corr["points"], syn), media_type="application/geo+json",
                            headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_{stamp}.geojson"})
    d = _land(cid, slope, margin)
    return Response(adapters.bhoomirashi_csv(d, corr["points"], syn), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_land_{stamp}.csv"})


@app.get("/api/schema/observation.v1.json")
def observation_schema():
    return interop.SCHEMA


@app.get("/api/warehouse")
def warehouse_info():
    warehouse.ensure()
    return {"tables": warehouse.tables(), "queries": [{k: q[k] for k in ("key", "title", "params", "chart", "sql")} for q in warehouse.QUERIES], "limit": warehouse.LIMIT}


class SqlIn(BaseModel):
    sql: str
    params: dict = {}


@app.get("/api/warehouse/dashboard")
def warehouse_dashboard():
    warehouse.ensure()
    return warehouse.dashboard()


@app.get("/api/warehouse/postgres.sql")
def warehouse_postgres():
    """the warehouse as a PostgreSQL script, for NIC's database servers and the PMIS"""
    warehouse.ensure()
    return Response(warehouse.postgres_sql(), media_type="application/sql; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="pramaan_warehouse.sql"'})


@app.get("/api/warehouse/powerbi.zip")
def warehouse_powerbi():
    warehouse.ensure()
    return Response(warehouse.power_bi(), media_type="application/zip",
                    headers={"Content-Disposition": f"attachment; filename=PRAMAAN_warehouse_{time.strftime('%Y%m%d')}.zip"})


@app.get("/odata/")
@app.get("/odata")
def odata_service(request: Request):
    from . import odata
    return JSONResponse(odata.service(str(request.base_url) + "odata/"), headers={"OData-Version": "4.0"})


@app.get("/odata/$metadata")
def odata_metadata():
    from . import odata
    return Response(odata.metadata(), media_type="application/xml", headers={"OData-Version": "4.0"})


@app.get("/odata/{table}")
def odata_rows(table: str, request: Request):
    from . import odata
    q = request.query_params
    try:
        top = int(q["$top"]) if "$top" in q else None
        out = odata.rows(table, str(request.base_url) + "odata/", top, int(q.get("$skip", 0)), q.get("$select"))
    except KeyError:
        raise HTTPException(404, "no such table")
    except ValueError as e:
        raise HTTPException(400, str(e))
    return JSONResponse(out, headers={"OData-Version": "4.0"})


@app.post("/api/warehouse/query")
def warehouse_query(body: SqlIn):
    warehouse.ensure()
    try:
        return warehouse.run(body.sql, body.params)
    except warehouse.QueryError as e:
        raise HTTPException(400, str(e))


def _reviewed() -> list[dict]:
    """every DPR with a review: the corridors, and packages that arrived through the inbox, with their office and PIU"""
    from . import intake
    meta = intake.meta()
    out = []
    for c in list_corridors():
        try:
            r = _review_cache(c["id"])
        except Exception:
            continue
        out.append({"cid": c["id"], "name": c.get("ref") or c["id"], "synthetic": is_synthetic(c["id"]), "observations": r["observations"], **_office(meta.get(c["id"]))})
    for row in intake.rows():
        if row["status"] != "reviewed" or not row["cid"]:
            continue
        try:
            r = _review_cache(row["cid"])
        except Exception:
            continue
        m = meta.get(row["cid"]) or {}
        out.append({"cid": row["cid"], "name": f"{m.get('project') or row['project']} · {row['submission']}", "synthetic": "synthetic" in (m.get("project") or row["project"]).lower(),
                    "observations": r["observations"], **_office(m)})
    return out


def _office(m: dict | None) -> dict:
    return {"office": (m or {}).get("office"), "piu": (m or {}).get("piu")}


@app.get("/api/workload")
def get_workload():
    dprs = _reviewed()
    return workload.board(dprs, db.get_reviews(), db.received([d["cid"] for d in dprs]), db.audit(100000), sla_days=db.get_setting("sla_days", workload.SLA_DAYS))


class SlaIn(BaseModel):
    days: int


@app.post("/api/workload/sla")
def set_sla(body: SlaIn, _u: dict = Depends(auth.need("admin"))):
    if not 1 <= body.days <= 365:
        raise HTTPException(400, "days must be 1 to 365")
    db.set_setting("sla_days", body.days)
    db.log("sla_changed", {"days": body.days})
    return {"sla_days": body.days}


@app.get("/api/accuracy/extraction")
def accuracy_extraction():
    """fields read from each synthetic DPR against what the generator wrote"""
    from . import dprgen, extract_eval
    cids = [c["id"] for c in list_corridors() if c["id"] in dprgen.PROFILES and has_dpr(c["id"])]
    return extract_eval.evaluate(cids)


@app.get("/api/accuracy/tables")
def accuracy_tables():
    """cell accuracy of two table readers against tables the synthetic generator printed"""
    from . import table_eval
    cids = [c["id"] for c in list_corridors() if is_synthetic(c["id"])]
    key = ("tables", tuple(cids))
    if key not in _ACC:
        r = table_eval.evaluate(cids)
        for v in r["readers"].values():
            v.pop("tables")
        _ACC[key] = r
    return _ACC[key]


@app.get("/api/accuracy/ocr")
def accuracy_ocr():
    """character and word error rates of the drawing OCR on scanned synthetic sheets, clean and degraded"""
    from . import ocr_eval
    cids = [c["id"] for c in list_corridors() if is_synthetic(c["id"]) and "-" not in c["id"]]
    r = ocr_eval.cached(cids)
    return {k: v for k, v in r.items() if k != "per_sheet"} | {"per_sheet": [{"cid": x["cid"], **{c: x[c] for c in ("clean", "degraded")}} for x in r.get("per_sheet", [])]}


_ACC: dict = {}


@app.get("/api/accuracy/layout")
def accuracy_layout():
    """the drawing layout model's measured scores"""
    from . import layout_model
    m = layout_model.load()
    if not m:
        raise HTTPException(404, "The layout model has not been trained. Run backend/scripts/train_layout.py.")
    return m["report"]


@app.get("/api/drawings/layout")
def drawing_layout(file: str, page: int, cid: str = "nh753b"):
    """each line of text on a drawing sheet labelled by the layout model"""
    from . import layout_model
    p = find_file(file, cid)
    if not p or p.suffix.lower() != ".pdf":
        raise HTTPException(404, "no such drawing file in this DPR")
    try:
        return {"file": p.name, "page": page, "lines": layout_model.predict(p, page)}
    except FileNotFoundError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/accuracy/precision")
def accuracy_precision():
    """how many decided findings officers accepted, with a 90 % interval"""
    from . import extract_eval
    revs = db.get_reviews()
    dec = [{"area": o.get("area") or "other", "accepted": revs[o["id"]]["status"] in ("accepted", "modified")}
           for d in _reviewed() for o in d["observations"] if o["id"] in revs and revs[o["id"]]["status"] in ("accepted", "modified", "rejected")]
    return {"by_area": extract_eval.precision(dec), "raised": sum(len(d["observations"]) for d in _reviewed())}


@app.get("/api/screens")
def site_screens(cid: str = "nh753b"):
    """waterway and railway crossings and heritage near the alignment, from OSM, against Schedule B's structures"""
    from . import screens
    if not screens.available(cid):
        raise HTTPException(404, "No OpenStreetMap data for this corridor yet. Run backend/scripts/fetch_osm.py.")
    try:
        r = current_review(cid)
    except KeyError:
        r = None
    out = screens.screen(cid, r)
    out["synthetic"] = is_synthetic(cid)
    out["forest"] = screens.forest(cid) if screens.forest_available(cid) else None
    out["wet"] = screens.wet(cid) if screens.wet_available(cid) else None
    return out


@app.get("/api/memo.html", response_class=HTMLResponse)
def observation_memo(request: Request, cid: str = "nh753b", lang: str = "bi"):
    """the memo to the consultant: accepted observations, or every pending one while none is decided"""
    from . import memo
    if lang not in ("bi", "en"):
        raise HTTPException(400, "lang is bi or en")
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    u = auth.who(request) or {}
    return HTMLResponse(memo.render(r, db.get_reviews(), lang, is_synthetic(cid), u.get("name")))


@app.get("/api/graph")
def knowledge_graph():
    """codes, clauses, rules, documents and DPRs, and how they connect"""
    from . import graph
    from .config import DOC_ROLES
    return graph.build(RULES, CODES, _reviewed(), DOC_ROLES)


@app.get("/api/voice")
def voice_status():
    from . import voice
    return {"available": voice.available(), "model": "whisper-base", "local": True}


@app.post("/api/voice")
async def voice_to_text(file: UploadFile = File(...), lang: str = Form("")):
    """a spoken question to text, on this machine"""
    from . import voice
    if not voice.available():
        raise HTTPException(503, "Voice input needs faster-whisper and the whisper-base model in data/models. See app/voice.py.")
    try:
        return voice.transcribe(await file.read(), lang or None)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception:
        raise HTTPException(400, "The recording could not be read.")


@app.get("/api/entities")
def dpr_entities(cid: str = "nh753b", limit: int = Query(30, ge=1, le=200)):
    """chainages, codes, clauses, quantities, layers, structures and lane counts named in the DPR, read on this machine"""
    from . import ask as _ask, ner
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    gold = Path(__file__).resolve().parents[1] / "tests" / "data" / "ner_gold.jsonl"
    ev = None
    if gold.exists():
        sc = ner.score([json.loads(x) for x in gold.read_text("utf-8").splitlines() if x.strip()])
        ev = {k: sc[k] for k in ("precision", "recall", "sentences")}
    rows = _ask.rows(cid, r)
    return {"cid": cid, "lines": len(rows), "entities": ner.index(rows, limit), "method": "rules", "evaluation": ev, "synthetic": is_synthetic(cid)}


@app.post("/api/agents/run")
def agents_run(cid: str = "nh753b", _u: dict = Depends(auth.need("officer"))):
    """start an agentic review of one DPR; poll /api/agents/run/{id} for its trace"""
    from . import agents
    if not has_dpr(cid):
        raise HTTPException(404, "no DPR for this corridor")
    if any(r["cid"] == cid and r["status"] == "running" for r in agents.RUNS.values()):
        raise HTTPException(409, "A run for this DPR is already going.")
    return {"id": agents.start(cid)}


@app.get("/api/agents/run/{rid}")
def agents_trace(rid: str):
    from . import agents
    r = agents.RUNS.get(rid)
    if not r:
        raise HTTPException(404, "no such run (runs are kept for an hour)")
    return r


@app.get("/api/memo.docx")
def observation_memo_docx(request: Request, cid: str = "nh753b", lang: str = "bi"):
    """the memo as a Word file for an eOffice eFile"""
    from . import memo
    if lang not in ("bi", "en"):
        raise HTTPException(400, "lang is bi or en")
    try:
        r = current_review(cid)
    except KeyError:
        raise HTTPException(404, "no DPR for this corridor")
    u = auth.who(request) or {}
    data = memo.docx(r, db.get_reviews(), lang, is_synthetic(cid), u.get("name"))
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": f"attachment; filename=PRAMAAN_{cid}_memo_{lang}_{time.strftime('%Y%m%d')}.docx"})


@app.get("/api/sources")
def data_sources():
    """every outside dataset, its terms, and whether it is on this machine"""
    from . import sources
    return {"sources": sources.rows()}


@app.get("/api/calibration")
def severity_calibration():
    """what officers' decisions say about each rule's severity"""
    fs = [{"id": o["id"], "rule_id": o["rule_id"], "severity": o["severity"]} for d in _reviewed() for o in d["observations"]]
    return calibrate.calibrate(fs, db.get_reviews(), {r.id: r.title for r in RULES})


class BatchIn(BaseModel):
    workers: int | None = None


@app.post("/api/reviews/refresh")
def reviews_refresh(body: BatchIn, _u: dict = Depends(auth.need("admin"))):
    """review every corridor's DPR again from its files, in parallel"""
    cids = [c["id"] for c in list_corridors() if has_dpr(c["id"]) and not c["id"].startswith("up-")]
    db.log("reviews_refresh", {"dprs": len(cids), "workers": body.workers})
    return batch.start(cids, body.workers)


@app.get("/api/reviews/refresh")
def reviews_refresh_state():
    return batch.STATE


@app.get("/api/rulepacks")
def rulepacks_list():
    return {"active": rpacks.active_name(), "packs": rpacks.names(),
            "rules": [{"id": r.id, "title": r.title, "area": r.area} for r in RULES],
            "params": [{"key": k, "default": v[0], "min": v[1], "max": v[2], "unit": v[3], "about": v[4]} for k, v in rpacks.PARAMS.items()]}


@app.get("/api/rulepacks/{name}")
def rulepack_text(name: str):
    try:
        return {"name": name, "text": rpacks.text_of(name), "builtin": name == "default"}
    except (KeyError, rpacks.PackError):
        raise HTTPException(404, "no such pack")


class PackIn(BaseModel):
    text: str = ""
    cid: str = "nh275"
    name: str = ""


def _tally(res: dict) -> dict:
    from collections import Counter
    return {"total": len(res["observations"]), "by_severity": dict(Counter(o["severity"] for o in res["observations"])),
            "by_rule": dict(Counter(o["rule_id"] for o in res["observations"]))}


class SorIn(BaseModel):
    csv: str
    source: str
    tolerance: float = 0.15


@app.post("/api/rulepacks/sor")
def rulepack_sor(body: SorIn):
    """a schedule-of-rates CSV as the sor: section of a rule pack, for the editor; nothing is saved"""
    import yaml
    try:
        sor = rpacks.sor_from_csv(body.csv, body.source.strip(), body.tolerance)
    except rpacks.PackError as e:
        return {"ok": False, "errors": e.errors}
    text = "# Schedule of rates loaded from a CSV. Findings cite the source named here.\n" + yaml.safe_dump({"sor": sor}, sort_keys=False, allow_unicode=True, width=200)
    return {"ok": True, "errors": [], "yaml": text, "items": len(sor["items"])}


@app.post("/api/rulepacks/check")
def rulepack_check(body: PackIn):
    """validate a pack and show what it would change on one DPR, without saving anything"""
    try:
        pack = rpacks.parse(body.text)
    except rpacks.PackError as e:
        return {"ok": False, "errors": e.errors}
    try:
        ex = current_review(body.cid)["extracted"]
    except KeyError:
        return {"ok": True, "errors": [], "preview": None}
    from .rules.engine import run_rules
    a, b = _tally(run_rules(ex, pack=rpacks.load(rpacks.active_name()))), _tally(run_rules(ex, pack=pack))
    title = {r.id: r.title for r in RULES}
    changed = [{"id": k, "title": title.get(k, k), "before": a["by_rule"].get(k, 0), "after": b["by_rule"].get(k, 0)}
               for k in sorted(set(a["by_rule"]) | set(b["by_rule"])) if a["by_rule"].get(k, 0) != b["by_rule"].get(k, 0)]
    return {"ok": True, "errors": [], "preview": {"cid": body.cid, "before": a, "after": b, "changed": changed}}


@app.post("/api/rulepacks")
def rulepack_save(body: PackIn, _u: dict = Depends(auth.need("admin"))):
    try:
        d = rpacks.save(body.text)
    except rpacks.PackError as e:
        raise HTTPException(400, {"errors": e.errors})
    db.log("rulepack_saved", {"name": d["name"], "sha1": __import__("hashlib").sha1(body.text.encode()).hexdigest()})
    return {"name": d["name"], "packs": rpacks.names()}


@app.post("/api/rulepacks/activate")
def rulepack_activate(body: PackIn, _u: dict = Depends(auth.need("admin"))):
    try:
        rpacks.activate(body.name)
    except (KeyError, rpacks.PackError) as e:
        raise HTTPException(400, str(e))
    from .twin import model as _m
    _m._REV.clear()                 # every review is re-run with the new pack on next use
    db.log("rulepack_activated", {"name": body.name, "engine": engine_version()})
    return {"active": body.name, "engine": engine_version()}


@app.get("/api/circulars")
def list_circulars():
    from . import circulars
    return {"circulars": circulars.all_(), "active_pack": rpacks.active_name(), "packs": rpacks.names()}


@app.post("/api/circulars")
async def add_circular(number: str = Form(...), date: str = Form(...), subject: str = Form(...), issued_by: str = Form(""), pack: str = Form(""),
                       file: UploadFile | None = File(None), u: dict = Depends(auth.need("admin"))):
    from . import circulars
    pdf = await file.read() if file else None
    if pdf and len(pdf) > 30_000_000:
        raise HTTPException(413, "The PDF is larger than 30 MB.")
    try:
        return circulars.add(number, date, subject, issued_by, pack or None, pdf, u.get("name") or "office")
    except (ValueError, KeyError, rpacks.PackError) as e:
        raise HTTPException(400, str(e))


@app.get("/api/circulars/{cid}.pdf")
def circular_pdf(cid: str):
    from . import circulars
    c = circulars.get(cid) if circulars.ID.match(cid) else None
    if not c or not c["file"]:
        raise HTTPException(404, "no PDF for this circular")
    return FileResponse(circulars.DIR / c["file"], media_type="application/pdf")


@app.get("/api/circulars/{cid}/mentions")
def circular_mentions(cid: str):
    from . import circulars
    if not circulars.ID.match(cid):
        raise HTTPException(404, "no such circular")
    try:
        return circulars.mentions(cid)
    except KeyError:
        raise HTTPException(404, "no such circular")


@app.post("/api/circulars/{cid}/apply")
def apply_circular(cid: str, u: dict = Depends(auth.need("admin"))):
    from . import circulars
    ex, titles = {}, {}
    for c in list_corridors():
        if not has_dpr(c["id"]):
            continue
        try:
            ex[c["id"]] = _review_cache(c["id"])["extracted"]
            titles[c["id"]] = c.get("ref") or c["id"]
        except Exception:
            continue
    try:
        rep = circulars.apply(cid, ex, titles, u.get("name") or "office")
    except KeyError:
        raise HTTPException(404, "no such circular")
    except (ValueError, rpacks.PackError) as e:
        raise HTTPException(400, str(e))
    from .twin import model as _m
    _m._REV.clear()
    return rep


@app.get("/api/consultants")
def get_consultants():
    return consultants.scorecard(db.get_reviews())


# ------------------------------------------------------------------------------------ DPR revisions
def _compare(old: str, new: str) -> dict:
    if old == new:
        raise HTTPException(400, "choose two different versions")
    return revisions.compare(old, new, db.get_reviews())


@app.get("/api/revisions")
def revision_list(cid: str = "nh753b"):
    return revisions.versions(cid)


@app.get("/api/revisions/compare")
def revision_compare(old: str, new: str):
    return _compare(old, new)


@app.get("/api/revisions/sheet.csv")
def revision_sheet(old: str, new: str):
    return Response(revisions.to_csv(_compare(old, new)), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="pramaan-compliance.csv"'})


# ------------------------------------------------------------------------------------ pipeline jobs
def _job_runner(job_id: str, folder: Path | None):
    job = JOBS[job_id]

    def prog(stage, frac, msg, **data):
        job["events"].append({"t": time.time(), "stage": stage, "frac": round(frac, 3), "msg": msg, **({"data": data} if data else {})})
        job["stage"], job["frac"], job["msg"] = stage, frac, msg

    try:
        cid = job["cid"]
        res = run_review(folder, progress=prog, cid=cid, name=job["name"] if folder else None)
        docs = res["package"]["documents"]
        if not any(d["role"] != "unknown" and not d.get("error") and any(d["entities"].values()) for d in docs):  # an unread package must never look like a clean one
            raise ValueError("no readable DPR documents in this package")
        job["unread"] = [d["file"] for d in docs if d.get("error")]
        job["result_summary"] = res["summary"]
        save_review(cid, res)
        job["status"] = "done"
        from . import webhooks
        webhooks.fire(cid, res, job_id)
        db.log("pipeline_run", {"job": job_id, "summary": res["summary"]})
    except Exception as e:
        job["status"] = "error"
        job["msg"] = f"{type(e).__name__}: {e}"


def _review_folder(src: Path, name: str) -> tuple[str, str | None]:
    """copy a package into PRAMAAN's store and review it now, in this thread, as an upload is; for the inbox watcher"""
    from . import intake
    jid = uuid.uuid4().hex[:10]
    folder = UPLOADS / jid
    folder.mkdir(parents=True, exist_ok=True)
    for f in intake._files(src):
        shutil.copy2(f, folder / f.name)
    JOBS[jid] = {"id": jid, "status": "running", "events": [], "stage": "queued", "frac": 0, "msg": "", "name": name, "cid": f"up-{jid}", "started": time.time(), "intake": True}
    _job_runner(jid, folder)
    return f"up-{jid}", (JOBS[jid]["msg"] if JOBS[jid]["status"] != "done" else None)


@app.get("/api/intake")
def intake_list():
    from . import intake
    return {"inbox": str(intake.inbox()), "watching": intake.inbox().is_dir(), "settle_s": intake.SETTLE, "every_s": intake.EVERY, "rows": intake.rows()}


@app.post("/api/intake/scan")
def intake_scan(_u: dict = Depends(auth.need("officer"))):
    from . import intake
    return {"taken": intake.scan()}


class MetaIn(BaseModel):
    project: str | None = None
    office: str | None = None
    piu: str | None = None
    consultant: str | None = None
    contract: str | None = None


@app.get("/api/dpr-meta")
def dpr_meta_all():
    from . import intake
    return intake.meta()


@app.post("/api/dpr-meta/{cid}")
def dpr_meta_set(cid: str, body: MetaIn, u: dict = Depends(auth.need("officer"))):
    from . import intake
    if not has_dpr(cid):
        raise HTTPException(404, "no DPR for this corridor")
    intake.set_meta(cid, body.model_dump(), u.get("name") or "office")
    return intake.meta().get(cid)


@app.post("/api/jobs/run-sample")
def run_sample(cid: str = "nh753b", _u: dict = Depends(auth.need("officer"))):
    """re-run the review of a package PRAMAAN already holds"""
    if not has_dpr(cid):
        raise HTTPException(404, "no DPR for this corridor")
    folder = None
    name = "NH-753B sample DPR"
    if cid != "nh753b":
        r = current_review(cid)
        folder, name = package_folder(cid), r["package"]["name"]
    jid = uuid.uuid4().hex[:10]
    JOBS[jid] = {"id": jid, "status": "running", "events": [], "stage": "queued", "frac": 0, "msg": "", "name": name, "cid": cid, "started": time.time()}
    threading.Thread(target=_job_runner, args=(jid, folder), daemon=True).start()
    return {"job": jid, "cid": cid}


@app.post("/api/jobs/upload")
async def upload(files: list[UploadFile] = File(...), _u: dict = Depends(auth.need("officer"))):
    jid = uuid.uuid4().hex[:10]
    folder = UPLOADS / jid
    folder.mkdir(parents=True, exist_ok=True)
    for f in files:
        name = Path(f.filename).name
        with open(folder / name, "wb") as out:
            shutil.copyfileobj(f.file, out)
    JOBS[jid] = {"id": jid, "status": "running", "events": [], "stage": "queued", "frac": 0, "msg": "", "name": f"Uploaded package ({len(files)} files)", "cid": f"up-{jid}",
                 "files": [Path(f.filename).name for f in files]}
    threading.Thread(target=_job_runner, args=(jid, folder), daemon=True).start()
    return {"job": jid, "cid": f"up-{jid}", "classified": discover(folder)}


@app.get("/api/jobs/{jid}")
def job(jid: str):
    if jid not in JOBS:
        raise HTTPException(404)
    return JOBS[jid]


@app.get("/api/jobs/{jid}/review")
def job_review(jid: str):
    cid = JOBS.get(jid, {}).get("cid", f"up-{jid}")
    if not has_dpr(cid):
        raise HTTPException(404)
    return get_review(cid)


@app.websocket("/ws/jobs/{jid}")
async def ws_job(ws: WebSocket, jid: str):
    await ws.accept()
    sent = 0
    try:
        while True:
            j = JOBS.get(jid)
            if not j:
                await ws.send_json({"error": "unknown job"})
                break
            ev = j["events"][sent:]
            sent += len(ev)
            await ws.send_json({"status": j["status"], "stage": j["stage"], "frac": j["frac"], "msg": j["msg"], "events": ev,
                                "summary": j.get("result_summary")})
            if j["status"] in ("done", "error"):
                break
            await asyncio.sleep(0.15)
    except WebSocketDisconnect:
        pass


# ------------------------------------------------------------------------------------ benchmark & reports
_BENCH = {}


@app.get("/api/benchmark")
def benchmark(refresh: bool = False):
    p = CACHE / "benchmark.json"
    key = f"{engine_version()}:{has_dpr('nh753b')}:{BENCH_VERSION}"
    res = json.loads(p.read_text("utf-8")) if p.exists() and not refresh else {}
    if res.get("key") != key:
        res = {**run_benchmark(), "drawings": score_drawings(), "boq": score_boq(), "key": key}
        p.write_text(json.dumps(res), "utf-8")
    reviews = db.get_reviews()
    acc = sum(1 for r in reviews.values() if r["status"] in ("accepted", "modified"))
    rej = sum(1 for r in reviews.values() if r["status"] == "rejected")
    res["officer_precision"] = {"accepted": acc, "rejected": rej, "precision": round(acc / (acc + rej), 3) if acc + rej else None}
    return res


def _review_or_none():
    try:
        r = get_review()
        return r if r.get("observations") else None
    except Exception:
        return None


@app.get("/api/report/summary")
def report_summary():
    return portfolio_report.summary_json(_review_or_none())


@app.get("/api/report/xlsx")
def report_xlsx():
    rv = _review_or_none()
    data = portfolio_report.render_xlsx(portfolio_report.build(rv), rv)
    return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename=PRAMAAN_Portfolio_Report_{time.strftime('%Y%m%d')}.xlsx"})


@app.get("/api/report/html", response_class=HTMLResponse)
def report_page():
    rv = _review_or_none()
    return portfolio_report.render_html(portfolio_report.build(rv), rv)


# ------------------------------------------------------------------------------------ submission documents
@app.get("/api/submission")
def get_submission():
    return submission.summary()


@app.get("/api/submission/{key}")
def submission_file(key: str):
    p = submission.path(key)
    if not p:
        raise HTTPException(404, "no such document")
    return FileResponse(p, filename=p.name, content_disposition_type="inline" if p.suffix in (".pdf", ".json") else "attachment")


# ------------------------------------------------------------------------------------ digital twin
def _known(cid: str):
    if not any(c["id"] == cid for c in list_corridors()):
        raise HTTPException(404, "unknown corridor")


@app.get("/api/twin/corridors")
def corridors():
    return HUB.portfolio()


@app.get("/api/twin/{cid}/model")
def twin_model(cid: str):
    _known(cid)
    m = build_model(cid)
    obs = []
    if has_dpr(cid):
        for o in get_review(cid)["observations"]:
            if o["ch_from"] is not None:
                obs.append({k: o[k] for k in ("id", "severity_final", "title", "ch_from", "ch_to", "area", "rule_id", "status")})
    return {**m, "observations": obs}


@app.get("/api/twin/{cid}/geometry")
def twin_geometry(cid: str, step: float = 20.0):
    _known(cid)
    return geometry(cid, step)


@app.get("/api/twin/{cid}/state")
def twin_state(cid: str, near: float | None = None):
    _known(cid)
    return HUB.get(cid).state(detail=True, near=near)


@app.get("/api/twin/{cid}/scurve")
def twin_scurve(cid: str):
    _known(cid)
    return HUB.get(cid).scurve()


@app.get("/api/twin/{cid}/timeline")
def twin_timeline(cid: str):
    _known(cid)
    return lab.timeline(HUB.get(cid))


@app.get("/api/twin/{cid}/pavement")
def twin_pavement(cid: str):
    _known(cid)
    out = lab.pavement(current_review(cid)["extracted"]) if has_dpr(cid) else None
    if out is None:
        raise HTTPException(404, "This DPR does not give enough to model its pavement")
    return out


@app.post("/api/twin/speed")
def twin_speed(days_per_sec: float = Query(0.08, ge=0, le=5)):
    HUB.speed = days_per_sec
    return {"speed": HUB.speed}


@app.post("/api/twin/reset")
def twin_reset():
    """rewind every corridor's simulated feed to its live-construction window"""
    HUB.reset()
    return {"ok": True}


@app.websocket("/ws/twin/{cid}")
async def ws_twin(ws: WebSocket, cid: str):
    await ws.accept()
    if not any(c["id"] == cid for c in list_corridors()):
        await ws.close(code=4404)
        return
    sim = HUB.get(cid)
    ctx = {"near": None}

    async def reader():
        try:
            while True:
                msg = await ws.receive_json()
                if "near" in msg:
                    ctx["near"] = msg["near"]
        except Exception:
            pass

    task = asyncio.create_task(reader())
    try:
        while True:
            await ws.send_json(sim.state(detail=True, near=ctx["near"]))
            await asyncio.sleep(1.0)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        task.cancel()


# ------------------------------------------------------------------------------------ decision support
from .advisor import AdvisorIn, advise, defaults as advisor_defaults  # noqa: E402


@app.get("/api/advisor/defaults")
def advisor_defaults_ep(cid: str | None = None, part: str | None = None, emb_height: float | None = None, kind: str | None = None, progress: float | None = None):
    p = {"emb_height": emb_height, "kind": kind, "progress": progress or 0} if part else None
    return advisor_defaults(cid, p)


@app.post("/api/advisor")
def advisor_ep(body: AdvisorIn):
    return advise(body)


# ------------------------------------------------------------------------------------ fix proposals and twin stories
from . import fixes  # noqa: E402


@app.get("/api/risk/{obs_id}")
def risk_one(obs_id: str):
    from . import risk
    try:
        cid = find_obs(obs_id)
        return risk.explain(get_review(cid), obs_id, cid)
    except KeyError:
        raise HTTPException(404, "observation not found")


@app.get("/api/fix")
def fix_coverage(cid: str = "nh753b"):
    return fixes.coverage(current_review(cid))


@app.get("/api/fix/{obs_id}")
def fix_one(obs_id: str):
    try:
        cid = find_obs(obs_id)
        return {**fixes.propose(get_review(cid), obs_id, cid), "cid": cid}
    except KeyError:
        raise HTTPException(404, "observation not found")


# ------------------------------------------------------------------------------------ memo text for a finding
from . import writer  # noqa: E402


def _obs(obs_id: str) -> dict:
    try:
        return next(o for o in _review_cache(find_obs(obs_id))["observations"] if o["id"] == obs_id)
    except KeyError:
        raise HTTPException(404, "observation not found")


@app.get("/api/draft/{obs_id}")
def get_draft(obs_id: str):
    return writer.draft(_obs(obs_id))


@app.post("/api/draft/{obs_id}")
def write_draft(obs_id: str, _u: dict = Depends(auth.need("officer"))):
    return writer.write(_obs(obs_id))


# ------------------------------------------------------------------------------------ assistant (local LLM, grounded)
from . import chat as chatbot  # noqa: E402


class ChatIn(BaseModel):
    messages: list[dict]
    context: dict = {}


@app.post("/api/chat")
def chat_ep(body: ChatIn):
    def gen():
        for ev in chatbot.answer(body.messages, body.context):
            yield json.dumps(ev, ensure_ascii=False) + chr(10)
    return StreamingResponse(gen(), media_type="application/x-ndjson")


@app.get("/api/chat/health")
def chat_health():
    return chatbot.health()


# ------------------------------------------------------------------------------------ tiles (cached proxy)
TILE_SRC = {
    "imagery": "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    "terrain": "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
}
_session = requests.Session()
_session.headers["User-Agent"] = "pramaan-dpr-twin/1.0"
# Some networks resolve IPv6 but never answer on it: requests then waits the whole timeout on every tile, three times,
# and the twin sits on "Loading terrain" for minutes. Tiles are fetched over IPv4 only.
import urllib3.util.connection as _u3c  # noqa: E402
_u3c.HAS_IPV6 = False


@app.get("/api/tiles/{layer}/{z}/{x}/{y}")
def tiles(layer: str, z: int, x: int, y: int):
    if layer not in TILE_SRC:
        raise HTTPException(404)
    d = CACHE / "tiles" / layer / str(z) / str(x)
    d.mkdir(parents=True, exist_ok=True)
    ext = "png" if layer == "terrain" else "jpg"
    f = d / f"{y}.{ext}"
    if not f.exists():
        last = None
        for attempt in range(2):
            try:
                with privacy.tile_request():
                    r = _session.get(TILE_SRC[layer].format(z=z, x=x, y=y), timeout=(4, 12))
                if r.ok:
                    f.write_bytes(r.content)
                    break
                last = HTTPException(r.status_code)
            except requests.RequestException as e:
                last = HTTPException(502, str(e))
            time.sleep(0.3 * (attempt + 1))
        else:
            raise last
    return Response(f.read_bytes(), media_type=f"image/{'png' if ext == 'png' else 'jpeg'}", headers={"Cache-Control": "max-age=604800"})


# ------------------------------------------------------------------------------------ overrun predictor
from .ml import overrun  # noqa: E402


class OverrunIn(BaseModel):
    name: str = ""
    agency: str = "NHAI"
    state: str
    cost_cr: float
    duration_months: float
    length_km: float | None = None
    lanes: float | None = None
    greenfield: bool | None = None
    bypass: bool | None = None
    bridge: bool | None = None
    elevated: bool | None = None
    tunnel: bool | None = None
    hill_road: bool | None = None
    rehab: bool | None = None
    balance_work: bool | None = None
    package: bool | None = None
    paved_shoulder: bool | None = None
    bharatmala: bool | None = None
    connectivity: bool | None = None


@app.get("/api/overrun/info")
def overrun_info():
    if not overrun.available():
        raise HTTPException(503, "overrun model not trained: run python -m app.ml.overrun train")
    return overrun.info()


@app.post("/api/overrun/explain")
def overrun_explain(body: OverrunIn):
    if not overrun.available():
        raise HTTPException(503, "overrun model not trained: run python -m app.ml.overrun train")
    return overrun.explain(body.model_dump())


@app.get("/api/overrun/calibration")
def overrun_calibration():
    if not overrun.available():
        raise HTTPException(503, "overrun model not trained")
    return overrun.calibration()


@app.post("/api/overrun/predict")
def overrun_predict(body: OverrunIn):
    if not overrun.available():
        raise HTTPException(503, "overrun model not trained")
    if body.cost_cr <= 0 or not 3 <= body.duration_months <= 120:
        raise HTTPException(422, "cost must be positive and the construction period 3 to 120 months")
    return overrun.predict(body.model_dump())


@app.get("/api/overrun/prefill")
def overrun_prefill(cid: str = "nh753b"):
    """the predictor's inputs as this corridor's DPR states them, each with where it came from"""
    c = next((x for x in list_corridors() if x["id"] == cid), None)
    if not c:
        raise HTTPException(404, "unknown corridor")
    src: dict[str, str] = {}
    out: dict = {"name": c["name"], "agency": "NHAI", "state": (c.get("state") or "").split("/")[0].strip(),
                 "duration_months": 30.0}
    src["state"] = "Corridor record"
    src["duration_months"] = "Typical NHAI HAM/EPC construction period (edit to the contract's)"
    lanes = None
    import re as _re
    m = _re.search(r"(\d)\s*L", c.get("lanes") or "")
    if m:
        lanes = float(max(int(x) for x in _re.findall(r"(\d)\s*L", c["lanes"])))
        src["lanes"] = f"Corridor record ({c['lanes']})"
    out["lanes"] = lanes
    try:
        ex = current_review(cid)["extracted"]
        dm, sb = ex.get("dpr_main", {}), ex.get("schedule_b", {})
        tpc = (dm.get("cost_totals") or {}).get("TPC") or {}
        if tpc.get("amount"):
            out["cost_cr"] = round(tpc["amount"] / 1e7, 1)
            src["cost_cr"] = "DPR cost abstract, total project cost"
        rl = (dm.get("key_features") or {}).get("road_length") or {}
        if rl.get("value"):
            out["length_km"] = rl["value"]
            src["length_km"] = "DPR Table 6-2, road length"
        out["bypass"] = bool(sb.get("bypasses"))
        out["bridge"] = bool(sb.get("new_major_bridges"))
        out["elevated"] = bool(sb.get("flyovers"))
        for k in ("bypass", "bridge", "elevated"):
            src[k] = "Schedule B structure and bypass lists"
    except Exception:
        pass
    green = c["id"].startswith("ne") or "xpressway" in c["name"]
    out["greenfield"] = green
    out["rehab"] = not green
    src["greenfield"] = src["rehab"] = "Corridor type (expressway or widening)"
    out.setdefault("cost_cr", round(c.get("length_m", 30000) / 1000 * 25, 1))
    src.setdefault("cost_cr", "Estimate: ₹25 Cr/km (no cost in the DPR)")
    return {"cid": cid, "inputs": out, "sources": src, "synthetic": cid != "nh753b"}


# ------------------------------------------------------------------------------------ the web app, when one process serves both
# PRAMAAN_STATIC points at the built frontend (frontend/dist). Mounted last, so every /api and /ws route above wins; any
# other path the files do not hold gets index.html, for the single-page app's own routes.
_STATIC = os.environ.get("PRAMAAN_STATIC")
if _STATIC and Path(_STATIC).is_dir():
    from fastapi.staticfiles import StaticFiles
    from starlette.exceptions import HTTPException as _StarletteHTTP

    class _Spa(StaticFiles):
        async def get_response(self, path, scope):
            try:
                r = await super().get_response(path, scope)
            except _StarletteHTTP as e:
                if e.status_code != 404 or path.startswith(("api/", "ws/")):
                    raise
                return await super().get_response("index.html", scope)
            if path.startswith("assets/"):
                r.headers["Cache-Control"] = "public, max-age=2592000, immutable"
            elif r.media_type == "text/html":
                r.headers["Cache-Control"] = "no-cache"      # after a redeploy the page must name the new asset files
            return r

    app.mount("/", _Spa(directory=_STATIC, html=True), name="web")
