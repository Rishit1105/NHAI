<div align="center">

# PRAMAAN

**AI-assisted DPR appraisal and a live 3-D digital twin for Indian national highways**

*Built for NHAI Hackathon 8.0*

![Python](https://img.shields.io/badge/Python-3.11%2B-2c5c9a?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-2c5c9a?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-2c5c9a?logo=react&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-R3F-2c5c9a?logo=threedotjs&logoColor=white)
![Ollama](https://img.shields.io/badge/LLM-local%20via%20Ollama-2c5c9a)
![Privacy](https://img.shields.io/badge/data-never%20leaves%20the%20machine-2e7d32)

</div>

<p align="center">
  <img src=".github/readme/live.jpg" alt="Live site view: the 3-D digital twin of the NE-4 Delhi–Mumbai Expressway, with a stopped construction package flagged and the list of parts with issues on the right" width="100%">
</p>

PRAMAAN (Hindi for *proof*) helps NHAI engineers with two jobs that are slow and error-prone today:

1. **Appraising a Detailed Project Report (DPR).** PRAMAAN reads the whole DPR package (PDF reports, Excel schedules, KMZ alignments) and pulls out every design value along with where it came from: page and bounding box, or sheet and cell. It then checks those values against IRC codes, MoRTH specifications and the concession schedules. Every finding it raises is cited, graded by severity and linked to its evidence, ready for the reviewing officer to accept or reject.
2. **Following construction once work begins.** A 3-D digital twin of each corridor shows every 500 m package being built layer by layer, and every structure climbing through its stages. Stoppages, quality failures and delays are flagged where they happen. Each part has its own twin page with a status update and the time left to complete it.

Between the two sits a **fix advisor**: for each finding it compares the ways to resolve it, then plays a **story on the twin**. The story flies to the place on the highway and shows the DPR's design next to the suggested change, with what each would gain or cost. Around these sit a **material and repair Advisor**, an engineering decision model that cites IRC clauses, and **Sahayak**, a multilingual assistant (English, हिन्दी, Hinglish) that runs entirely on the local machine.

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Using PRAMAAN](#using-pramaan)
- [How it works](#how-it-works)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Data, privacy and honesty](#data-privacy-and-honesty)
- [Limitations](#limitations)
- [Credits](#credits)

---

## Features

### 1 · DPR appraisal
| | |
|---|---|
| **Ingestion with provenance** | Classifies each document in a DPR package and reads PDFs (PyMuPDF), workbooks (openpyxl) and KMZ alignments. Every extracted value keeps a pointer back to its source: page and bounding box, or sheet and cell. |
| **32 deterministic rule families** | Technical (12), schedule (10), completeness (7) and cost (3) checks: geometry against IRC:73 / IRC:SP:84, pavement against IRC:37, structures, right of way, cost build-up and more. A library of clause records backs every rule. |
| **Graded, cited observations** | Each finding is Critical, Major, Minor or Advisory. It carries the clause it breaks, the value found against the value required, and a link that opens the evidence on the source page or cell. |
| **Risk explained on the page** | Opening a finding's evidence dims the DPR page around the value and draws it in the severity colour, with a note pinned beside it: what the DPR says, what is required, the gap, the clause, why it is a high (or significant, moderate, low) risk in plain words, and the suggested change with its effects. Tabs mark which evidence is the DPR value and which is the requirement. |
| **Officer workflow** | Accept, reject or re-grade each finding with a remark. Every decision goes into an audit log. |
| **Conclusive report** | One report for all ten highways and the DPR: an executive summary with a red / amber / green verdict per corridor, a portfolio dashboard, the DPR appraisal with its severity matrix and the findings to fix first, a profile of each corridor and the observation register. It has SVG charts throughout and prints to PDF. An 8-sheet Excel workbook carries the same data as filterable tables with native charts. |
| **Accuracy harness** | A mutation-testing benchmark seeds known defects into the extracted data and measures how many the rules catch, with a null control to show how many they flag falsely. |
| **Upload your own package** | Upload a DPR package as a background job and follow its progress over a WebSocket. |

### 2 · Corridor digital twin
| | |
|---|---|
| **Ten corridors** | NH-753B is generated from the DPR's own alignment, vertical profile and structure lists. Nine operational expressways and national highways (NE-1, NE-2, NE-3, NE-4, NH-16, NH-44, NH-48, NH-66, NH-275) use real OpenStreetMap geometry with a parametric layout. |
| **Real terrain and imagery** | AWS Terrain Tiles for elevation and Esri World Imagery for ground texture, fetched through a caching backend proxy that sends only tile coordinates. |
| **Layer-by-layer construction** | Clearing, embankment, subgrade, GSB, WMM, DBM and BC advance package by package. Bridges, VUPs and culverts climb through foundation, substructure, superstructure and finishing. |
| **Live issues** | Stoppages (land, utilities, approvals, mining bans, monsoon and cold weather, material supply) actually halt progress until they clear. Quality NCRs and held structures are flagged in red. |
| **A twin for every part** | Each part opens its own close-up twin showing what is being built now, a status update, time to complete with a finish date, days behind plan, a layer-by-layer bar chart and open issues. |
| **Realistic, varied traffic** | Hatchbacks, sedans, SUVs, trucks and buses. Vehicles follow each other with a car-following model, overtake slower ones and come back as different vehicles, with random spacing. Traffic only runs on finished road. |
| **Smooth on ordinary laptops** | The scene redraws only when something visible changes, and quality adapts to the frame rate. It runs at about 40 fps on integrated graphics. |

### 3 · From finding to fix, on the twin
| | |
|---|---|
| **One flow** | Observation → *Compare options* in the Advisor → *Play the story on the twin* → record the fix on the finding. Each step is one click from the last. |
| **Options side by side** | For each finding, a comparison matrix sets the DPR as drawn against two or three ways to resolve it. It shows each option's effects (safe speed, crash factor, land, fatigue life, cost) coloured good or bad, plus its gains and drawbacks. The suggested option is highlighted with the reason. |
| **Engineering behind each fix** | Curves are re-fitted through the same intersection point, with safe speed from √(127R(e+f)) and a relative curve crash factor. Gradients use a truck crawl-speed balance. Pavements are re-checked against IRC:37 fatigue life. Service roads, medians and bridge approaches are sized and costed from indicative rates. Land is measured from the plan area. Civil cost per km comes from the DPR itself. |
| **Story mode** | The twin flies to the chainage and explains the change in four to six captioned shots: overview, close-up, top-down, side, driver's eye. The DPR design is draped on the road in red, the suggested change in green and land at stake in amber. Pavement build-ups rise as layered columns, and walls, bands and grade lines appear where they apply. It autoplays, or you can step through with ← → and the space bar. |
| **Honest scope** | Findings about documents rather than a place on the road get a fix and options but no story. All figures are labelled as screening estimates. |

### 4 · Material and repair Advisor
| | |
|---|---|
| **Build new, strengthen or repair** | Prefilled from the corridor's climate and traffic and the part's embankment height and condition. Every input can be changed, and the answer updates as you type. |
| **Mechanistic pavement design** | IRC:37-2018 fatigue and rutting checks: an Odemark equivalent thickness with Boussinesq strains. A rigid alternative follows IRC:58. |
| **Materials with reasons** | Binder grade (VG-30/40, PMB, CRMB), base type (WMM, cement-treated base, crack-relief layer), GSB grading and fill. Each comes with the reason and the clause. |
| **Life-cycle cost** | Flexible against rigid over 30 years, as present value at 8 %. |
| **Maintenance decisions** | An IRC:81 / IRC:82 / IRC:115 decision tree: routine, preventive, overlay or reconstruction, sized from deflection and roughness. |
| **Roughness forecast** | HDM-4-style IRI growth with and without the recommended work, plotted with a trigger line and the renewal points. |

### 5 · Sahayak, the multilingual assistant
| | |
|---|---|
| **Three languages** | English, Hindi in Devanagari and Hinglish (Hindi typed in Roman letters), detected automatically or chosen by hand. |
| **Knows where you are** | It reads the part or corridor on screen, so "is part ka kaam kab tak poora hoga?" just works. |
| **Answers any question** | Greetings, arithmetic, general engineering and general knowledge, drafting a note or an email: Sahayak answers these as a normal assistant. Project facts still come only from the live data, so it never makes up a figure about a highway. |
| **Exact answers from live data** | Status, finish dates, stoppages, delays, portfolio-wide questions, DPR review findings and Advisor recommendations are composed straight from the data, never generated. Part codes link to their twins. |
| **Grounded explanations** | Questions about codes, materials and practice go to a local LLM (Qwen 2.5 7B through Ollama). When they apply, it is grounded in a curated knowledge base of 74 NHAI / IRC / MoRTH entries plus the clause library, retrieved with hybrid keyword and embedding search. |
| **Fully offline** | Nothing is sent to any external service. |

### 6 · Overrun forecast (machine learning)
| | |
|---|---|
| **The problem it answers** | Audits trace a large share of highway time and cost overruns to the DPR, yet nothing at appraisal tells the officer how likely a project is to slip. The forecast does, before sanction, from the figures the DPR states. |
| **Trained on real outcomes** | Five MoSPI IPMD Flash Reports (June 2024 to July 2026) are read into a month-by-month panel of every NHAI, MoRTH, NHIDCL and BRO project of ₹150 Cr and above. A project that leaves the ongoing list between two reports is a completion; one still listed is censored. |
| **A survival model, not a guess** | A gradient-boosted discrete-time hazard model (XGBoost) learns the monthly chance of completion from the project and how far it is into its planned period. Projects still running count for the months they survived, and projects first seen mid-way enter only from then. Multiplying the monthly survival gives the whole finish-time curve: median delay, an 80 % band, the chance of finishing on time and of slipping 12+ months. A second model gives the chance of a cost revision above 5 %. |
| **Explained** | Each input is swapped for a typical project's value to show how many months it adds or saves, and how many points of cost risk. |
| **Honest about skill** | Cross-validated by project, with a clock-only baseline beside every score, a calibration chart and the limits written on the page. |
| **Prefilled from the DPR** | Cost, length, lanes, structures and bypasses come from the selected corridor's DPR, each with its source; any value can be changed for a what-if. |

### 7 · Every corridor has a DPR
NH-753B is appraised from the real sample package. For the other nine corridors PRAMAAN generates a labelled synthetic DPR package from the corridor's real OpenStreetMap alignment (Schedules A, B and D, the TCS schedule, the main report, pavement and traffic reports, the cost workbook, the curve report and a KMZ), with defects seeded at a rate set by a per-corridor quality score. Each page is stamped *Synthetic DPR – generated by PRAMAAN, not an NHAI document*. The same pipeline appraises all ten; the corridor picker switches every DPR page, and the report compares them.

---

## Screenshots

<table>
<tr>
<td width="60%"><img src=".github/readme/part.jpg" alt="A part's own digital twin with status update, time to complete and layer progress"></td>
<td width="40%"><img src=".github/readme/sahayak.jpg" alt="Sahayak answering a Hinglish question about where work has stopped"></td>
</tr>
<tr>
<td><b>Part twin.</b> What is being built, the status update, time to complete and days behind plan, with progress layer by layer.</td>
<td><b>Sahayak.</b> A Hinglish question answered exactly from the live feed, with links to each stopped part.</td>
</tr>
</table>

<p align="center">
  <img src=".github/readme/advisor.jpg" alt="Material and repair advisor recommending a flexible pavement with reasons, layer diagram and materials" width="100%">
  <br><b>Advisor.</b> A recommendation with numbered reasons, design margins, the section to scale, and each material with its clause.
</p>

> Screenshots show public OpenStreetMap corridors. Construction progress in them is simulated.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser · React 19 + Vite"]
        UI["Pages: Overview · DPR review · Observations<br/>Live site · Part twin · Advisor · Corridors · Reports"]
        TW["Digital twin<br/>React Three Fiber · three.js"]
        SH["Sahayak chat<br/>streaming NDJSON"]
    end

    subgraph API["FastAPI backend (:8000)"]
        PIPE["Ingest → extract → rule engine<br/>(32 rule families, clause library)"]
        SIM["Construction simulator<br/>AI-MC style feed, holds, NCRs, ETA"]
        ADV["Advisor<br/>IRC:37/58/81/82/115 · LCC · HDM-4 IRI"]
        CHAT["Sahayak<br/>intent routing · composers · RAG"]
        TILE["Tile proxy + cache"]
        DB[("SQLite<br/>officer decisions · audit")]
    end

    DPR[("DPR package<br/>PDF · XLSX · KMZ")] --> PIPE
    PIPE --> DB
    UI <-->|REST| PIPE
    UI <-->|REST| ADV
    TW <-->|WebSocket /ws/twin| SIM
    SH <-->|POST /api/chat| CHAT
    CHAT --> SIM
    CHAT --> PIPE
    CHAT --> ADV
    CHAT <-->|localhost:11434| OLL["Ollama<br/>qwen2.5:7b · nomic-embed-text"]
    TW --> TILE
    TILE -->|tile coordinates only| EXT["AWS Terrain Tiles<br/>Esri World Imagery"]
```

| Layer | Technology |
|---|---|
| Backend | Python 3.11+, FastAPI, Uvicorn, PyMuPDF, openpyxl, SQLite |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, Motion, React Router 7 |
| 3-D | three.js, React Three Fiber, drei, CC0 PBR textures from Poly Haven |
| LLM | Ollama with `qwen2.5:7b` (falls back to `qwen2.5:1.5b`) and `nomic-embed-text` embeddings |

---

## Getting started

### Prerequisites

- **Python 3.11 or newer** (tested on 3.13)
- **Node.js 20 or newer** (tested on 22)
- **Ollama** (optional, for Sahayak's explanations): [ollama.com/download](https://ollama.com/download)

### 1 · Clone

```bash
git clone https://github.com/Rishit1105/NHAI.git
cd NHAI
```

### 2 · Backend

```bash
pip install -r backend/requirements.txt
python -m uvicorn app.main:app --app-dir backend --port 8000
```

### 3 · Frontend (in a second terminal)

```bash
npm --prefix frontend install
npm --prefix frontend run dev
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` and `/ws` to the backend.

### 4 · Local LLM for Sahayak (optional)

```bash
ollama pull qwen2.5:7b          # about 4.7 GB; or qwen2.5:1.5b (about 1 GB) for slower machines
ollama pull nomic-embed-text    # about 270 MB, used for retrieval
```

Restart the backend after pulling. Sahayak picks the largest installed model it knows, or you can force one:

```bash
PRAMAAN_CHAT_MODEL=qwen2.5:1.5b python -m uvicorn app.main:app --app-dir backend --port 8000
```

Without Ollama, Sahayak still answers every status, issue, review and Advisor question from the data. Only free-form explanations need the model.

### 5 · The sample DPR (hackathon participants only)

The NH-753B sample DPR was provided to participants solely for the hackathon, so it is **not** in this repository. Without it the nine OpenStreetMap corridors, the live twin, the Advisor and Sahayak all work, and the DPR review pages are empty. If you have the package:

```bash
# 1. extract the package into dpr-samples/extracted/
# 2. build the NH-753B corridor from the DPR's own alignment and profile
python backend/scripts/build_corridors.py nh753b
# 3. restart the backend; the first start runs the review (about 12 s) and caches it
```

### Or run it all in Docker

```bash
docker compose up --build
```

The app is then at http://127.0.0.1:8080, published on this machine only, with `PRAMAAN_OFFLINE=1` on by default. `backend/data` and `dpr-samples/` are mounted from the checkout (the DPR read-only) and `.dockerignore` keeps both out of every image. For Sahayak's language model add `--profile ai`, then download the model once with `docker compose exec ollama ollama pull qwen2.5:7b`. Ollama shares the backend container's network, so the backend still reaches it at `localhost` and the rule that DPR text only goes to a model on this machine is unchanged.

The backend image leaves out Tesseract, so scanned drawing sheets are not OCR'd inside Docker and the Drawings page says so. Add it with `docker compose build --build-arg WITH_OCR=1 backend` where the Debian mirrors can be reached. To add users inside the container: `docker compose exec backend python scripts/users.py add NAME ROLE`.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PRAMAAN_OFFLINE` | off | `1` blocks every connection off this machine except map tiles |
| `OLLAMA_URL` | `http://localhost:11434` | Where Ollama is running |
| `PRAMAAN_CHAT_MODEL` | largest installed of `qwen2.5:7b`, `qwen2.5:1.5b` | Chat model for Sahayak |
| `PRAMAAN_EMBED_MODEL` | `nomic-embed-text` | Embedding model for retrieval |

### Users and roles

Sign-in is off until the first user exists, so a demo machine works without accounts. Users are added on the machine itself, never from the web:

```bash
cd backend && ../.venv/bin/python scripts/users.py add "Asha Rao" officer
```

Roles: **viewer** reads everything; **officer** also decides findings, drafts memos and uploads DPRs; **admin** also changes rule packs, the review deadline and re-checks every DPR. Once a user exists, every API call needs a session, and a decision records the signed-in name, not the name the page sends. `scripts/users.py list` and `remove NAME` manage the rest; removing the last user turns sign-in off. Passwords are stored as salted PBKDF2-SHA256, and sign-ins and user changes go into the hash-chained audit log.

---

## Using PRAMAAN

| Page | What it answers |
|---|---|
| **Overview** | Where does this corridor stand? It shows the twin, progress and site feed, and how the project moves from DPR to delivered road, one problem at a time. |
| **DPR review** | What is wrong with this DPR? Findings grouped by area: completeness, technical, schedules, cost. |
| **Observations** | The register of findings: list, source evidence and detail on one screen. The evidence highlights the value on the DPR page and explains its risk beside it. The detail shows the clause, the suggested fix (*Compare options*, *Play on twin*) and a pinned accept / modify / reject bar. |
| **Live site** | Which parts are stopped, delayed or in progress right now? Filters open on *Has issues*. |
| **Part twin** (`/part/:corridor/:part`) | What is happening on this 500 m package or structure, and when will it be finished? |
| **Advisor** · *Fix a DPR finding* (`/advisor?obs=…`) | Which way should this finding be resolved, and what does each option gain or cost? |
| **Advisor** · *Design or repair a stretch* | What should we build or repair here, with which materials, and why? |
| **Story** (`/story/:obs`) | What exactly changes on the road, shown on the twin step by step? |
| **Corridors** | All ten highways side by side, with the source and validation of each one's geometry. |
| **Reports** | What does it all add up to? Every corridor against plan, what is holding work up, the conclusions and the DPR findings to fix first, on one screen. Opens the conclusive report and downloads the workbook. |
| **Ask Sahayak** (every page) | Anything about the highways, in English, हिन्दी or Hinglish. |

Twin controls: drag to travel along the road, right-drag to turn, scroll to zoom, double-click to jump, and W / S to drive. *Fly along* plays a guided flight down the corridor.

**Things to ask Sahayak**

```text
Which highways have work stopped right now?
is corridor pe kaam kahan ruka hua hai?
RW-040 ka kaam kab tak poora hoga?
इस हिस्से की स्थिति क्या है?
What are the biggest findings in the DPR review?
black cotton soil pe road banane me kya dikkat aati hai?
When should PMB be used?
What material should we use to repair this part?
What is the critical path method?
What is 15% of 790 crore?
Draft an email to the contractor about this part's delay.
```

---

## How it works

<details>
<summary><b>DPR pipeline</b></summary>

1. **Classify.** Each file in the package is assigned a role, such as Schedule A–D, design report, pavement report, plan and profile, cost estimate or BOQ.
2. **Extract.** Role-specific extractors read values with their source pointer. `ingest/pdfdoc.py` keeps page and bounding box for text, `extract/schedules.py` handles workbooks and `extract/reports.py` handles alignment, curve and KMZ data. Chainages are normalised to metres (`ingest/chainage.py`).
3. **Validate.** `rules/engine.py` runs 32 rule families against the extracted values and the clause library in `rules/codes.py`. Each rule emits an observation with severity, the clause, the value found against the value required, chainage and evidence pointers.
4. **Review.** The officer accepts, rejects or re-grades findings. Decisions and remarks are stored in SQLite with an audit trail (`db.py`).
5. **Benchmark.** `benchmark.py` injects known defects into copies of the extracted data, re-runs the rules and reports recall, along with the false-flag rate on an unmutated null control.

</details>

<details>
<summary><b>Risk notes and the conclusive report</b></summary>

`backend/app/risk.py` and `backend/app/portfolio_report.py`

- **Risk level** follows the final severity: Critical is *high risk* (breaks a mandatory limit), Major *significant*, Minor *moderate*, Advisory *low*.
- **Why it matters** comes from a short library keyed by rule family (curves, gradients, medians, pavement, service roads, schedules, cost), led by the fix advisor's own reason for this finding.
- **The gap** is worked out from the value found and the value required, with its unit and the share by which it misses.
- **On the page** the evidence is rendered without the baked-in highlight, so the viewer can dim the rest of the page, outline the value in the severity colour and anchor the note next to it.
- **Corridor verdicts:** red when the corridor is 10 points or more behind plan or the forecast runs more than 90 days late; amber at 4 points or 30 days.
- **The report** is built from the live simulator and the review in about 2–3 s. Charts are inline SVG, so it needs no network and prints cleanly. The workbook is written with openpyxl.

</details>

<details>
<summary><b>Construction simulator</b></summary>

`twin/sim.py` emits a feed in the shape of NHAI's AI-MC daily progress data for every corridor, over a WebSocket at `/ws/twin/{corridor}`.

- Each 500 m package advances through its pavement layers at rates drawn per corridor. Structures move through four stages.
- **Stoppages** (land acquisition, utility shifting, approvals, mining bans, weather, material supply) are seeded per corridor and halt progress until they clear on a stated date. **NCRs** hold a layer for re-testing.
- Each part gets an **ETA**: the expected finish date, days remaining and delay against plan.
- Near the end of the programme (93 %) the feed rewinds to the live-construction window, so the twin always has work in progress to show.

</details>

<details>
<summary><b>Digital twin</b></summary>

- Corridor geometry: `backend/scripts/build_corridors.py` routes each highway through OSRM. It keeps the result only if most of the route distance carries the target `ref` tag, then samples elevation from AWS Terrarium tiles.
- `twin/model.py` builds the corridor model: segments, cross-section, structures, side roads and 500 m stretches.
- The frontend (`frontend/src/twin`) renders terrain with satellite imagery, the road built layer by layer with PBR materials, structures, machines and crews, roadside trees and instanced traffic.
- **Traffic:** each vehicle kind is one `InstancedMesh` per material. Vehicles follow an Intelligent Driver Model, change lanes to overtake, and respawn with a new kind, colour and spacing.
- **Performance:** the scene graph is rebuilt only when the visible state changes, not on every feed tick. Pixel ratio and effects adapt to the measured frame rate.

</details>

<details>
<summary><b>Fixes and twin stories</b></summary>

`backend/app/fixes.py` turns an observation into a proposal: a title, a summary, key numbers, two or three options with effects, gains and drawbacks, a recommendation with its reason, and a story for the twin.

- **Dispatch by rule:**

  | Rule | Fix |
  |---|---|
  | TEC-01 | Horizontal curve radius |
  | TEC-04 | Transition curves |
  | TEC-05 | Gradient |
  | CON-07 | Design speed |
  | TEC-10 | Pavement thickness |
  | TEC-08 | Median |
  | SCH-06 / SCH-07 | Service roads |
  | SCH-08 | Approaches to structures |

  Other located findings get an extent fix. Findings with no chainage get a document fix, which has no story.
- **Geometry** is worked out in a local metric frame from the corridor centreline. A curve fix, for example, fits a new tangent–arc–tangent through the original intersection point and measures the inward shift and the land between the two arcs.
- **Project values** (length, civil cost per km, design traffic, subgrade CBR, the pavement layers) are read at run time from the review's extracted DPR data. Pavement lives reuse the Advisor's IRC:37 response model.
- **The story** is a list of overlays (paths, areas, bands, walls, grade lines, layer stacks, markers) and steps. Each step has a caption, metrics, the overlays to show and a camera shot (`high`, `oblique`, `top`, `side`, `close` or `driver`) at a chainage.
- **The frontend** (`twin/StoryLayer.tsx`) drapes the overlays on the built road or the terrain. Between shots it glides the camera with an exponential ease, and dragging hands control back to you.

Rates are indicative (for example RS wall ₹9,000/m², service road ₹2,900/m², land ₹1.2 Cr/ha). Use the output to support an engineering decision, not to replace one.

</details>

<details>
<summary><b>Advisor</b></summary>

`backend/app/advisor.py` is deterministic: every number can be traced to a formula or a clause.

- **Design traffic** in msa from CVPD, growth, design life, lanes, VDF and lane distribution (IRC:37).
- **Subgrade modulus** from CBR. **Strains** come from an Odemark equivalent thickness and Boussinesq solutions. **Fatigue and rutting lives** use the IRC:37-2018 equations at 90 % reliability.
- **Materials:** binder grade from temperature and traffic; base type from traffic and aggregate availability; GSB grading from drainage; fill and expansive-soil treatment from ground conditions.
- **Rigid option:** PQC on DLC, IRC:58.
- **Life-cycle cost:** construction plus discounted maintenance over 30 years at 8 %.
- **Maintenance tree** (IRC:81 / IRC:82 / IRC:115): from roughness, cracking, rutting and Benkelman deflection to routine, preventive, overlay (sized against the allowable deflection) or reconstruction.
- **Roughness:** HDM-4-style structural and environmental IRI growth, with and without the work.

Unit rates are indicative. Use the output to support an engineering decision, not to replace one.

</details>

<details>
<summary><b>Sahayak</b></summary>

`backend/app/chat.py`

1. **Detect the language** (English / Hindi / Hinglish) from script and a Hinglish word list.
2. **Understand the question:** corridor, part code, chainage, and intent (status, issues, portfolio, review, advisor, knowledge, general, or small talk). Context from the page fills in what the question leaves out only when the question is anchored to the project, so "critical path" or "write an email" is not mistaken for a status question. Greetings, thanks and "what can you do?" get an instant reply.
3. **Answer facts directly.** Status, issue, review and Advisor questions are answered by composers that read the live simulator, the review and the Advisor. They never invent numbers, and they write in all three languages.
4. **Retrieve knowledge** for everything else. Hybrid search (65 % keyword, 35 % embedding) runs over `chat_kb.json` and the clause library, with Hindi and Hinglish terms expanded to English. Hits below a relevance threshold are dropped, so an unrelated question gets no misleading reference.
5. **Generate** with the local model, streamed token by token as NDJSON. The model may use general knowledge, but the prompt forbids project figures that are not in the facts it is given.

Small local models write unreliable Hindi prose, so Hindi *explanations* come back in English under a Hindi heading, with a note saying so. Status, issue and review answers are always in Hindi.

</details>

---

## API reference

All endpoints are served by FastAPI on port 8000. Interactive docs are at **http://localhost:8000/docs**.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Backend status, rule and corridor counts |
| GET | `/api/review` | Review summary and all observations, with officer decisions |
| POST | `/api/review/{obs_id}` | Accept, reject or re-grade an observation |
| GET | `/api/extracted` · `/api/documents` | Extracted values and the document register |
| GET | `/api/evidence/page` · `/api/evidence/sheet` | Rendered source page region or sheet range (`plain=1` for the page without highlights) |
| GET | `/api/risk/{obs_id}` | Plain-language risk note for an observation: found, required, gap, why it matters, suggested change |
| GET | `/api/codes` · `/api/rules` | Clause library and rule catalogue |
| GET | `/api/audit` | Officer decision log |
| POST | `/api/jobs/upload` · `/api/jobs/run-sample` | Start a review job; follow it on `/ws/jobs/{id}` |
| GET | `/api/fix` | Which observations have a twin story |
| GET | `/api/fix/{obs_id}` | Fix proposal for an observation: options, recommendation and story |
| GET | `/api/benchmark` | Mutation-testing accuracy results |
| GET | `/api/report/summary` | Figures for the Reports page: corridors, causes, conclusions and DPR findings |
| GET | `/api/report/html` | The conclusive report for all highways and the DPR (printable) |
| GET | `/api/report/xlsx` | The portfolio workbook (8 sheets, native charts) |
| GET | `/api/twin/corridors` | The ten corridors |
| GET | `/api/twin/{cid}/model` · `/geometry` · `/state` · `/scurve` | Corridor model, centreline, live state and S-curve |
| WS | `/ws/twin/{cid}` | Live construction feed |
| POST | `/api/twin/speed` · `/api/twin/reset` | Simulation clock controls |
| GET | `/api/advisor/defaults?cid=&part=` | Advisor inputs prefilled for a corridor or part |
| POST | `/api/advisor` | Run the Advisor |
| POST | `/api/chat` | Ask Sahayak (streams NDJSON: `meta`, `token`, `note`, `done`) |
| GET | `/api/chat/health` | Model, embeddings and knowledge-base status |
| GET | `/api/tiles/{layer}/{z}/{x}/{y}` | Cached terrain and imagery tiles |
| GET | `/api/dprs` | Every corridor's DPR appraisal at a glance (add `?cid=` to the review endpoints for one corridor) |
| GET | `/api/overrun/info` | Overrun model card: data, cross-validated metrics, calibration, drivers |
| GET | `/api/overrun/prefill?cid=` | Forecast inputs as the corridor's DPR states them, with sources |
| POST | `/api/overrun/predict` | Finish-time distribution, delay, on-time and 12-month-slip chances, cost-revision chance and drivers |

---

## Project structure

```text
NHAI/
├── backend/
│   ├── app/
│   │   ├── main.py            FastAPI app: REST, WebSockets, jobs, reports, tile proxy
│   │   ├── pipeline.py        End-to-end DPR review
│   │   ├── ingest/            Document reading with source pointers, chainage utilities
│   │   ├── extract/           Role-specific extractors (schedules, reports, alignment)
│   │   ├── rules/             Clause library and the 32-family rule engine
│   │   ├── benchmark.py       Mutation-testing accuracy harness
│   │   ├── evidence.py        Page and sheet evidence rendering
│   │   ├── risk.py            Plain-language risk note for each finding
│   │   ├── portfolio_report.py  Conclusive report: HTML, Excel and summary JSON
│   │   ├── db.py              SQLite: officer decisions and audit log
│   │   ├── twin/              Corridor models and the construction simulator
│   │   ├── advisor.py         Material and repair decision model
│   │   ├── fixes.py           Fix proposals and twin stories for observations
│   │   ├── chat.py            Sahayak: routing, composers, retrieval, LLM
│   │   └── chat_kb.json       Curated NHAI / IRC / MoRTH knowledge base
│   ├── data/corridors/        Corridor geometry (OpenStreetMap-based)
│   ├── scripts/build_corridors.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/             One page per area: review, observations, live site, part, advisor …
│   │   ├── twin/              React Three Fiber twin: terrain, road, structures, crews, traffic, story overlays
│   │   ├── components/        Shell, evidence drawer, charts, Sahayak
│   │   └── lib/               API client, store, formatting
│   └── public/assets/tex/     CC0 PBR textures (see CREDITS.md)
├── PRODUCT.md                 Product brief
└── DESIGN.md                  Design system ("Measurement Book")
```

---

## Data, privacy and honesty

- **The hackathon DPR is not published.** The sample DPR material was provided solely for NHAI Hackathon 8.0 and may not be shared, published or used for any other purpose. This repository contains none of it, and nothing derived from it: no extracted values, review output, DPR-based geometry, screenshots or documentation built from it. `.gitignore` enforces this.
- **Everything runs locally.** DPR processing, the review, the Advisor and Sahayak (including the LLM) run on your machine. The only outbound requests are for map tiles, and they carry tile coordinates only.
- **MoSPI data stays local.** The Flash Report PDFs and the tables extracted from them sit in `backend/data/mospi/` (gitignored); only the code and the trained model files in `backend/app/ml/models/` are committed. Rebuild with `python -m app.ml.mospi_extract` and `python -m app.ml.overrun train`.
- **Simulated means labelled.** Construction progress on every corridor is a simulated AI-MC-style feed. The nine non-DPR corridors use real OpenStreetMap alignments with a parametric layout. The UI marks both wherever they appear.
- **Machine findings need an officer.** Every observation is a machine finding awaiting the officer's test-check.

---

## Limitations

- Construction progress, stoppages and NCRs are simulated, not connected to a live AI-MC feed.
- The overrun forecast infers completion from a project leaving MoSPI's ongoing list, so the month sits inside a gap between reports, and MoSPI notes that agencies under-report revised costs. Its inputs are headline figures; finish timing is mostly explained by the clock, and the project features add a modest, measured edge.
- The nine synthetic DPRs are generated for demonstration and are not NHAI documents.
- Fix proposals are screening estimates. The geometry is simplified (for example, a curve is re-fitted as a single arc through the original intersection point), and the costs use indicative rates. A consultant must still re-design and verify any fix.
- Advisor unit rates and some coefficients are indicative and should be calibrated to current SOR and local data before any real decision.
- The rule engine covers the clauses in its library, not every IRC and MoRTH provision. The extractors are tuned to the layouts seen in the sample package.
- On a CPU-only machine, Sahayak's free-form explanations take about 30–70 s with the 7B model. Fact answers take a few seconds.
- Hindi explanations are given in English, because local models up to 7B do not write reliable Hindi prose.

Work still open (next steps, known gaps in what is built, and features not built yet) is listed in [docs/REMAINING.md](docs/REMAINING.md).

---

## Credits

- **Map data:** © OpenStreetMap contributors (ODbL), routed with OSRM.
- **Elevation:** AWS Terrain Tiles (Mapzen Terrarium).
- **Imagery:** Esri World Imagery. © Esri and its data providers.
- **Textures:** Poly Haven (CC0). See `frontend/public/assets/CREDITS.md`.
- **Models:** Qwen 2.5 (Alibaba Cloud) and nomic-embed-text (Nomic AI), served locally by Ollama.
- **Standards referenced:** IRC:37, IRC:58, IRC:73, IRC:81, IRC:82, IRC:115, IRC:SP:84 and others, MoRTH Specifications for Road and Bridge Works. PRAMAAN cites these clauses; it does not reproduce the standards.

<p align="center"><sub>Built for NHAI Hackathon 8.0.</sub></p>
