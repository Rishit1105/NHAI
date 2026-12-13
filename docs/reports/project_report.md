::: {.opener .first data-n="00" data-sub="The project on one page"}
# At a glance

Every page of a highway DPR read, every value traced to its source, every finding proven, and the officer still decides.
:::

[A Detailed Project Report (DPR) fixes how a national highway will be built and what it will cost. Today an NHAI officer appraises a package of hundreds or thousands of pages by sampling, against codes and circulars that keep changing. Errors in the pages nobody opened are built in concrete, or paid for later in claims and change of scope.]{.lead}

**PRAMAAN** (Hindi for *proof*) reads the whole DPR package: reports, schedules, drawings, BOQs and cost estimates. It extracts every design value together with the page, cell or drawing region it came from. It then runs 55 deterministic rules against IRC codes, MoRTH specifications and the contract schedules. Every problem becomes a structured review observation: the deficiency, the value found, the value required, the clause, the evidence and a suggested action, graded Critical, Major, Minor or Advisory. The officer opens the evidence in one click and accepts, rejects or re-grades each finding. Each finding is also placed on a 3-D digital twin of the road it affects. Everything runs on one machine, offline, with free and open-source software. DPR content never leaves the server.

::: {.stats}
<div class="stat"><b>55</b><span>deterministic rules on every DPR, each tied to a verified clause</span></div>
<div class="stat y"><b>93.1%</b><span>of 306 planted errors caught on synthetic DPRs; 91.8% found at the right place</span></div>
<div class="stat"><b>100%</b><span>of pages accounted for on the coverage map: read, checked or flagged</span></div>
<div class="stat"><b>0</b><span>outbound connections in offline mode; AI runs on the machine</span></div>
:::

## Contents

[[TOC]]

<div class="note">

**Try it, read it.** The prototype runs with `docker compose up` and opens at `http://127.0.0.1:8080`. Press **Watch the pitch** on the landing page for a narrated tour of the live app. Source: **github.com/Rishit1105/NHAI**. Every figure in this report was measured on the prototype; where a figure comes from synthetic DPRs, it says so.

Made by **Team Outliers**: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani and Shreyas Kale.

</div>

::: {.opener data-n="01" data-sub="What goes wrong in DPR appraisal, and why"}
# The problem

DPRs are long, inter-dependent and checked by sampling. The errors that matter hide in the pages and rows nobody had time to open.
:::

## What we solve, in one line

[NHAI officers cannot read and cross-check every page of a DPR against every applicable code and every other document in it, so errors in design, schedules, drawings and costs pass into the contract unnoticed.]{.oneline}

A DPR package is not one document. It is a set of documents that must agree with each other and with the codes: the main report, design chapters, traffic and pavement reports, Schedules A to D of the concession or EPC agreement, the typical cross-section (TCS) schedule, General Arrangement Drawings (GADs), plan-and-profile sheets, the Bill of Quantities (BOQ) and the cost estimate. One structure appears in Schedule A as it exists today, in Schedule B as proposed, on its GAD with its dimensions, and in the BOQ with its quantities and cost. Each of those is a place where a number can be wrong, and a place where two numbers can disagree.

## Aspects of the problem

| Aspect | What happens in appraisal today | Why it matters |
|---|---|---|
| **Volume** | A DPR package runs to hundreds or thousands of pages across a dozen or more files. | No officer can read it all in the time allowed, so review is by sampling. |
| **Cross-document consistency** | A span, clearance or chainage must match across Schedule A, Schedule B, the GAD and the report. They are compared by eye, if at all. | A mismatch becomes a design change during construction, or a change-of-scope claim. |
| **Technical compliance** | Curve radii, superelevation, gradients, sight distance, clearances, widths and pavement layers must meet IRC and MoRTH limits that differ by terrain and road type. | A sub-standard curve or clearance is built, and is expensive or impossible to correct later. |
| **Quantities and costs** | Bill totals, abstracts and the cost in the report are carried by hand; items can repeat; units and rates can be wrong. | The estimate is inflated or understated, and the error propagates to the sanction. |
| **Changing codes** | New IRC editions and MoRTH circulars change limits. Past DPRs are not re-checked when they do. | Designs follow superseded clauses. |
| **Traceability** | Observations cite a clause from memory and a page loosely. | Consultants dispute comments; compliance takes extra rounds. |
| **Resubmissions** | When the consultant resubmits, which comments were fixed is checked by hand. | Each revision cycle costs weeks. |

