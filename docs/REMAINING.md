# What is left

The work still open on PRAMAAN, kept in one place so it can be picked up later. Update this file in the same commit as the work: move an item to **Done** with its commit, or delete it.

Last updated: 13 Dec 2026. Hackathon deadline: **14 Dec 2026, 11:00 AM IST**.

## 1. Next, in this order

| # | Item | Why it matters | Where |
|---|---|---|---|
| 1 | ~~Use the chainage equation in the Schedule A vs Schedule B structure rules~~ Done: CON-06 matches through the equation and compares spans only; finding counts unchanged on all 10 DPRs | Those rules compare raw chainage numbers, about 2 km apart on NH-753B, and may raise false alarms. Report how many findings change. | `backend/app/chaineq.py`, `backend/app/rules/engine.py` (SCH-, CON- structure rules) |
| 2 | Check two values against their sources | The lane capacities (18,000 / 40,000 / 60,000 / 80,000 PCU/day) and the 40 m span rule for independent proof-checking. The 40 m rule comes from a news report, not the circular. Both are labelled in the app as not yet verified. | `backend/app/rules/codes.py` (`SP84-DSV`), `backend/app/proofcheck.py` (`SOURCE`) |
| 3 | Accuracy on the real sample | `03_Accuracy_Assessment.md` has no hand-labelled gold set for NH-753B yet. Label a sample of its 158 findings as right or wrong, and report precision honestly. | `docs/03_Accuracy_Assessment.md` |
| 4 | Private submission pack | Not built yet. Keep it out of git. | `submission_private/` |
| 5 | Demo video | The script is up to date (13 Dec): theatre, structure cards and 3-D code checks are in it. The video is not recorded. | `docs/05_Demo_Script.md` |

## 1b. Done on 13 Dec 2026, from the master plan

- Drawing OCR measured: character error rate 0.4% on clean scans, 27.9% on degraded copies (Accuracy page, `ocr_eval.py`).
- Landing page Lighthouse measured and the 3-D hero deferred: desktop 79 / 100 / 100 / 100 ([LIGHTHOUSE.md](LIGHTHOUSE.md)).
- `docker compose up` verified on Colima: health, privacy badge and reviews work. Without Tesseract a scanned sheet is unread (DRG-03 says so); compose now builds with OCR.
- Read-only OData feed for Power BI; [Power BI guide](powerbi/README.md); [air-gapped install](INSTALL_AIRGAPPED.md).
- Webhooks for completed reviews and OIDC single sign-on, both off by default and named on the privacy badge.
- OpenAPI export (`docs/openapi.json`) and a typed TypeScript client (`frontend/src/lib/client.ts`).
- Design record: [directions](design/DIRECTIONS.md), [v1 system](design/DESIGN_v1.md), [principles](design/RESEARCH.md), and `/design-lab`.
- `fetch_public_data.py`, which never sends the sample DPR's alignment out.
- CON-06 uses the chainage equation.

## 1c. Master-plan items left out on purpose

- **Worker and database containers.** Reviews run in threads inside the backend and data sits in SQLite; the scale test (docs/SCALE_TEST.md) shows this is enough. Add Postgres and a job queue when several officers share one server.
- **Search reranker.** Ask the DPR already finds every answer at rank 1 on the evaluation set (MRR 1.000), so a reranker has nothing to improve there. Revisit with paraphrased questions.
- **Isolation Forest for rates.** Rates are compared across DPRs with a median-based robust z-score (`peers.py`), the other method the plan names.
- **DocLayout-YOLO and Table Transformer.** Both need PyTorch, too large for the build machine; the layout model and table reader are measured instead.
- **Rendered mock per design direction, before/after screenshots and a `.pbit` template.** See the design and Power BI documents for why.
- **Drainage adequacy from catchments, and soil.** Flood screening only; soil was declined by the owner.

## 2. Limits of what is built

Each of these works as described in the app, but has a known gap.

- **Package completeness** (`tor.py`)
  - The 26 deliverables are a general list, not one contract's terms of reference.
  - Chapters are found by matching heading text. A numbered line in the conclusions can pass for a heading, and a heading worded unusually can be missed.
- **Contract bands** (`penalty.py`)
  - Compares two versions of a DPR only. The contract compares the DPR against final figures, which do not exist at appraisal.
  - The land figure is "not stated" when the estimate has no land acquisition line, as in NH-753B.
