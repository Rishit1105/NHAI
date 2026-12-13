# Features

**90 of 90 done** (11 of them verified) · 0 in progress · 0 not started. Several are done with stated limits (see the notes)

Verified: tested and checked in the app. Done: built and working, with the limit noted. Drawings and BOQs have only been tested on documents PRAMAAN generated.

## Phase 1 · Problem-statement gaps

| # | Feature | Status | Note |
|---|---|---|---|
| 1 | Drawings: page typing | Verified | Text, table, drawing or scan |
| 2 | Drawings: title block, dimensions and GAD values | Verified | Synthetic sheets only |
| 3 | Drawings: scanned sheets by local OCR | Done | Tesseract; clean scans only, no image clean-up |
| 4 | Drawings: layout-detection model | Done (measured) | Gradient-boosted trees label each line of drawing text in 9 roles, trained on labels the generator records. Held-out corridors 100%; an unseen title-block layout 67% (title-block text 34%). Not a picture detector: DocLayout-YOLO needs PyTorch, too large for this disk |
| 5 | Drawings: cross-checks (DRG-01 to 09) | Verified | Spans are not compared with the main report, which gives only counts |
| 6 | Drawings: evidence on the sheet, zoom and pan | Verified |  |
| 7 | BOQ: duplicate items | Verified | By wording; no embedding model |
| 8 | BOQ: quantities worked out again | Done | Pavement layers, subgrade, kerb, culverts, underpasses, bridges, flyovers, and the earthwork measurement sheet against the BOQ. Crash-barrier length is not worked out: the DPR does not say where barriers are needed |
| 9 | BOQ: rate and unit checks | Done | Screening ranges, rate outliers against the other DPRs, and the office's own schedule of rates loaded into a rule pack (none is shipped) |
| 10 | BOQ: arithmetic at every level | Verified |  |
| 11 | BOQ: cost per km | Done | Against a screening range and against the other DPRs per km, per lane-km and per m² |
| 12 | BOQ: cost ledger | Verified |  |
| 13 | Coverage: map of every page and sheet | Verified |  |
| 14 | Coverage: needs-a-look queue | Done | Confidence exists for OCR only |
| 15 | Writer: local-LLM observation text | Done | Falls back to the rule's wording |
| 16 | Writer: figure verifier | Done | Checks figures and references, not every meaning |
| 17 | Codes: versioned clause records | Done | Code library: every clause keeps numbered versions of its wording with a required source and reason, restore, audit entries; findings cite the version. Limits change only through rule packs |
| 18 | Codes: circular upload and re-check | Done | Rule packs page: record a circular (number, date, subject, PDF kept locally with SHA-256) and the rule pack that carries it; Apply makes the pack active, re-runs every DPR and keeps a per-DPR report of findings added, removed and re-graded. PRAMAAN does not interpret a circular itself |
| 19 | Codes: knowledge graph | Done | `/graph`: codes → clauses → rules → documents read → DPRs with findings, from what is already held; hover or pin a node to follow it |
| 20 | Codes: wider IRC coverage | Done (register) | 17 codes in scope listed by number and title; officers add clauses only with the wording and where it was verified (versioned, audited). No clause text written by PRAMAAN |
| 21 | Docs: concept note | Done | 3 pages |
| 22 | Docs: technical documentation | Done | 8 pages |
| 23 | Docs: accuracy assessment | Done | Planted errors (rules), 243 fields against the generator's values (reading), and officer precision with a 90% interval. No real DPR or scanned set on this machine |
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
| 46 | Screen: forest and environment | Done | Length of the alignment inside mapped forest and protected areas (OSM, ODbL), drawn on Design on imagery; labelled as a map screen, not the forest record |
| 47 | Screen: drainage adequacy | Done | Waterways from OpenStreetMap crossing the alignment, against Schedule B bridges and culverts (rivers and canals need a bridge). A screen, not a hydraulic check: no catchment or discharge |
| 48 | Screen: flood and soil | Done (flood only) | Wetlands and water bodies crossed, from OSM, on Design on imagery. Soil left out by the owner's decision (9 Dec 2026): no SoilGrids or other soil service |
| 49 | Screen: seismic zone | Done (stated zone) | TEC-13: a DPR with bridges states one seismic zone and the zone factor of that zone. The true zone of a site is not checked: no openly licensed zone map. Zone factors marked as not checked against the code text here |
| 50 | Screen: railway and utility crossings | Done | Railways from OpenStreetMap crossing the alignment, against Schedule B structures; underground lines left out. Utility crossings are not covered: no open utility data |
| 51 | Screen: heritage | Done | Heritage features from OpenStreetMap within 300 m, marked against the 100 m and 300 m areas of the AMASR Act; whether a site is protected is for the ASI |
| 52 | Road safety audit | Done | Design-stage screen; uses Schedule A land use, not OSM settlements |
| 53 | Sustainability | Done | UK 2026 factors (OGL); asphalt, aggregates and concrete only, about a third of the BOQ by cost; no fly ash or steel slag factor |
| 54 | Land acquisition estimator | Done | By land use; no village boundaries |
| 55 | Ask the DPR | Done | Quotes lines from the DPR; does not write its own sentences |
| 56 | Voice input | Done | Microphone on Ask the DPR; Whisper base via faster-whisper on this machine, no audio leaves it. English reliable; Hindi rough with this model size |
| 57 | Bilingual observation memo | Done | `/api/memo.html`, linked from Observations: Hindi and English frame, findings kept verbatim in English (stated on the memo), accepted findings only once any are decided, synthetic and draft banners |
| 58 | Workload and SLA board | Done | Days allowed is an office setting (21 to start), counted from when PRAMAAN first opens the DPR |