## Root cause: the information is there, but nobody can join it up

The DPR already contains everything needed to find its own errors. The schedule says 20 m; the drawing says 18 m. The code requires 5.5 m; the schedule says 5.0 m. The bill totals ₹X; its items add up to ₹Y. The difficulty is not missing information but scale and connection:

1. **Values are trapped in pages.** A number in a PDF table or a drawing title block cannot be compared with anything until someone reads it.
2. **Documents are reviewed one at a time.** The checks that matter most compare documents with each other, and those are the checks sampling skips.
3. **Rules live in people's heads.** Which clause applies, in which edition, for which terrain, depends on the reviewer.
4. **Nothing records what was not checked.** A review comment shows what was found, never what was not looked at.

## Who is affected

| Stakeholder | What they lose today |
|---|---|
| **Appraising officer (RO, PIU, HQ technical divisions)** | Time: long packages under deadline; certainty: no way to show what was and was not checked. |
| **NHAI as owner** | Money and time: errors found during construction become change of scope, claims and delays. |
| **DPR consultant** | Rounds of comments that are hard to trace to a page; late discovery of their own errors. |
| **Contractor** | Ambiguous scope where documents disagree; redesign during construction. |
| **Road users** | A sub-standard curve, clearance or drainage design lasts for the life of the road. |

::: {.opener data-n="02" data-sub="Current approaches and the gaps they leave"}
# How it is handled today

Good expertise and good tools exist. None of them reads the whole package and checks it end to end, with evidence an officer can verify.
:::

| Approach | What it does well | The gap that matters |
|---|---|---|
| **Manual appraisal by officers** | Engineering judgement, knowledge of the site and the project's history. | Sampling: no time to read every page or add every BOQ line again; results vary between reviewers. |
| **Consultant's own quality checks** | The consultant knows the design best. | The checker is the author; checks are not visible to NHAI. |
| **Spreadsheet checks** | Fast arithmetic on one workbook. | Only what is typed in; no link to reports or drawings; no evidence trail. |
| **PDF search and reading tools** | Find a word or a number. | Do not understand schedules, drawings or codes; cannot compare documents. |
| **Generic cloud AI assistants** | Summarise and answer questions. | A confidential DPR must not be sent to a cloud service; free-text answers are not evidence and can invent clauses. |
| **Project monitoring systems (PMIS, dashboards)** | Track progress and spend after award. | Do not appraise the DPR itself. |

<div class="note">

**What the problem needs** is a tool that reads everything, checks across documents, cites the exact source of every value, uses only verified clauses, never decides on its own, and never sends DPR content off the machine. PRAMAAN is designed around exactly those six requirements.

</div>

::: {.opener data-n="03" data-sub="Five principles, and where the edge comes from"}
# Our approach

Rules find the errors. AI helps read and write. Every value keeps its source. The officer decides. Nothing leaves the machine.
:::

## Five principles

| Principle | What it means in practice |
|---|---|
| **1. Rules find the errors** | Findings come from 55 deterministic rules, not from a language model. The same DPR always gives the same findings, and every finding can be explained. |
| **2. Every value keeps its source** | Each extracted value carries its document and page and bounding box, or its sheet and cell, or its drawing region. A finding points at every value it used. |
| **3. Nothing invented** | Clause numbers and limits come only from a clause register in which each entry records where and when it was verified. Generated text is checked against the rule's own figures. Anything synthetic, simulated or estimated is labelled. |
| **4. The officer decides** | Every finding is "pending officer review" until an officer accepts, rejects or re-grades it. Each decision is recorded in a hash-chained audit log. |
| **5. Confidential by design** | All processing, including any AI, runs on the machine. Offline mode blocks every outbound connection, and a badge shows the real state. |

## Where the edge comes from

