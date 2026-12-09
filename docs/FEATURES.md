# Features

**59 of 89 done** (11 of them verified) · 6 in progress · 24 not started

Verified: tested and checked in the app. Done: built and working, with the limit noted. Drawings and BOQs have only been tested on documents PRAMAAN generated.

## Phase 1 · Problem-statement gaps

| # | Feature | Status | Note |
|---|---|---|---|
| 1 | Drawings: page typing | Verified | Text, table, drawing or scan |
| 2 | Drawings: title block, dimensions and GAD values | Verified | Synthetic sheets only |
| 3 | Drawings: scanned sheets by local OCR | Done | Tesseract; clean scans only, no image clean-up |
| 4 | Drawings: layout-detection model | Not started | Optional |
| 5 | Drawings: cross-checks (DRG-01 to 09) | Verified | Spans are not compared with the main report, which gives only counts |
| 6 | Drawings: evidence on the sheet, zoom and pan | Verified |  |
| 7 | BOQ: duplicate items | Verified | By wording; no embedding model |
| 8 | BOQ: quantities worked out again | In progress | Earthwork and crash barrier missing |
| 9 | BOQ: rate and unit checks | In progress | Screening ranges and rate outliers against the other DPRs (median and MAD); no SOR yet |
| 10 | BOQ: arithmetic at every level | Verified |  |
| 11 | BOQ: cost per km | Done | Against a screening range and against the other DPRs per km, per lane-km and per m² |
| 12 | BOQ: cost ledger | Verified |  |
| 13 | Coverage: map of every page and sheet | Verified |  |
| 14 | Coverage: needs-a-look queue | Done | Confidence exists for OCR only |
| 15 | Writer: local-LLM observation text | Done | Falls back to the rule's wording |
| 16 | Writer: figure verifier | Done | Checks figures and references, not every meaning |
| 17 | Codes: versioned clause records | Not started |  |
| 18 | Codes: circular upload and re-check | Not started |  |
| 19 | Codes: knowledge graph | Not started |  |
| 20 | Codes: wider IRC coverage | Not started |  |
| 21 | Docs: concept note | Done | 3 pages |
| 22 | Docs: technical documentation | Done | 8 pages |
| 23 | Docs: accuracy assessment | In progress | Planted errors only; no real DPR and no hand-checked set yet |
| 24 | Docs: sample outputs | Done | Synthetic DPRs only |
| 25 | Docs: demo script | Done | Script written; video not recorded |
| 26 | Docs: in-app Submission page | Done | Checked in the app |

## Phase 2 · Landing page and polish

| # | Feature | Status | Note |
|---|---|---|---|
| 27 | Landing: hero | Done | Live 3D corridor |
| 28 | Landing: the problem | Done | Landing section with the stack of DPR pages |
| 29 | Landing: the scan | Done | Landing section on how a scan is read |
| 30 | Landing: the five checks | Done |  |
| 31 | Landing: the finding | Done | Real page image from a synthetic DPR |
| 32 | Landing: from DPR to road | Done | Four scroll shots, then the twins |
| 33 | Landing: proof | Done | Synthetic DPRs only |
| 34 | Landing: built for NHAI | Done | Landing section; NHAI system adapters labelled planned |
| 35 | Landing: footer | Done |  |
| 36 | Polish: command palette | Done | ⌘K |
| 37 | Polish: page transitions | Done |  |
| 38 | Polish: skeletons | Done |  |
| 39 | Polish: empty states | Done | Empty, offline and no-DPR states across the pages |
| 40 | Polish: toasts | Done | App-wide toasts with Undo, downloads and re-checks |
| 41 | Polish: dark mode for twin pages | Done | Whole app |
| 42 | Polish: Judge tour | Verified | Nine stops |
| 43 | Polish: officer keyboard shortcuts | Verified | J, K, A, R and U to undo |

## Phase 3 · Beyond the problem statement