## Phase 4 · AI/ML depth

| # | Feature | Status | Note |
|---|---|---|---|
| 59 | Document classifier | Done | TF-IDF and logistic regression on content; places files the name rules cannot and flags misnamed files. 198 of 198 held-out synthetic documents correct; one generator's layouts |
| 60 | Engineering NER | Done | Written rules for chainages, codes, clauses, quantities, amounts, layers, structures, lanes; 40 hand-labelled sentences (rules tuned on them). Index of each DPR on Ask the DPR |
| 61 | Table extraction model | Done (measured) | Cell accuracy on 3 tables × 9 synthetic DPRs (8,216 cells): PRAMAAN reader 100%, PyMuPDF table finder 64.9%. No learned model: Table Transformer needs PyTorch, too large for this disk. Synthetic, unruled tables only |
| 62 | Severity calibration | Done | Wilson interval on officer decisions; no decisions yet, so it suggests nothing |
| 63 | Agentic orchestration | Done | `/agents`: planner, per-document extractors, checker, critic, writer as a deterministic state machine with a live, fingerprinted trace. Critic re-reads cited regions of Critical/Major findings: 141 confirmed, 8 worked out, 0 false alarms across 9 DPRs |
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
| 71 | Public data with licences | Done | Data and licences page: every outside source, its terms, and whether it is on this machine |

## Phase 6 · Integration and scale

| # | Feature | Status | Note |
|---|---|---|---|
| 72 | Datalake / PMIS adapter | Done (file) | `/exchange`: status and findings JSON. No live link; PRAMAAN's own field names |
| 73 | eOffice adapter | Done (file) | ZIP with draft noting, Hindi and English memo, findings and a SHA-256 manifest. No live link |
| 74 | Gati Shakti adapter | Done (file) | GeoJSON (WGS 84) of alignment, structures and findings. No live link |
| 75 | Bhoomi Rashi adapter | Done (file) | CSV of stretches needing land with coordinates; village and survey numbers left blank for the revenue records. No live link |
| 76 | pramaan.observation.v1 schema | Done | JSON Schema, export with file hashes, download links on Workload |
| 77 | Auth, roles and hash-chained audit | Done | Local sign-in with viewer, officer and admin roles; on once the first user is added; hash-chained audit |
| 78 | docker-compose | Done | Backend, nginx web and optional Ollama; tested on Colima: health, app, offline lock and API through nginx. OCR is an opt-in build argument |
| 79 | Parallel processing and scale test | Done | Process pool; 7 workers review 18 DPRs 3.6× faster than one (docs/SCALE_TEST.md) |
| 80 | YAML rule packs | Done | YAML packs: parameters, rates, rules on or off, severity; fingerprint in the engine version |

## Phase 7 · Extras

| # | Feature | Status | Note |
|---|---|---|---|
| 81 | Twin to drawing link | Done | From the bridge twin |
| 82 | Design overlay on imagery | Done | Schedule B structures, OSM crossings and heritage drawn on imagery at any chainage |
| 83 | Hindi UI across the app | Done (labels) | Frame, page titles, introductions and about 200 labels and headings in Hindi. Findings, figures and DPR text stay English on purpose (no reliable offline translator); some longer sentences are English too |
| 84 | Executive one-pager | Done | Print layout not yet tested on paper |
| 85 | Time-machine slider | Done | 4D twin; simulated programme |

## Added by the revised plan

| # | Feature | Status | Note |
|---|---|---|---|
| 86 | Redesign: research and direction | Done |  |
| 87 | Redesign: design system and components | Done |  |
| 88 | Redesign: app shell and navigation | Done |  |
| 89 | Redesign: every page rebuilt | Done | Every page in the new layout, Advisor, Reports, Submission and part pages included |

## v2 · Problem statement first (docs/V2_PLAN.md)

| # | Feature | Status | Note |
|---|---|---|---|
| 90 | Cross-document consistency matrix | Done | `/consistency`: 19 parameters (extent, design standards, proposed structures, crust, cost) across 8 documents, every value opens its page or cell. Rule CON-08 raises conflicts no other rule checks (design speed so far). Synthetic DPRs only until the real sample is on this machine |
| 91 | Shared-folder intake | Verified | `/intake`: packages dropped in the inbox (a mountable office share) are reviewed once their files settle; a resubmission is compared with the project's previous one at once. Tested with NH-44 and its revision: 3 fixed, 12 still open, 3 new |
| 92 | Regional office and PIU | Done | From `project.json` or set in the app; the workload board filters by office |
| 93 | PostgreSQL export | Verified | `/api/warehouse/postgres.sql`; loads into PostgreSQL 17 and re-loads, same counts as the warehouse |
| 94 | Backups and restore | Done | Nightly to `PRAMAAN_BACKUP_DIR`, last 14 kept; restore checks SHA-256 and the audit chain and keeps the replaced state |
| 95 | Monitoring metrics | Done | `/metrics` in Prometheus format, private addresses only |
| 96 | Adoption plan | Done | `docs/07_Adoption_Plan.md`: fit with NHAI systems, measured sizing, phased rollout with exit checks |