- **It reads drawings as data.** Spans, clearances and chainages are read from GAD title blocks and dimension chains, and from scanned sheets by local OCR, then compared with Schedule B. This is the check sampling most often skips.
- **It joins the documents.** Schedule A is matched to Schedule B through the DPR's own chainage equation, so a structure is not reported missing just because existing and design chainages differ.
- **It proves coverage.** A map shows every page and sheet and what happened to it: a finding, checked by a rule, extracted, read only, or failed. The officer can see what was *not* checked.
- **It handles the loop, not just the first review.** Resubmissions are compared with the previous version: what was fixed, what is still open, what changed but is still wrong, what is new.
- **It fits NHAI as it is.** It runs on one ordinary server, offline, and exchanges data through formats NHAI's systems already take: Word for eOffice, PostgreSQL, OData for Power BI, and files for PMIS, PM Gati Shakti and Bhoomi Rashi.

::: {.opener data-n="04" data-sub="The prototype, screen by screen"}
# The solution

A walk through PRAMAAN on a synthetic DPR for NH-16 Chennai–Tada, generated from the real alignment with planted defects. It is not an NHAI document.
:::

<figure><img src="../img/readme/theatre.jpg"><figcaption><b>Figure 1</b>  The live review theatre: PRAMAAN sorts the package, reads every document and runs each family of checks while the officer watches.</figcaption></figure>

## 1. A DPR goes in

The officer uploads the package, or drops it in a shared folder that PRAMAAN watches. Each file is classified (report, schedule, BOQ, drawing, alignment), read, and its values extracted with their source. A review of a 95-page synthetic DPR takes about 11 seconds; a real 650-page package took 72 seconds on a laptop.

<figure><img src="../img/readme/overview.jpg"><figcaption><b>Figure 2</b>  The corridor at a glance: findings at their real chainage, counts by severity, and the officer's progress.</figcaption></figure>

## 2. Findings come out, with proof

Each observation states the deficiency, the value found and the value required, the clause, and the action. The evidence opens on the source page with the value marked. The officer presses A to accept, R to reject, or re-grades the severity; the decision is recorded.

<figure><img src="../img/readme/observations.jpg"><figcaption><b>Figure 3</b>  The observation register: a finding, its evidence page with the value marked, and the officer's decision controls.</figcaption></figure>

> **Major · DRG-01 · Spans of the VUP at 8+870 differ: drawing and Schedule B.** Drawing NH16/GAD/VUP-02 shows 1 × 18 m (total 18 m) for the vehicular underpass at 8+870. Schedule B lists 1 × 20 m (total 20 m), a difference of 2 m in total span. *Action:* confirm the arrangement from the hydraulic and structural design, then revise the drawing or Schedule B so both agree before bidding. *Evidence:* GAD Drawings p. 6; Schedule B p. 2. *Status:* pending officer review.

## 3. Proof that every page was read

<figure><img src="../img/readme/coverage.jpg"><figcaption><b>Figure 4</b>  The coverage map: one square per page or sheet, coloured by what happened to it. Gaps are shown, not hidden.</figcaption></figure>

## 4. Drawings, structures and costs

<div class="twocol">
<figure><img src="../img/readme/drawings.jpg"><figcaption><b>Figure 5</b>  Drawings read as data and compared with Schedule B.</figcaption></figure>
<figure><img src="../img/readme/structures.jpg"><figcaption><b>Figure 6</b>  One card per structure: schedule, drawing and report side by side.</figcaption></figure>
</div>

<div class="twocol">
<figure><img src="../img/readme/cost.jpg"><figcaption><b>Figure 7</b>  The cost ledger: every BOQ line added again at every level.</figcaption></figure>
<figure><img src="../img/readme/consistency.jpg"><figcaption><b>Figure 8</b>  Nineteen parameters compared across eight documents.</figcaption></figure>
</div>

## 5. The design as a model

<div class="twocol">
<figure><img src="../img/readme/twin-bridge.jpg"><figcaption><b>Figure 9</b>  Bridge twin: a structure built from its drawing, against the schedule.</figcaption></figure>
<figure><img src="../img/readme/twin-safety.jpg"><figcaption><b>Figure 10</b>  Safety twin: curves needing more grip than the limit at a chosen speed.</figcaption></figure>
</div>