| # | Feature | Status | Note |
|---|---|---|---|
| 44 | DPR revision tracker | Verified | Synthetic revisions only; no real resubmission seen yet |
| 45 | Consultant quality index | Done | Fictional consultants, one DPR each; no turnaround time |
| 46 | Screen: forest and environment | Not started |  |
| 47 | Screen: drainage adequacy | Not started |  |
| 48 | Screen: flood and soil | Not started |  |
| 49 | Screen: seismic zone | Not started |  |
| 50 | Screen: railway and utility crossings | Not started |  |
| 51 | Screen: heritage | Not started |  |
| 52 | Road safety audit | Done | Design-stage screen; uses Schedule A land use, not OSM settlements |
| 53 | Sustainability | Done | UK 2026 factors (OGL); asphalt, aggregates and concrete only, about a third of the BOQ by cost; no fly ash or steel slag factor |
| 54 | Land acquisition estimator | Done | By land use; no village boundaries |
| 55 | Ask the DPR | Done | Quotes lines from the DPR; does not write its own sentences |
| 56 | Voice input | Not started |  |
| 57 | Bilingual observation memo | Not started |  |
| 58 | Workload and SLA board | Done | Days allowed is an office setting (21 to start), counted from when PRAMAAN first opens the DPR |

## Phase 4 · AI/ML depth

| # | Feature | Status | Note |
|---|---|---|---|
| 59 | Document classifier | Not started |  |
| 60 | Engineering NER | Not started |  |
| 61 | Table extraction model | Not started |  |
| 62 | Severity calibration | Done | Wilson interval on officer decisions; no decisions yet, so it suggests nothing |
| 63 | Agentic orchestration | Not started |  |
| 64 | RAG evaluation | Done | 72 questions with true values from the generator; 100% found at rank 1, 45 of 45 unanswerable refused; synthetic only |
| 65 | Overrun model: SHAP and calibration | Done | Exact SHAP from XGBoost; ECE for late-by-12; cost calibration after the next retrain |

## Phase 5 · Data, SQL and BI

| # | Feature | Status | Note |
|---|---|---|---|
| 66 | Warehouse schema | Done | Star schema in SQLite: 2 dimensions, 4 fact tables |
| 67 | Warehouse loading | Done | Rebuilt when a review or decision is newer; revisions left out |
| 68 | SQL analytics page | Done | Seven saved questions and free SELECT; read-only, 2 s and 500-row limits |
| 69 | Power BI export | Done | ZIP of CSVs, Power Query M and DAX measures |
| 70 | In-app BI dashboard | Done | Dashboard page over the warehouse |
| 71 | Public data with licences | Not started |  |

## Phase 6 · Integration and scale

| # | Feature | Status | Note |
|---|---|---|---|
| 72 | Datalake / PMIS adapter | Not started |  |
| 73 | eOffice adapter | Not started |  |
| 74 | Gati Shakti adapter | Not started |  |
| 75 | Bhoomi Rashi adapter | Not started |  |
| 76 | pramaan.observation.v1 schema | Done | JSON Schema, export with file hashes, download links on Workload |
| 77 | Auth, roles and hash-chained audit | In progress | Hash-chained audit, verified on Workload; no sign-in or roles |
| 78 | docker-compose | In progress | Compose file and images written; web image builds; backend image fails at apt-get inside Colima |
| 79 | Parallel processing and scale test | Done | Process pool; 7 workers review 18 DPRs 3.6× faster than one (docs/SCALE_TEST.md) |
| 80 | YAML rule packs | Done | YAML packs: parameters, rates, rules on or off, severity; fingerprint in the engine version |

## Phase 7 · Extras

| # | Feature | Status | Note |
|---|---|---|---|
| 81 | Twin to drawing link | Done | From the bridge twin |
| 82 | Design overlay on imagery | Not started |  |
| 83 | Hindi UI across the app | Not started |  |
| 84 | Executive one-pager | Done | Print layout not yet tested on paper |
| 85 | Time-machine slider | Done | 4D twin; simulated programme |

## Added by the revised plan

| # | Feature | Status | Note |
|---|---|---|---|
| 86 | Redesign: research and direction | Done |  |
| 87 | Redesign: design system and components | Done |  |
| 88 | Redesign: app shell and navigation | Done |  |
| 89 | Redesign: every page rebuilt | In progress | Main pages rebuilt; Advisor, Reports, Submission and the part pages keep their old inner layout |
