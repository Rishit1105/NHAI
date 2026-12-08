# Phase 0 audit

Date: 2026-12-08. Commit audited: `c4783ad` (`main`). No application code was changed.

**Scope.** Audited on a clone without the private NH-753B sample DPR, so results cover the nine synthetic DPRs. Extraction from the real package is untested here. The browser pane was hidden, so frame rates and Lighthouse were not measured.

## 1. Summary

The rule engine, evidence links and officer workflow are solid: all 188 findings across nine DPRs carry evidence. Two faults would spoil a judge's first visit to a clean clone (B1, B2), and uploaded DPRs cannot be reviewed (B3). Drawings are not read at all, which is the largest gap against the problem statement.

## 2. What works

| Check | Result |
|---|---|
| Frontend build | Passes |
| Lint | Exits with warnings only, including missing React keys in `Observations.tsx` |
| API | 32 rules, 25 clauses, 9 corridors; main endpoints respond in under 1.5 s, apart from the failures in section 3 |
| Review | 9 DPRs, 158 pages, 188 findings, none without evidence |
| Pages | Overview, Review, Observations, Live site, Advisor, Corridors, Reports, Accuracy, Codes and Forecast render with no console errors |
| Tests | None exist |

Not exercised: Part and Story pages, Sahayak answers, and recording officer decisions. Sahayak reports no local model installed.

### Benchmark

The shipped benchmark returns **0.0% recall** here (see B2). Running the same harness, unmodified, on synthetic DPRs instead:

| DPR | Recall | Located to ±400 m |
|---|---|---|
| NE-4 | 93.1% | 85.3% |
| NH-16 | 93.1% | 86.3% |
| NH-275 | 94.1% | 85.3% |
| NH-66 | 94.1% | 88.2% |

These figures need care:
- Mutations are applied *after* extraction, so reading errors are not measured.
- The null control re-runs deterministic rules on identical data, so it can never report a false alarm. It says nothing about precision.
- A box-culvert chainage shift is missed almost every time.

## 3. Broken

| ID | Severity | Fault | Cause |
|---|---|---|---|
| B1 | Blocker | First visit shows NH-275 in the picker but 0 documents and 0 findings. Re-selecting NH-275 does nothing | `store.ts` changes `corridorId` without reloading the review, and `setCorridor` ignores the same id. `/api/review` returns 200 for an empty NH-753B |
| B2 | Blocker | Accuracy page shows 0% recall | `benchmark.py` always uses NH-753B, and skipped trials count as misses. The bad result is cached |
| B3 | Blocker | An uploaded DPR's findings cannot be opened | `Documents.tsx` never fetches the job's review. The package is also named NH-753B, and risk and fix lookups return 404 |
| B4 | High | Live twin has no data on a clean install | `requirements.txt` lists `uvicorn` without a WebSocket library |
| B5 | High | Evidence can open the wrong document | `evidence.py` finds files by bare filename, so two packages with the same filename collide |
| B6 | High | Every corridor is checked against four-lane limits, including expressways at 120 km/h | Limits are hard-coded in `engine.py`. TEC-03 partly compensates for radius |
| B7 | Medium | Spurious findings | SCH-10 pairs a 40 m gap with a stretch over 20 km away (3 findings). One escalation note is raised for both report and workbook in every DPR (18 findings) |
| B8 | Medium | `/api/twin/nh753b/model` returns 500 | Missing corridor is not handled |
| B9 | Medium | A re-run of the sample leaves the old review in memory | `main.py` clears cache key `"r"`, which does not look like the per-corridor key; confirm when fixing |
| B10 | Medium | No authentication, CORS open to all, upload size unlimited, officer name supplied by the client | Not yet built |

## 4. Traceability matrix

| Requirement | Status | Evidence or gap |
|---|---|---|
| (i) Extraction: reports, schedules, tables | Done | Extractors with page and cell provenance, tuned to one layout |
| (i) Extraction: drawings and GADs | **Missing** | Classified by filename only |
| (i) Extraction: BOQ and estimates | Partial | Abstract read; line items not read |
| (ii) Technical validation | Partial | 12 rules, four-lane limits only (B6) |
| (iii) Schedules against reports | Done | 10 rules |
| (iii) Schedules against drawings | **Missing** | Depends on drawing extraction |
| (iv) Completeness and consistency | Partial | 7 rules, no drawings or BOQ items |
| (v) Structured observations | Done | Deficiency, evidence, source, clause and action |
| Characteristic: linked evidence | Partial | Works, subject to B5; no drawing evidence |
| Characteristic: four severities | Done | Officer can re-grade |
| Characteristic: no unsupported assertions | Partial | Findings are templated; Sahayak's text is not verified claim by claim |
| Characteristic: assists, marked for review | Done | All findings start as pending review |
| Deliverable 1: concept note | **Missing** | |
| Deliverable 2: working prototype | Partial | Works on bundled DPRs; upload blocked by B3 |
| Deliverable 3: sample outputs | Partial | HTML and XLSX export exist; no curated pack |
| Deliverable 4: technical documentation | Partial | README only; accuracy figures invalid (B2) |
| Deliverable 5: source code | Done | |
| Pain 1: sample-based review | Partial | All files processed; coverage not shown |
| Pain 2: depends on the reviewer | Done | Deterministic rules |
| Pain 3: evolving codes | **Missing** | Static dictionary |
| Pain 4: BOQ errors and duplicates | Partial | Arithmetic only |

**Done 7, Partial 10, Missing 4.**

## 5. Gaps G1–G11

| Gap | Verdict |
|---|---|
| G1 Landing page | Confirmed |
| G2 Drawings | Confirmed. The synthetic DPRs also contain no drawings, so test drawings must be generated first |
| G3 BOQ | Confirmed, with a catch: synthetic BOQ quantities and rates are random, so re-derivation would flag nearly everything until the generator is fixed |
| G4 Clause library | Confirmed. 25 clauses, 7 unused by any rule. Several IRC:SP:84 entries were verified from IRC:SP:87 text |
| G5 Coverage | Confirmed |
| G6 Grounding | Partly. Findings are templated already; the gap is Sahayak and any new LLM text |
| G7 Documents | Confirmed. `docs/` is also gitignored |
| G8 Integration | Confirmed. FastAPI already serves an OpenAPI spec |
| G9 Warehouse | Confirmed |
| G10 Learning loop | Mostly confirmed. Decisions are logged and feed a global precision figure only |
| G11 Revisions | Confirmed |

Correction: the engine has 32 rules, not about 35.

## 6. Interface

- The terrain loading message can stay over the scene after the road has drawn.
- The browser tab title is "frontend".
- J/K navigation exists; A/R/M shortcuts do not.
- The build's `TwinView` chunk is 1.47 MB (485 kB gzipped), so a 3D hero must be lazy-loaded.
- `PRODUCT.md` pins a light theme and `DESIGN.md` rejects a dark 3D hero. The dark landing intro conflicts with both and needs a decision.

## 7. Proposed start to Phase 1

1. Fix B1–B5, with the first pytest tests.
2. Generate synthetic GADs and a consistent BOQ with a known answer key.
3. Build drawing intelligence (1A), then BOQ (1B).
4. Make limits depend on road type (B6) alongside the code library (1E).