<div class="twocol">
<figure><img src="../img/readme/twin-flood.jpg"><figcaption><b>Figure 11</b>  Flood twin: low points along the road over real terrain.</figcaption></figure>
<figure><img src="../img/readme/overlay.jpg"><figcaption><b>Figure 12</b>  Design on satellite imagery: waterway crossings with no structure in Schedule B.</figcaption></figure>
</div>

## 6. The loop: resubmission, workload and the next DPR

<div class="twocol">
<figure><img src="../img/readme/intake.jpg"><figcaption><b>Figure 13</b>  Intake: packages from the shared folder, each resubmission compared with the last.</figcaption></figure>
<figure><img src="../img/readme/revisions.jpg"><figcaption><b>Figure 14</b>  Revisions: fixed, still open, changed and new, with a compliance sheet.</figcaption></figure>
</div>

::: {.opener data-n="05" data-sub="Stack, architecture and workflow"}
# Technology

One server, one container, open-source parts. The technical report gives the full design; this section is the overview.
:::

## Technology stack

| Layer | Used in the prototype | Why |
|---|---|---|
| **Backend** | Python 3.12, FastAPI, PyMuPDF, openpyxl, SQLite | Mature, open-source, runs on any NIC server; PyMuPDF keeps each word's position on the page. |
| **Reading drawings and scans** | Own drawing parser; Tesseract 5 OCR; a small layout model (scikit-learn) | All local; no GPU needed. |
| **Rules** | 55 deterministic rules in Python; YAML rule packs; versioned clause register | Same input, same output; engineers can add checks without programming. |
| **Language AI (optional)** | Ollama on localhost with Qwen 2.5; Whisper for voice | DPR text goes only to a model on the same machine; the review works without it. |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS | Fast, accessible (Lighthouse accessibility 100). |
| **3-D twin** | three.js with React Three Fiber; AWS Terrain Tiles; Esri imagery | Real terrain and imagery; tiles carry only map coordinates. |
| **Data out** | OData v4, PostgreSQL script, Word, JSON schema, CSV | The formats NHAI's systems already read. |
| **Deployment** | Docker Compose; air-gapped install guide | One command; works without internet. |

## System architecture

::: {.layers}
<div class="layer"><div>Officer</div><div><span class="chip g">Browser</span><span class="chip">Review pages</span><span class="chip">Observation register</span><span class="chip">Coverage</span><span class="chip">3-D twins</span><span class="chip">Pitch &amp; tour</span></div></div>
<div class="layer"><div>Intake</div><div><span class="chip g">Upload</span><span class="chip g">Watched inbox folder</span><span class="chip">Revision compare</span></div></div>
<div class="layer"><div>Pipeline</div><div><span class="chip">Classify</span><span class="chip">Extract text, tables, cells</span><span class="chip">Drawings + OCR</span><span class="chip g">Evidence graph</span><span class="chip g">55 rules</span><span class="chip">Critic</span><span class="chip">Writer + figure check</span></div></div>
<div class="layer"><div>Store</div><div><span class="chip">Decisions</span><span class="chip g">Hash-chained audit</span><span class="chip">Users &amp; roles</span><span class="chip">Warehouse (star schema)</span></div></div>
<div class="layer"><div>Out</div><div><span class="chip">Word memo (eOffice)</span><span class="chip">PostgreSQL</span><span class="chip">OData (Power BI)</span><span class="chip">PMIS / Gati Shakti / Bhoomi Rashi files</span><span class="chip">Webhooks</span><span class="chip">Metrics</span></div></div>
<div class="layer"><div>Local AI</div><div><span class="chip">Ollama on localhost only</span><span class="chip">Whisper (voice)</span><span class="chip">Tesseract (OCR)</span></div></div>
:::

<p style="font-size:8.2pt;color:#57514a"><b style="color:#0b6b3a">Figure 15</b>  System layers. Everything runs on one server; only map tiles are fetched from outside, carrying map coordinates and no DPR content.</p>

