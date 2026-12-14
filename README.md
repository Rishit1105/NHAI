<div align="center">

# PRAMAAN

### Every page read. Every finding proven.

**AI-assisted appraisal of Detailed Project Reports (DPRs) for National Highways, with a 3-D digital twin of the road each finding affects.**

*Built for NHAI Hackathon 8.0 by **Team Outliers**: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani and Shreyas Kale*

**[Live demo](https://pramaan-hpbh.onrender.com)** (synthetic DPRs; free server, about a minute to wake) · **[Solution video](https://drive.google.com/file/d/11-hfNSAq0nECZDPuk5UcjKASUpbgvemN/view?usp=sharing)** · **[Project report](https://drive.google.com/file/d/1VqBpMDgv3eJIztymCrY6od0nt2ALQteW/view?usp=sharing)** · **[Technical report](https://drive.google.com/file/d/1Wox4-uLBjA79EKzazKtc6VLRnk1jNcti/view?usp=sharing)** · **[All files](https://drive.google.com/drive/folders/1Ds0BeqgV07-2MqsySzqOQggeg36V9z6r?usp=sharing)**

![Python](https://img.shields.io/badge/Python-3.12-1c1917?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-1c1917?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-1c1917?logo=react&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-R3F-1c1917?logo=threedotjs&logoColor=white)
![Tests](https://img.shields.io/badge/backend%20tests-375%20passing-0b6b3a)
![Offline](https://img.shields.io/badge/DPR%20data-never%20leaves%20the%20machine-0b6b3a)
![LLM](https://img.shields.io/badge/LLM-local%20only%20(Ollama)-f2b705)

</div>

<p align="center">
  <img src="docs/img/readme/landing.jpg" alt="PRAMAAN landing page: the 3-D twin of the corridor over satellite imagery, with the headline 'Every page read. Every finding proven.'" width="100%">
</p>

PRAMAAN (Hindi for *proof*) reads a complete highway DPR package: reports, schedules, drawings, BOQs and cost estimates. It extracts every design value together with the page, cell or drawing region it came from, and checks those values against IRC codes, MoRTH specifications and the contract schedules. Each problem it finds is graded and written up as a review observation with its evidence, and placed on a 3-D model of the road. The officer decides every finding: PRAMAAN assists and never approves. Everything runs on one machine, offline, with free and open-source parts.

---

## Contents

1. [The problem](#1-the-problem)
2. [Our solution](#2-our-solution)
3. [How it meets the problem statement](#3-how-it-meets-the-problem-statement)
4. [A tour of the prototype](#4-a-tour-of-the-prototype)
5. [Features](#5-features)
6. [How it works](#6-how-it-works)
7. [Architecture and technology](#7-architecture-and-technology)
8. [Integration with NHAI's systems](#8-integration-with-nhais-systems)
9. [Accuracy: what was measured](#9-accuracy-what-was-measured)
10. [Scale and server sizing](#10-scale-and-server-sizing)
11. [Getting started](#11-getting-started)
12. [Configuration](#12-configuration)
13. [Project structure](#13-project-structure)
14. [Data, privacy and honesty](#14-data-privacy-and-honesty)
15. [Limitations](#15-limitations)
16. [Documents](#16-documents)
17. [Team and credits](#17-team-and-credits)

---

## 1. The problem

A Detailed Project Report decides how a national highway will be built and what it will cost. A DPR package runs to hundreds or thousands of pages across a dozen or more files: the main report, design chapters, Schedules A to D, the TCS schedule, General Arrangement Drawings (GADs), plan-and-profile sheets, the BOQ and the cost estimate. Today an NHAI officer appraises it by hand, against a long and changing body of IRC codes, MoRTH specifications and circulars.

| Pain point | What happens today | What it costs |
|---|---|---|
| **Review is sample-based** | No officer can read every page and add every BOQ line again, so they check a sample | Errors in the pages nobody opened go through into the contract |
| **Documents disagree** | A clearance in Schedule B, the same structure's GAD and the design report are compared by eye, if at all | A structure is built to the wrong dimension, or redesigned during construction |
| **Costs are sampled** | Bill totals, abstracts and the report's cost are carried by hand | Arithmetic slips, repeated items and wrong units inflate the estimate |
| **Codes keep changing** | New IRC editions and MoRTH circulars change limits; past DPRs are not re-checked | Designs follow superseded clauses |
| **Quality depends on the reviewer** | Two officers find different things in the same DPR | Inconsistent comments, more rounds of resubmission |
| **Resubmissions are re-read** | Which comments the consultant fixed is checked by hand | Weeks lost on every revision cycle |
| **Comments are hard to trace** | Observations cite a clause from memory and a page loosely | Disputes with consultants; slow compliance |

## 2. Our solution

PRAMAAN turns the DPR into data, checks all of it, and gives the officer findings they can verify in one click.

```
 DPR package  ──►  Read every page  ──►  Extract every value  ──►  Check every rule  ──►  Findings with evidence  ──►  Officer decides
 PDF · XLSX · KMZ   text, tables,         with page + bbox or       56 rules against        deficiency · value found ·   accept · reject ·
                    drawings, scans       sheet + cell              IRC · MoRTH · schedules required · clause · action    re-grade · audit log
```

**Five principles shape it:**

1. **Rules find the errors; the AI only helps read and write.** Findings come from deterministic rules, so the same DPR always gives the same findings. A local language model may word an observation; a checker rejects any draft whose figures differ from the rule's.
2. **Every finding carries its proof.** It names the document and page, or sheet and cell, or drawing region, with the value marked.
3. **The officer decides.** Every finding is "pending officer review" until an officer accepts, rejects or re-grades it. Each decision goes into a hash-chained audit log.
4. **Nothing invented.** No clause number or clause text is made up. Each clause in the register records where and when it was verified. Anything simulated, synthetic or estimated is labelled where it appears.
5. **Confidential by design.** DPR content never leaves the machine. AI runs locally through Ollama. `PRAMAAN_OFFLINE=1` blocks every outbound connection, and the "Data never leaves this machine" badge reads the real configuration.

## 3. How it meets the problem statement

| Problem-statement area | What PRAMAAN does | Where in the app |
|---|---|---|
| **(i) Automated information extraction** | Reads reports, schedules, tables, drawings, GADs, BOQs and cost estimates; every value keeps its source (page and bounding box, or sheet and cell). Scanned drawing sheets are read by local OCR; a layout model labels drawing text. | `/review/extract`, `/coverage`, `/drawings` |
| **(ii) Technical validation** | Curve radii, gradients, sight distance, vertical clearances, carriageway and median widths, pavement layers, structure classification, seismic zone, against IRC and MoRTH limits | `/review/technical`, `/codes` |
| **(iii) Technical schedule validation** | Schedule A against Schedule B through the DPR's own chainage equation, the TCS schedule against drawings, a structure card per structure, a straight-line diagram | `/review/schedules`, `/structures`, `/sld` |
| **(iv) Completeness and consistency** | Package against the terms of reference; drawing list; a drawing for every structure; 19 parameters compared across every document; cost ledger from BOQ to abstract to report | `/review/completeness`, `/consistency`, `/tor`, `/cost` |
| **(v) Structured review observations** | Deficiency, evidence, page or cell, value found against value required, clause, suggested action, severity (Critical, Major, Minor, Advisory) | `/observations` |
| Evidence-backed | One click from a finding to the highlighted page, cell or drawing region | `/observations` |
| No unsupported claims | Rules, not models, raise findings; clause register with verification records; figure checker on generated text | `/codes` |
| Assists, never decides | Pending until an officer decides; hash-chained audit | `/observations`, `/audit` |
| Sample-based review | A map of every page and what was read and checked on it | `/coverage` |
| Evolving codes | Versioned clauses; upload a circular and see which findings change | `/codes` |
| Quantities and costs | Every BOQ line added again at every level; duplicates; units; rates against the schedule of rates; main quantities worked out again | `/cost` |

## 4. A tour of the prototype

The screenshots below show the synthetic NH-16 Chennai–Tada and NH-44 Panipat–Karnal DPRs. PRAMAAN generated both from real alignments, with planted defects, to demonstrate the appraisal; they are not NHAI documents.

### Watch the review run
The live review theatre reads the package, extracts values and runs each family of checks while you watch.

<img src="docs/img/readme/theatre.jpg" alt="Live review theatre: the six stages of a review, the package, the rules and the findings as they appear" width="100%">

### The corridor at a glance
Every finding at its real chainage, with severity counts and the package's state.

<img src="docs/img/readme/overview.jpg" alt="Overview of NH-16: findings along the corridor on a 3-D view, with counts by severity" width="100%">

### Findings with their proof
Each observation states the deficiency, the value found, the value required and the clause, with a suggested action. The evidence opens on the source page with the value marked. The officer accepts, rejects or re-grades it (keys A, R, U).

<img src="docs/img/readme/observations.jpg" alt="Observation register: a Critical finding with the DPR page beside it, the value marked, and accept or reject controls" width="100%">

### Proof that every page was read
The coverage map shows every page and sheet, and what was read and checked on it. Gaps are shown, not hidden.

<img src="docs/img/readme/coverage.jpg" alt="Coverage map: one square per page, coloured by whether a value was read and checked" width="100%">

### Drawings read as data
Title blocks, spans and clearances are read from the drawings, scanned sheets included, and compared with Schedule B.

<img src="docs/img/readme/drawings.jpg" alt="Drawings page: a GAD sheet with the values read from it and the comparison with Schedule B" width="100%">

### One card per structure
Schedule, drawing and report side by side for every bridge, flyover and underpass.

<img src="docs/img/readme/structures.jpg" alt="Structure cards: a vehicular underpass with its drawing and the values from each document" width="100%">

### Costs added again
Every BOQ line is checked at every level: item, bill, abstract and report.

<img src="docs/img/readme/cost.jpg" alt="Cost ledger: bills with the report, abstract and summed totals, and the findings on each" width="100%">

### Documents that disagree
Nineteen parameters compared across eight documents; each value opens its own page or cell.

<img src="docs/img/readme/consistency.jpg" alt="Consistency matrix: parameters by document, with conflicts marked" width="100%">

### A clause register that keeps up
Every rule points at a versioned clause, with where and when it was verified. Circulars can be uploaded.

<img src="docs/img/readme/codes.jpg" alt="Code library: clauses with their code, edition and verification record" width="100%">

### Digital twins of the design

| Bridge twin: the drawing against the schedule | Safety twin: curves too fast for their radius |
|---|---|
| <img src="docs/img/readme/twin-bridge.jpg" alt="Bridge twin: a flyover modelled from its GAD, with the drawing and schedule values"> | <img src="docs/img/readme/twin-safety.jpg" alt="Safety twin: the alignment with curves coloured by required friction"> |
| **Flood twin: low points with no culvert** | **Design on satellite imagery: crossings and screens** |
| <img src="docs/img/readme/twin-flood.jpg" alt="Flood twin: water raised over real terrain with the road's low points listed"> | <img src="docs/img/readme/overlay.jpg" alt="Design overlay on satellite imagery, with waterway crossings that have no structure"> |

### Resubmissions, compared automatically

| Shared-folder intake | Revision compare |
|---|---|
| <img src="docs/img/readme/intake.jpg" alt="Intake: two NH-44 submissions taken from the inbox folder, the second compared with the first"> | <img src="docs/img/readme/revisions.jpg" alt="DPR revisions: findings fixed, still open and new between two versions"> |

### The pitch, told on the live prototype
Press **Pitch** (top bar) or **Watch the pitch** (landing page). Pick one chapter, several, or the whole story. Each chapter opens on the problem as it is today, then drives the real app: it opens the page, frames the part that answers the problem and captions why it matters. Narration uses only voices installed on the machine.

---

## 5. Features

<details open>
<summary><b>Reading the DPR</b></summary>

| Feature | Detail |
|---|---|
| Package intake | Drag-and-drop upload with live progress, or a watched inbox folder (an office share) |
| Document classifier | Each file and page typed: report, schedule, BOQ, drawing, alignment |
| Text and tables | PyMuPDF text with positions; a table reader that handles tables without ruling lines |
| Workbooks | Every BOQ and estimate cell read with its sheet and address |
| Drawings | Title block, dimensions, spans, clearances and levels from GAD and plan sheets |
| Scanned sheets | Tesseract OCR on this machine, with measured error rates |
| Layout model | Labels drawing text (title, heading, dimension, level, label, note) |
| Engineering NER | Chainages, structure types, units, quantities |
| Alignment | KMZ and KML read; chainage equation found and used |
| Ask the DPR | Questions answered with page citations, by typing or by voice (Hindi or English, on-device Whisper) |

</details>

<details open>
<summary><b>Checking it</b></summary>

| Feature | Detail |
|---|---|
| 56 rules | Technical (TEC), drawings (DRG-01 to 09), cost (CST), consistency (CON), schedules and completeness |
| Clause register | Versioned clauses with verification records; nothing invented |
| Circular upload | Shows which findings a new circular changes, across every DPR held |
| YAML rule packs | Office-specific checks written without programming |
| Cost ledger | Arithmetic at every level, duplicates, units, rates, cost per km |
| Quantities worked out again | Pavement layers, subgrade, kerb, culverts, underpasses, bridges, flyovers, earthwork |
| Consistency matrix | 19 parameters across 8 documents |
| Site screens | Forest and sanctuaries, wetlands, waterway and railway crossings, heritage, flood, from open data |
| Road safety audit | Sight distance, curve friction, junction spacing |
| Land acquisition and carbon | Land estimate from the alignment; embodied carbon of the crust |
| Severity calibration | Officers' decisions tune severity grading |

</details>

<details open>
<summary><b>Deciding and following up</b></summary>

| Feature | Detail |
|---|---|
| Observation register | Accept, reject, re-grade, with keyboard shortcuts; filters by severity and area |
| Bilingual memo | Observation memo in English and Hindi, as Word, for the eOffice file |
| Compliance loop | Memo, consultant's reply sheet, verification, closure |
| Revision tracker | Fixed, still open, changed, new, between any two versions; compliance sheet as CSV |
| Workload board | Deadlines, pace and pending findings per DPR, filtered by regional office and PIU |
| Consultant scorecard | Quality index per consultant across DPRs |
| Executive one-pager | One printable page for the person who signs |
| Hash-chained audit | Every decision, upload, intake, backup and restore; shows the first changed row |

</details>

<details open>
<summary><b>The 3-D twin</b></summary>

| Feature | Detail |
|---|---|
| Corridor twin | Real terrain and satellite imagery; findings at their chainage |
| Bridge, pavement, flood, safety twins | Each answers one engineering question about the design |
| Code checks in 3-D | Limits drawn where they apply on the road |
| Construction and live site | Time-machine slider; construction feed (simulated and labelled) |
| Twin to drawing | Click a structure to open its drawing |

</details>

<details open>
<summary><b>Running it in an office</b></summary>

| Feature | Detail |
|---|---|
| Offline mode | `PRAMAAN_OFFLINE=1` blocks outbound connections except map tiles |
| Roles and sign-in | Viewer, officer, admin; optional single sign-on (OpenID Connect) |
| Warehouse | Star schema of every review; SQL page; in-app dashboard |
| PostgreSQL export | One script that loads, and re-loads each night, into PostgreSQL |
| Power BI | Live OData feed, and a CSV plus Power Query package |
| System exports | Files for Datalake/PMIS, eOffice, PM Gati Shakti and Bhoomi Rashi; `pramaan.observation.v1` JSON schema |
| Webhooks | Signed notifications to office-network addresses only (off by default) |
| Backups | Nightly, last 14 kept; restore checks every hash and the audit chain |
| Monitoring | `/metrics` in Prometheus format |
| Docker | One `docker compose up`; air-gapped install guide |

</details>

The full list of 96 features, each marked Done or Verified with notes, is in [docs/FEATURES.md](docs/FEATURES.md).

---

## 6. How it works

### The review pipeline

```mermaid
flowchart LR
    A["DPR package<br/>PDF · XLSX · KMZ"] --> B["Classify<br/>documents and pages"]
    B --> C["Extract<br/>text · tables · drawings · OCR · cells"]
    C --> D["Evidence graph<br/>every value + its source"]
    D --> E["Rule engine<br/>56 rules · clause register"]
    E --> F["Critic<br/>re-checks each finding at its source"]
    F --> G["Writer<br/>local LLM wording + figure checker"]
    G --> H["Observation register<br/>pending officer review"]
    H --> I["Officer decision<br/>hash-chained audit"]
    I --> J["Warehouse · memo · exports · twin"]
```

1. **Classify.** Every file and page is typed (report, schedule, BOQ, drawing, alignment) by a small local classifier.
2. **Extract.** Text with coordinates, tables (including those without ruling lines), workbook cells, drawing title blocks and dimensions, and OCR for scanned sheets. Each value becomes an *entity* with its source: document, page and bounding box, or sheet and cell.
3. **Check.** The rule engine runs 56 deterministic rules. Each rule reads entities, compares them with a limit from the clause register or with another document, and raises a finding with the evidence of every value it used.
4. **Criticise.** A critic step goes back to the source of each Critical and Major finding and confirms the value is really there.
5. **Write.** A local language model (optional) may phrase the observation. A figure checker compares every number in the text with the rule's numbers and throws away any draft that differs.
6. **Decide.** The officer accepts, rejects or re-grades. Decisions are kept, audited, and used to measure precision and calibrate severity.

### A finding, end to end

> **Major · DRG-01 · Spans of the VUP at 8+870 differ: drawing and Schedule B**
> *Deficiency:* Drawing NH16/GAD/VUP-02 shows 1 × 18 m (total 18 m) for the vehicular underpass at 8+870. Schedule B lists 1 × 20 m (total 20 m), a difference of 2 m in total span.
> *Evidence:* GAD Drawings, page 6 (the value "1 x 18 m" marked on the sheet); Schedule B, page 2.
> *Requirement:* Model Concession / EPC Agreement, Schedules A–D: quantities, chainages and structure particulars must agree across schedules, drawings and the DPR.
> *Action:* Confirm the arrangement from the hydraulic and structural design, then revise the drawing or Schedule B so both agree before bidding.
> *Status:* Pending officer review.

*Finding OBS-5A23B8C3, exactly as PRAMAAN raises it on the synthetic NH-16 DPR.*

### The agents

The review can also run as named agents: planner, extractors, checker, critic and writer. Each one's steps and decisions are shown on `/agents`. The agents run the same deterministic rules, so the findings are identical; the orchestration only makes the work visible.

---

## 7. Architecture and technology

```mermaid
flowchart TB
    subgraph Client["Browser · React 19 + Vite + Tailwind 4"]
        P["38 pages: review · observations · coverage · drawings · cost · codes · twins · workload · warehouse"]
        T["3-D twin · three.js + React Three Fiber"]
        PI["Pitch · tour · command palette"]
    end
    subgraph Server["FastAPI · Python 3.12 (one container)"]
        IN["Intake: upload · inbox watcher"]
        PL["Pipeline: classify · extract · OCR · rules · critic · writer"]
        DB[("SQLite: decisions · audit · users · intake")]
        WH[("Warehouse: star schema")]
        EX["Exports: OData · PostgreSQL · PMIS · eOffice · Gati Shakti · Bhoomi Rashi"]
        OPS["Ops: backups · metrics · webhooks · SSO"]
    end
    OL["Ollama on localhost<br/>qwen2.5 · nomic-embed-text"]
    TILES["Map tiles<br/>coordinates only"]
    Client <-->|REST · WebSocket| Server
    PL <-->|localhost only| OL
    T --> TILES
```

| Layer | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, Uvicorn, PyMuPDF, openpyxl, scikit-learn 1.9.1, XGBoost + SHAP, rapidfuzz, SciPy, SQLite |
| OCR and speech | Tesseract 5 (local), Whisper base (local) |
| Language model | Ollama on localhost: `qwen2.5:7b` (or `1.5b`), `nomic-embed-text` for retrieval |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, Motion, React Router 7 |
| 3-D | three.js, React Three Fiber, drei; terrain from AWS Terrain Tiles; imagery from Esri World Imagery |
| Data out | OData v4, PostgreSQL script, CSV + Power Query, JSON schema, Word (docx), OpenAPI (typed TypeScript client) |
| Deploy | Docker Compose (backend, nginx, optional Ollama); air-gapped install |

---

## 8. Integration with NHAI's systems

PRAMAAN fits the systems NHAI already runs. It needs no new cloud account, licence or vendor. Each integration below is built and tested; the full plan, with server sizing and a phased rollout, is in [docs/07_Adoption_Plan.md](docs/07_Adoption_Plan.md).

| NHAI today | How PRAMAAN connects | Effort to switch on |
|---|---|---|
| DPRs arrive on a share, by eOffice or e-mail | **Watched inbox folder.** Mount the share at `PRAMAAN_INBOX`. One folder per project, one sub-folder per submission. Each package is reviewed on arrival and compared with the previous one. | Mount a folder |
| eOffice file | **Bilingual observation memo as Word**, and an eOffice-shaped export | None: a button |
| NHAI Datalake / PMIS | **PostgreSQL script** of the warehouse (`/api/warehouse/postgres.sql`), re-loadable nightly; JSON exports in the `pramaan.observation.v1` schema | One `psql -f` in a nightly job |
| Power BI | **Live OData feed** at `/odata/`, or a CSV and Power Query package | Paste the feed URL into Power BI |
| PM Gati Shakti, Bhoomi Rashi | File exports of the alignment, structures and land estimate | None: a download |
| Office sign-in | **OpenID Connect single sign-on** (any OIDC server the office runs), or local users with roles | Five environment variables |
| Other systems that want to know when a review ends | **Signed webhooks** to office-network addresses only; IDs and counts, never DPR text | Add a URL on the admin page |
| NIC monitoring | **`/metrics`** in Prometheus format: jobs, decisions, intake, audit chain, backup age, free disk | Point the scraper at it |
| Backups | **Nightly backup** to `PRAMAAN_BACKUP_DIR`, with SHA-256 manifest; restore keeps the state it replaces | Set one variable |
| Servers without internet | `PRAMAAN_OFFLINE=1`; images carried in on a disk ([guide](docs/INSTALL_AIRGAPPED.md)) | Default in Docker |

**Example: put a share in front of PRAMAAN**

```bash
# on the server: the office share where consultants' DPRs are dropped
PRAMAAN_INBOX_HOST=/mnt/nhai-dpr-inbox  PRAMAAN_BACKUP_HOST=/mnt/nhai-backup/pramaan  docker compose up -d
```

```
/mnt/nhai-dpr-inbox/
  NH-16 Chennai-Tada/
    project.json                 {"name": "...", "office": "RO Chennai", "piu": "PIU Chennai", "consultant": "..."}
    2026-11-02 First submission/ *.pdf  *.xlsx  *.kmz
    2026-12-01 Revision 1/       compared with the first submission on arrival
```

**Example: load the warehouse into PostgreSQL each night**

```bash
curl -s http://pramaan.local/api/warehouse/postgres.sql | psql -d pmis -v ON_ERROR_STOP=1
```

---

## 9. Accuracy: what was measured

A real DPR has no answer key, so accuracy is measured on synthetic DPRs whose errors are known, and by planting errors in values read from a DPR. Precision on real DPRs comes from officers' own accept and reject decisions, which the app tracks per rule. Every figure below is reproducible from the Accuracy page or the scripts in `backend/scripts/`.

| What | Result | Test set |
|---|---|---|
| Planted errors caught (mutation test) | **93.1%** of 306, **91.8%** found at the right place | Synthetic DPRs |
| Field extraction | **243 / 243** fields correct | 9 synthetic DPRs: Schedule B, main report, cost workbook |
| Table reading | **8,216 / 8,216** cells (PyMuPDF's own reader: 64.9%) | Synthetic tables without ruling lines |
| Drawing defects | **24 / 24** planted defects found, 0 false alarms | 403 synthetic sheets |
| BOQ defects | **736 / 736** planted defects found, 0 false alarms | 180 synthetic BOQs |
| Drawing layout model | 100% on 13,310 lines of seen layouts; **67%** on a title-block layout it never saw | Synthetic sheets |
| OCR, clean scans | **0.36%** character error, 1.97% word error, 100% of numbers read | 9 sheets, 4,999 characters |
| OCR, degraded scans | 27.85% character error, 83.5% of numbers read | Same sheets, rotated, 120 dpi, noise, JPEG |
| Ask the DPR retrieval | hit@1 **1.000**, MRR 1.000 | 72 questions |
| Consistency | Same DPR, same findings on every re-run | Re-run test |
| Accessibility | Lighthouse accessibility **100**, best practices 100, SEO 100 | Landing page |

**What these figures do not show:** how PRAMAAN does on real DPRs from other consultants, with layouts it has not seen. Phase 1 of the adoption plan exists to measure exactly that, from officers' decisions.

---

## 10. Scale and server sizing

| Measurement | Result |
|---|---|
| One 95-page synthetic DPR | 10.7 s, 309 MB peak memory |
| One real 650-page DPR package | 71.9 s, 747 MB peak memory |
| 18 DPRs on 7 worker processes | 42.7 DPRs a minute, 3.58× faster than one process ([scale test](docs/SCALE_TEST.md)) |

A basic 4-core, 8 GB virtual machine reviews roughly 120 DPRs of 650 pages an hour (an estimate from these measurements). No GPU is needed. The optional local language model wants about 8 GB more memory. See [docs/07_Adoption_Plan.md](docs/07_Adoption_Plan.md) for sizing tables.

---

## 11. Getting started

### Prerequisites

- Python 3.12 and Node.js 20 or later
- Optional: Tesseract 5 (scanned sheets), Ollama (local language model), Docker with Compose

### Run with Docker (recommended)

```bash
git clone https://github.com/Rishit1105/NHAI.git
cd NHAI
docker compose up --build
```

Open http://127.0.0.1:8080. The app is published on this machine only, with offline mode on. For the local language model:

```bash
docker compose --profile ai up --build
docker compose exec ollama ollama pull qwen2.5:7b
```

### Run for development

```bash
python3.12 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
cd backend && ../.venv/bin/uvicorn app.main:app --port 8000
```

In a second terminal:

```bash
cd frontend && npm install && npm run dev
```

Open http://localhost:5173. Nine synthetic DPRs are generated on first use, so the app works without any real DPR.

### Fetch public data (optional)

```bash
.venv/bin/python backend/scripts/fetch_public_data.py --list
.venv/bin/python backend/scripts/fetch_public_data.py --all
```

### Tests

```bash
cd backend && ../.venv/bin/python -m pytest -q tests
```

```bash
cd frontend && npx tsc -b && npm run lint && npm run build
```

### Users and roles

Sign-in is off until the first user exists, so a demo machine works without accounts.

```bash
cd backend && ../.venv/bin/python scripts/users.py add "Officer Name" officer
```

Roles: **viewer** reads; **officer** also decides findings, drafts memos and uploads DPRs; **admin** also edits rule packs, deadlines, webhooks and backups. Passwords are stored as salted PBKDF2-SHA256.

### Back up and restore

```bash
.venv/bin/python backend/scripts/backup.py backup  /mnt/backup/pramaan
.venv/bin/python backend/scripts/backup.py check   /mnt/backup/pramaan/pramaan-backup-20261214-020000.tar.gz
.venv/bin/python backend/scripts/backup.py restore /mnt/backup/pramaan/pramaan-backup-20261214-020000.tar.gz
```

---

## 12. Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PRAMAAN_OFFLINE` | `1` in Docker | Block every outbound connection except map tiles |
| `PRAMAAN_INBOX` | `backend/data/inbox` | Folder watched for DPR packages |
| `PRAMAAN_INBOX_SETTLE` / `_EVERY` | `60` / `30` s | How long files must be unchanged; how often to look |
| `PRAMAAN_BACKUP_DIR` | unset | Nightly backups go here; unset turns them off |
| `PRAMAAN_BACKUP_HOUR` / `_KEEP` | `2` / `14` | Hour of the nightly backup; backups kept |
| `PRAMAAN_OCR` | `1` | Build the Docker image with Tesseract |
| `OLLAMA_URL` | `http://localhost:11434` | Local model server; any non-local address is refused |
| `PRAMAAN_CHAT_MODEL` | largest of `qwen2.5:7b`, `1.5b` | Chat model |
| `PRAMAAN_OIDC_ISSUER`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_REDIRECT`, `_ROLE_CLAIM` | unset | Single sign-on; unset turns it off |

---

## 13. Project structure

```
backend/
  app/
    main.py            API (126+ endpoints, OpenAPI in docs/openapi.json)
    pipeline.py        the review: classify, extract, check, critic, writer
    extract/ ingest/   readers for PDF text, tables, workbooks, KMZ
    drawings/          drawing reader, layout model, OCR
    rules/             rule engine, cost and drawing rules, YAML rule packs, clause register
    revisions.py       version compare and compliance sheet
    intake.py          watched inbox and automatic resubmission compare
    warehouse.py       star schema, SQL, Power BI, PostgreSQL export
    odata.py           OData v4 feed
    interop.py         PMIS, eOffice, Gati Shakti, Bhoomi Rashi exports
    privacy.py         offline lock and the "data never leaves" checks
    ops.py             backups, restore, metrics
    auth.py oidc.py    roles, sessions, single sign-on
    webhooks.py        signed notifications on the office network
    twin/              corridor model and construction simulator
  scripts/             build_docs, scale_test, backup, users, fetch_public_data, export_openapi
  tests/               375 tests
frontend/
  src/pages/           38 pages
  src/twin/ src/twins/ 3-D twin and the five twins
  src/components/      shell, pitch, tour, palette, evidence viewer
deploy/                nginx configuration
docs/                  submission documents, adoption plan, features, design record
```

---

## 14. Data, privacy and honesty

- **The hackathon DPR is not published.** The sample DPR provided for NHAI Hackathon 8.0 may not be shared, published or used for any other purpose. This repository holds none of its content: no pages, extracted values, drawings, review output or screenshots. `dpr-samples/` and every folder of received packages are in `.gitignore`. Documents report only aggregate measurements of it (page count, review time, error-detection rate), without its content.
- **No DPR content reaches the network.** All AI on DPR content runs on this machine through Ollama on localhost. Map tiles are the only outbound requests, and they carry tile coordinates only.
- **Simulated means labelled.** Synthetic DPRs, the construction feed, estimates and generated text are marked wherever they appear.
- **No invented clauses.** Clause numbers and text come only from the register, with where each was verified.
- **Free and properly licensed.** Every dataset, model, library and asset is listed with its licence in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## 15. Limitations

- Accuracy is measured on synthetic DPRs and on planted errors; precision on real DPRs from other consultants is not yet measured.
- The layout model falls to 67% on a drawing layout it never saw; OCR is weak on poor scans.
- Limits assume four-lane roads; expressways and six-lane roads are not yet treated separately.
- Drainage is a crossing screen, not a hydraulic check. There is no soil screen and no utility-crossing screen (no open utility data). Seismic checks what the DPR states.
- Hindi covers the interface and the memo; free-form explanations stay in English.
- Construction progress is simulated, not connected to a live AI-MC feed.
- The database is SQLite in one container: enough for one office, backed up nightly. A shared database for many offices writing at once is future work.

Open work is tracked in [docs/REMAINING.md](docs/REMAINING.md).

## 16. Documents

| Document | What it covers |
|---|---|
| [Concept note](docs/01_Concept_Note.md) | The problem, the solution and where it would be used |
| [Technical documentation](docs/02_Technical_Documentation.md) | How it works, every rule, how to run it, and its limits |
| [Accuracy assessment](docs/03_Accuracy_Assessment.md) | What was measured, how, and what the figures do not show |
| [Sample outputs](docs/04_Sample_Outputs/) | Findings with evidence; the observation register in PDF, Excel and JSON |
| [Demo script](docs/05_Demo_Script.md) | Five minutes, step by step |
| [Adoption plan](docs/07_Adoption_Plan.md) | Integration with NHAI's systems, sizing, rollout |
| [Features](docs/FEATURES.md) | All 96 features with their state |
| [Air-gapped install](docs/INSTALL_AIRGAPPED.md) · [Power BI](docs/powerbi/README.md) · [Scale test](docs/SCALE_TEST.md) · [Lighthouse](docs/LIGHTHOUSE.md) | Operations guides and measurements |

## 17. Team and credits

**Team Outliers**

| Member | GitHub |
|---|---|
| Swayam Panchal | [@SDP42](https://github.com/SDP42) |
| Rishit Lahoti | [@Rishit1105](https://github.com/Rishit1105) |
| Jeevesh Bodhani | [@vizsh](https://github.com/vizsh) |
| Shreyas Kale | [@shreyascoder2006](https://github.com/shreyascoder2006) |

**Credits and licences**

- **Map data:** © OpenStreetMap contributors (ODbL), routed with OSRM.
- **Elevation:** AWS Terrain Tiles (Mapzen Terrarium).
- **Imagery:** Esri World Imagery, © Esri and its data providers.
- **Textures:** Poly Haven (CC0).
- **Models:** Qwen 2.5 (Apache-2.0), nomic-embed-text, Whisper (MIT), Tesseract (Apache-2.0), all run locally.
- **Standards referenced:** IRC and MoRTH publications. PRAMAAN cites clauses from its verified register; it does not reproduce the standards.

<p align="center"><sub>PRAMAAN · made by Team Outliers for NHAI Hackathon 8.0 · every finding is pending officer review</sub></p>