- **Clearance register** (`clearance.py`)
  - Triggers come only from Schedule A's land table, its culverts, its structure totals and the stated realignment reason.
  - Railway crossings are seen only through the structure totals and ROB/RUB structures.
  - Utility, highway-crossing and power-line consents are not covered.
- **Chainage equation** (`chaineq.py`)
  - Linear between the anchor points the DPR states. Where a curve is improved without a stated realignment, the error grows towards the middle of the stretch.
  - It matches by kind and distance (150 m), not by span.
- **Structure cards** (`structcard.py`)
  - BOQ quantities and main-report mentions are not linked to the structure.
  - NH-753B has no GAD volume, so no card there can show a GAD disagreement.
- **Code checks in 3-D** (`codecheck.py`, `frontend/src/twin/CodeOverlay.tsx`)
  - Uses plain and rolling terrain limits only.
  - Checks sight over summit curves only. Valley curves (headlight sight distance) and sight on horizontal curves are not checked.
  - The stopping sight distance is derived from the IRC:SP:23 K-value table, not taken from the code directly.
- **Live review theatre** (`Theatre.tsx`)
  - Events are played back slower than the review actually runs; the page shows the real run time.
  - Starting a run needs the officer role.
- **Lint**: `frontend/src/twin/TwinView.tsx` carries older warnings (refs read during render, `Math.random` in render). They do not break the build.

## 3. Features not built yet

From [FEATURES_V3.md](FEATURES_V3.md). The number is the row there.

**Reading more of the package**

- 24 DXF drawing reader: text, dimensions, layers, title block.
- 25 Plan-and-profile reader: FRL, OGL and grades from the profile sheets.
- 26 PATSC presentation reader: figures on the slides against the DPR.
- 27 Schedule C reader: toll plaza, amenities, lay-byes.

**More checks**

- 13 Terrain-aware geometry limits (plain, rolling, mountainous, steep). This also lifts the first 3-D limit above.
- 19 Utility relocation plan against its estimate line.
- 20 Drift from feasibility to DPR to sanction: length, cost per km, structures, land.
- 21 Geotechnical adequacy: boreholes per major structure; tunnel baseline report and risk register.
- 22 Wayside amenity and truck lay-bye spacing against Schedule C. Needs 27.
- 47 Road safety audit observations at the same chainages as the design findings.

**Seeing it**

- 10 Chainage lanes: every document on one chainage axis, with gaps and offsets marked.
- 31 Alignment profile chart with the code limits shaded.
- 33 Evidence split view: zoom-to-box and the conflicting page side by side.
- 34 Agent trace drawn as a graph.
- 35 Rubber-stamp animation on an officer's decision.
- 36 Portfolio heat map: every DPR against every matrix parameter.
- 37 Twin that draws the DPR as submitted, with "ghosts" where documents disagree.
- 39 Section cutter: a live cross-section at any chainage from the TCS schedule.
- 40 Fly-through that stops at each Critical and Major finding, recordable as video.

**Workflow and automation**

- 9 Automatic re-check of a resubmission: resolved, persisting, new, regressed. The Revisions page compares versions, but only when someone asks.
- 46 PATSC note: the appraisal in the committee's format.
- 48 Watch folder: a DPR dropped in is reviewed without anyone asking.
- 49 Nightly portfolio sweep with a digest of what changed.

**For other users of the same engine**

- 42 Consultant self-check before submission, with a report to attach.
- 43 AE/IE check of the contractor's designs against Schedules B, C and D.
- 44 Change-of-scope detector: a revised design against the contract schedules.
- 45 Consultant scorecard across DPRs. Built only in part.

**Integration**

- 50 Parichay sign-in (SAML / OAuth) for hosting at NIC.

## 4. Rules that still apply

- Never invent data, accuracy figures, testimonials or deployments. Label synthetic and simulated data on screen.
- The NHAI sample DPR (`dpr-samples/`) is confidential: never commit it, upload it, or send it to an outside service.
- Every new backend module gets tests; all of `backend/tests` must pass before a commit.
- Open licences only; no paid APIs or cloud LLMs; no IRC/MoRTH clause wording pasted into the repo.
- Commit to `main` as SDP42 with Conventional Commits and no trailers; update FEATURES_V3.md in the same commit as a feature.
- Design: road materials from `DESIGN.md` v3, with no gradients or glows. Pages use the full width.