## Review workflow

::: {.flow}
<div><b>1 · Intake</b>Upload or shared folder; files classified</div>
<div><b>2 · Extract</b>Text, tables, cells, drawings, OCR; each value with its source</div>
<div><b>3 · Check</b>55 rules against codes and other documents</div>
<div><b>4 · Criticise</b>Each Critical and Major finding re-checked at its source</div>
<div><b>5 · Write</b>Observation in the rule's words; figures verified</div>
<div class="dark"><b>6 · Decide</b>Officer accepts, rejects or re-grades; audit</div>
:::

::: {.opener data-n="06" data-sub="How the main checks decide, with worked examples"}
# Features and logic

What each family of checks looks at, what it compares, and what it reports.
:::

| Family | What is checked | Kind of finding it raises (illustrative) |
|---|---|---|
| **Technical (TEC, TRF)** | Curve radius by terrain (IRC:SP:84 Table 2.6), superelevation, radius for design speed, transitions, gradients (Table 2.8), vertical curve K-values (IRC:SP:23), underpass clearances (Cl. 2.10.2), median width, pavement design inputs, crust against Schedule B, structure classification (IRC:5), lane widths, lanes for design traffic, seismic zone | Horizontal curve of 230 m in plain terrain, below the 250 m absolute minimum |
| **Schedules (SCH)** | TCS segment arithmetic and continuity; Schedule B TCS against the stand-alone TCS schedule; service and slip roads; side roads; separators; rigid pavement; reconstruction scope | A gap in the TCS schedule between two consecutive rows |
| **Completeness and consistency (CON)** | Structure inventory, DPR against Schedule B; Schedule A totals; project length across documents; chainage tables; junctions; existing structures through the chainage equation; reduced design speed; the 19-parameter matrix | Design speed 100 km/h in the report, 80 km/h in Schedule B |
| **Drawings (DRG)** | GAD spans and chainages against Schedule B; a drawing for every structure and a structure for every drawing; drawing list against title blocks; dimension chains; cross-sections; underpass clearance on the drawing; unreadable sheets | VUP at 8+870: 1 × 18 m on the drawing, 1 × 20 m in Schedule B |
| **Cost (CST)** | Cost abstract arithmetic; abstract against the workbook; workbook integrity; BOQ item arithmetic; totals at every level; items counted twice; quantities worked out again; rates, units, one rate per item; cost per km; unpriced items; earthwork sheets; rates against the schedule of rates | Bill 3 total is ₹X but its items add up to ₹Y |

## Worked example: a structure that is not missing

*An illustration of how the check works.* Schedule A lists an existing minor bridge at existing chainage 14+200; Schedule B lists the same bridge at design chainage 16+050 because the alignment was shortened by a bypass upstream. A naive check reports the bridge missing from Schedule B. PRAMAAN builds the DPR's own chainage equation from the anchor points the schedules state (project ends, realignment and bypass from/to pairs), converts 14+200 to design chainage, finds the bridge within 150 m, and compares only its span. If the spans differ, the finding says the match was made "by the DPR's chainage equation", so the officer can see why.

## Worked example: costs added again

For every bill, PRAMAAN multiplies quantity by rate for each item, adds the items, compares the sum with the bill total, carries the bill totals to the abstract, applies the build-up the abstract states (labour cess, GST, contingencies, supervision, escalation), and compares the result with the cost in the main report. A difference at any level becomes a finding that names the sheet and cell at both ends.

## Worked example: a clearance below the code

The safety twin and the TEC-07 rule both read the vertical clearance of each underpass from Schedule B and the drawing. The register holds the limit with its clause and verification record (VUP 5.5 m vertical and 20.0 m horizontal under IRC:SP:84 Cl. 2.10.2). A VUP at 5.0 m is reported with the value found, the value required, the clause and both pages.

## Around the review

- **Ask the DPR.** Questions in plain words, typed or spoken in Hindi or English. Every answer is a line of the DPR itself, shown on its page, so it cannot say anything the DPR does not.
- **Bilingual memo.** Accepted findings become an observation memo in English and Hindi, as a Word file for the eOffice file.
- **Revision tracker and compliance sheet.** A finding counts as fixed only when its entry is found again in the new version, read and passing.
- **Workload board.** Every DPR's deadline, pace and open Critical findings, by regional office and PIU.
- **Site screens.** Forests, wetlands, waterway and railway crossings, heritage sites and flood-prone low points, from open data.
- **The pitch.** A narrated, chapter-by-chapter tour that drives the live app, for briefings and demonstrations.

::: {.opener data-n="07" data-sub="How easily PRAMAAN plugs into what NHAI already runs"}
# Integration with NHAI's systems

No new cloud account, licence or vendor. Each integration is built, tested, and switched on with a setting or a command.
:::

| NHAI today | How PRAMAAN connects | What it takes to switch on |
|---|---|---|
| **DPR receipt** (share, eOffice, e-mail) | A watched inbox folder; one folder per project, one per submission. Each package is reviewed on arrival and compared with the previous one. Nothing in the inbox is moved or deleted. | Mount the share and set `PRAMAAN_INBOX` |
| **eOffice** | Bilingual observation memo as Word, and an export in an eOffice-ready shape | A button |
| **NHAI Datalake / PMIS** | A PostgreSQL script of the whole warehouse, re-loadable every night; JSON in the published `pramaan.observation.v1` schema | One `psql -f` in a nightly job |
| **Power BI** | A live OData v4 feed, or CSVs with a Power Query script | Paste the feed address into Power BI |
| **PM Gati Shakti, Bhoomi Rashi** | File exports of the alignment, structures and land estimate | A download |
| **Office sign-in** | OpenID Connect single sign-on with any OIDC server the office runs, or local users with three roles | Five settings |
| **Other systems** | Signed webhooks when a review ends, to office-network addresses only; IDs and counts, never DPR text | Add an address on the admin page |
| **NIC monitoring** | `/metrics` in Prometheus format: jobs, decisions, intake, audit chain, backup age, free disk | Point the monitoring server at it |
| **Backups** | Nightly archive with SHA-256 for every file; restore checks the hashes and the audit chain and keeps what it replaces | Set `PRAMAAN_BACKUP_DIR` |
| **Servers without internet** | Offline mode on by default; images carried in on a disk | Follow the air-gapped guide |

## Three steps to run it in an office

::: {.flow}
<div><b>1 · Install</b>One virtual machine; <code>docker compose up -d</code>; offline mode on</div>
<div><b>2 · Connect</b>Mount the DPR share as the inbox; set the backup folder; add users or SSO</div>
<div><b>3 · Report</b>Nightly PostgreSQL load for PMIS; Power BI on the OData feed; monitoring on /metrics</div>
<div class="dark"><b>Ready</b>Consultants' DPRs are reviewed as they arrive</div>
:::

<div class="good">

**Nothing changes the officer's authority or NHAI's existing process.** PRAMAAN produces a first, fully evidenced review and the paperwork around it; the officer still decides and signs.

</div>

::: {.opener data-n="08" data-sub="Technical, operational, economic; scalability and sustainability"}
# Feasibility and sustainability

It works today, on hardware NHAI already has, with no running cost beyond the server.
:::

## Feasibility

| Dimension | Evidence |
|---|---|
| **Technical** | Working prototype; 375 automated backend tests passing; same findings on every re-run; documented API (OpenAPI, 126+ endpoints) with a typed client. |
| **Operational** | One container; one command; offline; nightly backups with verified restore; Prometheus metrics; role-based access and single sign-on; tamper-evident audit. |
| **Data and confidentiality** | DPR content never leaves the machine. AI runs locally. `dpr-samples/` and received packages are never committed or uploaded. |
| **Economic** | Free and open-source software throughout; no per-user licence, no cloud subscription, no GPU. Every library, model and dataset is listed with its licence. |
| **Organisational** | Assists, never decides: no change to who approves a DPR; outputs in the formats officers already use. |

## Scalability (measured)

| Measurement | Result |
|---|---|
| One 95-page synthetic DPR | 10.7 s, 309 MB peak memory |
| One real 650-page DPR package | 71.9 s, 747 MB peak memory |
| 18 DPRs in parallel, 7 worker processes | 42.7 DPRs a minute; 3.58 × faster than one process |
| A basic 4-core, 8 GB virtual machine (estimate) | About 120 DPRs of 650 pages an hour |

<div class="bar"><span>1 worker</span><div class="t"><i style="width:27.9%"></i></div><span class="v">11.9 /min</span></div>
<div class="bar"><span>2 workers</span><div class="t"><i style="width:52.5%"></i></div><span class="v">22.4 /min</span></div>
<div class="bar"><span>4 workers</span><div class="t"><i style="width:65.3%"></i></div><span class="v">27.9 /min</span></div>
<div class="bar"><span>7 workers</span><div class="t"><i style="width:100%"></i></div><span class="v">42.7 /min</span></div>
<p style="font-size:8.2pt;color:#57514a"><b style="color:#0b6b3a">Figure 16</b>  DPRs reviewed a minute by number of worker processes (synthetic DPRs of about 100 pages, 8-core laptop).</p>

## Sustainability

- **Rules are data.** Limits and clauses live in the clause register and YAML rule packs. A new IRC edition or circular is a register update, not a code change, and PRAMAAN shows which past findings it changes.
- **It learns from officers, not from the internet.** Accept, reject and re-grade decisions measure precision per rule and suggest severity changes, which an officer approves.
- **No lock-in, easy to maintain.** Data leaves in open formats (PostgreSQL, CSV, JSON with schema, OData, Word); the code is plain Python and TypeScript, covered by 375 tests.

::: {.opener data-n="09" data-sub="What was measured, how, and what it does not show"}
# Accuracy and proof

A real DPR has no answer key. So errors are planted where the truth is known, and precision on real DPRs comes from officers' decisions.
:::

| What | Result | Test set |
|---|---|---|
| Planted errors caught (mutation test) | **93.1%** of 306; **91.8%** at the right place | Synthetic DPRs |
| Field extraction | **243 / 243** fields correct | 9 synthetic DPRs |
| Table reading | **8,216 / 8,216** cells (PyMuPDF's own reader: 64.9%) | Synthetic tables without ruling lines |
| Drawing defects | **24 / 24** found, 0 false alarms | 403 synthetic sheets |
| BOQ defects | **736 / 736** found, 0 false alarms | 180 synthetic BOQs |
| OCR, clean scans | **0.36%** character error; all 139 numbers read | 9 sheets, 4,999 characters |
| OCR, degraded scans | 27.85% character error; 83.5% of numbers read | Same sheets, rotated, low resolution, noise |
| Drawing layout model | 100% on seen layouts; **67%** on an unseen title-block layout | Synthetic sheets |
| Ask the DPR retrieval | hit@1 **1.000** | 72 questions |
| Re-run consistency | Same DPR, same findings | Re-run test |

<div class="bar"><span>Planted errors caught</span><div class="t"><i style="width:93.1%"></i></div><span class="v">93.1%</span></div>
<div class="bar"><span>Found at the right place</span><div class="t"><i style="width:91.8%"></i></div><span class="v">91.8%</span></div>
<div class="bar"><span>OCR numbers, degraded scans</span><div class="t"><i class="y" style="width:83.5%"></i></div><span class="v">83.5%</span></div>
<div class="bar"><span>Layout model, unseen layout</span><div class="t"><i class="r" style="width:67%"></i></div><span class="v">67%</span></div>

<div class="limit">

**What these figures do not show.** How PRAMAAN does on real DPRs from other consultants, with layouts it has not seen. The pilot (Section 11) exists to measure that, from officers' own accept and reject decisions, which the app already tracks per rule.

</div>

::: {.opener data-n="10" data-sub="What changes, and for whom"}
# Impact

From sampled review to complete review, with the evidence on the screen.
:::

| For | Today | With PRAMAAN |
|---|---|---|
| **Appraising officer** | Samples pages; searches for values; writes comments by hand | Starts from a complete, evidenced first review; verifies each finding in one click; memo drafted in two languages |
| **NHAI** | Errors surface in construction as change of scope and claims | Errors caught before bidding; every review auditable; data in PMIS and Power BI |
| **Consultant** | Comments hard to trace; several rounds | Each comment names page, value and clause; compliance sheet per revision |
| **Management** | No view across DPRs | Workload by office and PIU; findings across DPRs; consultant quality index |
| **Road users** | Sub-standard geometry or clearance can be built | More of it caught at design stage |

<div class="note">

We do not claim a time saving or a cost saving in rupees: neither has been measured on NHAI's real process. Phase 1 of the rollout measures review time per DPR before and after, on the workload board.

</div>

::: {.opener data-n="11" data-sub="A measured rollout, and what we build next"}
# Rollout and roadmap

Shadow first, measure, then assist. Each phase has an exit check visible in the app.
:::

::: {.timeline}
<div><span>Phase 0 · 1 week</span><b>Install</b>One VM at NIC or a regional office; offline; backups and inbox connected.</div>
<div><span>Phase 1 · 2–3 months</span><b>Shadow pilot</b>One RO; officers review as usual; PRAMAAN runs beside them; officers mark its findings.</div>
<div><span>Phase 2 · 3 months</span><b>Assisted review</b>Findings used as the first draft of comments; resubmissions through the inbox.</div>
<div><span>Phase 3 · ongoing</span><b>More offices</b>One RO at a time, or one server per zone; office rule packs.</div>
:::

| Phase | Exit check |
|---|---|
| 0 · Install | Health, metrics and a backup-restore drill pass |
| 1 · Shadow pilot | Precision from officers' decisions at least 80% for Critical and Major findings; no Critical issue missed that the officer found |
| 2 · Assisted review | Review time per DPR compared with Phase 1; compliance sheets used with consultants |
| 3 · More offices | The same checks per office, on the office filter of the workload board |

## What we build next

- A reader for DXF drawings and plan-and-profile sheets, and limits for six-lane roads and expressways.
- A consultant self-check: the same rules, run by the consultant before submission.
- Hydraulic checks for drainage, and a soil screen where licensed data allows.
- A shared PostgreSQL store for many offices writing at once.

## Honest limits

- Accuracy is measured on synthetic DPRs and planted errors; precision on real DPRs is still to be measured in the pilot.
- The layout model falls to 67% on an unseen drawing layout; OCR is weak on poor scans.
- Limits assume four-lane roads; drainage is a crossing screen, not a hydraulic check.
- Construction progress in the twin is simulated and labelled.

::: {.opener data-n="12" data-sub="Who built it, and where to find it"}
# Team and links

Made by Team Outliers for NHAI Hackathon 8.0.
:::

::: {.stats}
<div class="stat"><b style="font-size:12pt">Swayam Panchal</b><span>Team Outliers</span></div>
<div class="stat y"><b style="font-size:12pt">Rishit Lahoti</b><span>Team Outliers</span></div>
<div class="stat"><b style="font-size:12pt">Jeevesh Bodhani</b><span>Team Outliers</span></div>
<div class="stat y"><b style="font-size:12pt">Shreyas Kale</b><span>Team Outliers</span></div>
:::

| Resource | Where |
|---|---|
| Source code | github.com/Rishit1105/NHAI |
| Run it | `docker compose up` · http://127.0.0.1:8080 |
| Technical report | docs/PRAMAAN_Technical_Report.pdf |
| Adoption plan | docs/07_Adoption_Plan.md |
| Accuracy assessment | docs/03_Accuracy_Assessment.md |

## Sources and credits

- IRC and MoRTH publications cited by clause from PRAMAAN's verified register (IRC:SP:84-2019, IRC:SP:23, IRC:73, IRC:5-2015, IS 1893 and others). PRAMAAN cites clauses; it does not reproduce the standards.
- Map data © OpenStreetMap contributors (ODbL); elevation from AWS Terrain Tiles; imagery © Esri World Imagery and its data providers.
- Software and models are listed with their licences in THIRD_PARTY_LICENSES.md and docs/DATA_SOURCES.md.
- The NHAI sample DPR provided for the hackathon is not included in, or published with, this project.
