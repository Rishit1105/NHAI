::: {.opener .first data-n="00" data-sub="The project on one page"}
# At a glance

Every page of a highway DPR read, every value traced to its source, every finding proven, and the officer still decides.
:::

[A Detailed Project Report (DPR) fixes how a national highway will be built and what it will cost. Today an NHAI officer appraises a package of hundreds or thousands of pages by sampling, against codes and circulars that keep changing. Errors in the pages nobody opened are built in concrete, or paid for later in claims and change of scope.]{.lead}

**PRAMAAN** (Hindi for *proof*) reads the whole DPR package: reports, schedules, drawings, bills of quantities (BOQs) and cost estimates. It extracts every design value together with the page, cell or drawing region it came from. It then runs 55 deterministic rules against IRC codes, MoRTH specifications and the contract schedules. Every problem becomes a structured review observation: the deficiency, the value found, the value required, the clause, the evidence and a suggested action, graded Critical, Major, Minor or Advisory. The officer opens the evidence in one click and accepts, rejects or re-grades each finding, and every decision is written to a tamper-evident audit chain. Each finding is also placed on a 3-D digital twin of the road it affects, so a wrong clearance or a sharp curve is seen where it is, not only read about. Everything runs on one machine, offline, with free and open-source software. DPR content never leaves the server, and the optional language model runs on the same machine.

::: {.stats}
<div class="stat"><b>55</b><span>deterministic rules on every DPR, each tied to a verified clause</span></div>
<div class="stat y"><b>93.1%</b><span>of 306 planted errors caught on synthetic DPRs; 91.8% found at the right place</span></div>
<div class="stat"><b>100%</b><span>of pages accounted for on the coverage map: read, checked or flagged</span></div>
<div class="stat"><b>0</b><span>outbound connections in offline mode; any AI runs on the machine</span></div>
:::

::: {.stats}
<div class="stat"><b>72 s</b><span>to review a real 650-page DPR package on a laptop (747 MB peak memory)</span></div>
<div class="stat y"><b>42.7</b><span>DPRs reviewed a minute on 7 worker processes; no GPU needed</span></div>
<div class="stat"><b>375</b><span>automated backend tests, all passing; same DPR, same findings, every time</span></div>
<div class="stat"><b>8</b><span>ways out to NHAI's systems: eOffice, PMIS, Power BI, Gati Shakti, Bhoomi Rashi and more</span></div>
:::

<figure class="wide"><img src="../img/readme/landing.jpg"><figcaption><b>Figure</b>  The PRAMAAN landing page: the corridor in 3-D over satellite imagery and real terrain, with the review's findings placed on the road.</figcaption></figure>

## Contents

[[TOC]]

<div class="note">

**Try it, read it.** The prototype runs with `docker compose up` and opens at `http://127.0.0.1:8080`. Press **Watch the pitch** on the landing page for a narrated tour that drives the live app chapter by chapter. Source: **github.com/Rishit1105/NHAI**. The companion *Technical Report* gives the full design, all 55 rules, the data model and the interfaces. Every figure in this report was measured on the prototype; where a figure comes from synthetic DPRs, it says so. Screens shown use synthetic DPRs generated from real alignments; they are not NHAI documents.

Made by **Team Outliers**: Swayam Panchal, Rishit Lahoti, Jeevesh Bodhani and Shreyas Kale.

</div>

::: {.opener data-n="01" data-sub="What goes wrong in DPR appraisal, and why"}
# The problem

DPRs are long, inter-dependent and checked by sampling. The errors that matter hide in the pages and rows nobody had time to open.
:::

## What we solve, in one line

[NHAI officers cannot read and cross-check every page of a DPR against every applicable code and every other document in it, so errors in design, schedules, drawings and costs pass into the contract unnoticed.]{.oneline}

## Why the DPR matters so much

The DPR is the point at which a highway project is cheapest to correct. Once a DPR is approved, its schedules become the contract's Schedules A to D, its drawings become the basis of the contractor's design, and its BOQ and estimate become the basis of the sanctioned cost. An error caught in appraisal costs an officer's comment and a consultant's revision. The same error caught during construction costs a change of scope, a claim, a delay, or a design compromise that the road carries for the rest of its life. Appraisal is therefore the highest-leverage moment in the project, and it is also the moment with the least time per page.

## The DPR package

A DPR package is not one document. It is a set of documents that must agree with each other and with the codes.

| Document | What it fixes | What it must agree with |
|---|---|---|
| **Main report and design chapters** | Project length, design speed, terrain, lanes, design traffic, structures, cost | Every other document |
| **Traffic and pavement reports** | Design traffic (msa), subgrade CBR, layer thicknesses | Schedule B pavement, BOQ quantities |
| **Schedule A** (site of the project) | The road as it exists: extent, land, existing structures, junctions | Schedule B through the chainage equation |
| **Schedule B** (development) | What will be built: cross-sections, structures, service roads, pavement | TCS schedule, drawings, BOQ, codes |
| **Schedules C and D** | Project facilities; specifications and standards | Schedule B, codes |
| **Typical cross-section (TCS) schedule** | Which cross-section applies at which chainage | Schedule B TCS table |
| **General Arrangement Drawings (GADs)** | Spans, clearances, dimensions of each structure | Schedule B structure lists, codes |
| **Plan and profile, curve reports** | Alignment, radii, superelevation, gradients, vertical curves | Codes for the design speed and terrain |
| **Bill of Quantities and cost estimate** | Every item's quantity, rate and amount; bill totals; the abstract | The report's cost; Schedule B dimensions |

One structure appears in Schedule A as it exists, in Schedule B as proposed, on its GAD with its dimensions, and in the BOQ with its quantities and cost. Each of those is a place where a number can be wrong, and a place where two numbers can disagree.

## Aspects of the problem

| Aspect | What happens in appraisal today | Why it matters |
|---|---|---|
| **Volume** | A DPR package runs to hundreds or thousands of pages across a dozen or more files. | No officer can read it all in the time allowed, so review is by sampling. |
| **Cross-document consistency** | A span, clearance or chainage must match across Schedule A, Schedule B, the GAD and the report. They are compared by eye, if at all. | A mismatch becomes a design change during construction, or a change-of-scope claim. |
| **Technical compliance** | Curve radii, superelevation, gradients, sight distance, clearances, widths and pavement layers must meet IRC and MoRTH limits that differ by terrain and road type. | A sub-standard curve or clearance is built, and is expensive or impossible to correct later. |
| **Quantities and costs** | Bill totals, abstracts and the cost in the report are carried by hand; items can repeat; units and rates can be wrong. | The estimate is inflated or understated, and the error propagates to the sanction. |
| **Drawings** | Hundreds of sheets; dimensions in title blocks and dimension chains; some sheets are scans. | The check that sampling skips most often, and where mismatches are most common. |
| **Changing codes** | New IRC editions and MoRTH circulars change limits. Past DPRs are not re-checked when they do. | Designs follow superseded clauses. |
| **Traceability** | Observations cite a clause from memory and a page loosely. | Consultants dispute comments; compliance takes extra rounds. |
| **Resubmissions** | When the consultant resubmits, which comments were fixed is checked by hand. | Each revision cycle costs weeks. |
| **Visibility** | Nobody can see what was not checked, or how many DPRs each office has waiting. | Risk and workload are invisible to management. |

## Root cause: the information is there, but nobody can join it up

The DPR already contains everything needed to find its own errors. The schedule says 20 m; the drawing says 18 m. The code requires 5.5 m; the schedule says 5.0 m. The bill totals one figure; its items add up to another. The difficulty is not missing information but scale and connection:

1. **Values are trapped in pages.** A number in a PDF table or a drawing title block cannot be compared with anything until someone reads it.
2. **Documents are reviewed one at a time.** The checks that matter most compare documents with each other, and those are the checks sampling skips.
3. **Rules live in people's heads.** Which clause applies, in which edition, for which terrain, depends on the reviewer.
4. **Nothing records what was not checked.** A review comment shows what was found, never what was not looked at.
5. **Each review starts from zero.** A resubmission, a new circular or a similar DPR from the same consultant does not reuse what the last review learned.

## How an error travels

::: {.flow}
<div><b>DPR</b>Drawing shows 1 × 18 m; Schedule B says 1 × 20 m</div>
<div><b>Appraisal</b>Drawing sheet not sampled; mismatch not seen</div>
<div><b>Bid</b>Contract carries both figures</div>
<div><b>Construction</b>Contractor builds to one; hydraulic design needs the other</div>
<div class="dark"><b>Cost</b>Change of scope, delay, claim, or a compromise for decades</div>
:::

## Who is affected

| Stakeholder | What they lose today |
|---|---|
| **Appraising officer (RO, PIU, HQ technical divisions)** | Time: long packages under deadline. Certainty: no way to show what was and was not checked. |
| **NHAI as owner** | Money and time: errors found during construction become change of scope, claims and delays. |
| **DPR consultant** | Rounds of comments that are hard to trace to a page; late discovery of their own errors. |
| **Contractor** | Ambiguous scope where documents disagree; redesign during construction. |
| **Road users** | A sub-standard curve, clearance or drainage design lasts for the life of the road. |

::: {.opener data-n="02" data-sub="Current approaches and the gaps they leave"}
# How it is handled today

Good expertise and good tools exist. None of them reads the whole package and checks it end to end, with evidence an officer can verify.
:::

## The appraisal workflow today

::: {.flow}
<div><b>Receive</b>Package arrives on a share, by eOffice or e-mail</div>
<div><b>Sample</b>Officer opens key chapters, schedules, some drawings</div>
<div><b>Spot-check</b>Totals in a few bills; a few curves and clearances</div>
<div><b>Comment</b>Observations written by hand, clause from memory</div>
<div class="dark"><b>Repeat</b>Resubmission checked by hand, comment by comment</div>
:::

## Existing approaches and their gaps

| Approach | What it does well | The gap that matters |
|---|---|---|
| **Manual appraisal by officers** | Engineering judgement, knowledge of the site and the project's history. | Sampling: no time to read every page or add every BOQ line again; results vary between reviewers. |
| **Consultant's own quality checks** | The consultant knows the design best. | The checker is the author; checks are not visible to NHAI. |
| **Independent proof consultants** | Deep checks of selected structures. | Expensive; applied to a few structures, not the whole package. |
| **Spreadsheet checks** | Fast arithmetic on one workbook. | Only what is typed in; no link to reports or drawings; no evidence trail. |
| **PDF search and reading tools** | Find a word or a number. | Do not understand schedules, drawings or codes; cannot compare documents. |
| **Generic cloud AI assistants** | Summarise and answer questions. | A confidential DPR must not be sent to a cloud service; free-text answers are not evidence and can invent clauses. |
| **Project monitoring systems (PMIS, dashboards)** | Track progress and spend after award. | Do not appraise the DPR itself. |

<div class="note">

**What the problem needs** is a tool that reads everything, checks across documents, cites the exact source of every value, uses only verified clauses, never decides on its own, never sends DPR content off the machine, and fits the systems NHAI already runs. PRAMAAN is designed around exactly those seven requirements.

</div>

::: {.opener data-n="03" data-sub="Five principles, the design choices behind them, and where the edge comes from"}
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

## Design choices, and why

| We chose | Over | Because |
|---|---|---|
| Deterministic rules for findings | A language model judging compliance | An appraisal must be repeatable and defensible; a model can be confidently wrong and cannot show why |
| Reading drawings as data | Treating drawings as pictures | Spans and clearances on drawings are where documents disagree most |
| A verified clause register | Clause numbers in free text | A wrong clause number destroys trust in a correct finding |
| Running on one office server | A cloud service | DPRs are confidential; NHAI's servers and NIC data centres exist today |
| Local models, optional | Cloud models | The review works without any model; wording help never leaves the machine |
| Open formats out | A new portal for everyone | Officers keep eOffice, Word, PMIS and Power BI |
| Measuring coverage | Claiming completeness | The officer can see exactly what was and was not checked |

## Where the edge comes from

- **It reads drawings as data.** Spans, clearances and chainages are read from GAD title blocks and dimension chains, and from scanned sheets by local OCR, then compared with Schedule B. This is the check sampling most often skips.
- **It joins the documents.** Schedule A is matched to Schedule B through the DPR's own chainage equation, so a structure is not reported missing just because existing and design chainages differ.
- **It proves coverage.** A map shows every page and sheet and what happened to it: a finding, checked by a rule, extracted, read only, or failed.
- **It handles the loop, not just the first review.** Resubmissions are compared with the previous version: what was fixed, what is still open, what changed but is still wrong, what is new.
- **It shows the design as a road.** Findings sit on a 3-D model of the corridor over real terrain, with bridge, safety and flood views.
- **It fits NHAI as it is.** It runs on one ordinary server, offline, and exchanges data through formats NHAI's systems already take.

::: {.opener data-n="04" data-sub="What the problem statement asks for, and where PRAMAAN meets it"}
# Problem statement mapping
:::

The problem statement names five areas of appraisal, four characteristics every observation must have, and the pain points of today's process. The table shows how each is met, where it is in the prototype, and what is still short. The prototype's own *Submission* page keeps this table current.

| Requirement | How PRAMAAN meets it | Where | Status |
|---|---|---|---|
| **i. Automated information extraction** | Reports, schedules, drawings, BOQs and cost estimates, each value with its source | Documents, Coverage | Met: scanned reports and drawings are read by local OCR; on scanned copies of three DPRs every report value matched the text-layer read |
| **ii. Technical validation** | Geometry, clearances, pavement and medians against IRC and contract limits | Technical | Met in part: two-, four- and six-lane limits verified from IRC:SP:84 and SP:87; expressway limits (IRC:SP:99-2013) not yet added |
| **iii. Technical schedule validation** | Schedules against reports, drawings and each other | Schedules | Met |
| **iv. Completeness and consistency** | Missing drawings, unmatched totals, figures that differ between documents | Completeness, Consistency | Met |
| **v. Review observations** | Deficiency, evidence, source, requirement and action | Observations | Met |
| Every observation linked to its evidence | Document, page, table or drawing, with the value marked | Evidence viewer | Met |
| Classified by severity | Critical, Major, Minor and Advisory; an officer can re-grade | Observations | Met |
| No unsupported assertions | Fixed rules raise findings; model wording is checked against them | Codes, writer, Sahayak | Met: every register value read from the code text (lane capacity IRC:64-1990, zone factors IS 1893 Table 2); chat answers checked and unsupported figures named |
| Assists, marked for officer review | Every finding is pending until an officer decides | Observations | Met |
| Review is sample-based | A map of what was read and checked on every page | Coverage | Met |
| Quality depends on the reviewer | The same DPR always gives the same findings | Accuracy | Met |
| Codes keep changing | Versioned clause register; circulars applied through rule packs with an impact report | Codes, Rule packs | Met |
| Quantities and costs are sampled | Every BOQ line checked; repeats found; main quantities worked out again | Cost | Met |

::: {.opener data-n="05" data-sub="The prototype, screen by screen, on a synthetic NH-16 DPR"}
# The solution

A walk through PRAMAAN on a synthetic DPR for NH-16 Chennai–Tada, generated from the real alignment with planted defects. It is not an NHAI document.
:::

## 1. A DPR goes in

The officer uploads the package, or the consultant's package lands in a shared folder that PRAMAAN watches. Each file is classified (report, schedule, BOQ, drawing, alignment) from its name and its content, read, and its values extracted with their source. The live review theatre shows each stage as it happens, so the officer sees what is being read and checked rather than waiting for a black box. A 95-page synthetic DPR takes about 11 seconds; a real 650-page package took 72 seconds on a laptop.

<figure class="wide"><img src="../img/readme/theatre.jpg"><figcaption><b>Figure</b>  The live review theatre: PRAMAAN sorts the package, reads every document and runs each family of checks while the officer watches.</figcaption></figure>

<figure><img src="../img/report/app/documents.jpg"><figcaption><b>Figure</b>  Documents and extraction: each file with its classified role, pages, the values taken from it and the time it took; key facts on the right link to their page.</figcaption></figure>

Every value on this screen is underlined: selecting it opens the page or cell it came from. In the synthetic NH-16 package, 12 documents were classified, 1,106 entities extracted and 1,288 checks run, in 4.4 seconds end to end on one CPU core.

The agentic view shows the same review as five agents: a planner that decides which checks apply from the documents present, one extractor per document, a checker that runs the rules, a critic that re-opens the evidence of every Critical and Major finding and confirms it at the source, and a writer that drafts the memo. Each is ordinary code, so a run can be repeated exactly; every step is timed and fingerprinted.

<figure><img src="../img/report/app/agents.jpg"><figcaption><b>Figure</b>  Agentic review: each agent's steps, time and fingerprint; Critical and Major findings confirmed from their source by the critic.</figcaption></figure>

## 2. Findings come out, with proof

The corridor overview gives the officer the whole DPR on one screen: findings at their real chainage along the road, counts by severity, and progress of the officer's review.

<figure class="wide"><img src="../img/readme/overview.jpg"><figcaption><b>Figure</b>  The corridor at a glance: findings at their real chainage, counts by severity, and the officer's progress.</figcaption></figure>

Each observation states the deficiency, the value found and the value required, the clause, and the action. The evidence opens on the source page with the value marked. The officer presses A to accept, R to reject, or re-grades the severity; the decision is recorded with the officer's name and time in the audit chain.

<figure class="wide"><img src="../img/readme/observations.jpg"><figcaption><b>Figure</b>  The observation register: a finding, its evidence page with the value marked, and the officer's decision controls.</figcaption></figure>

> **Major · DRG-01 · Spans of the VUP at 8+870 differ: drawing and Schedule B.** Drawing NH16/GAD/VUP-02 shows 1 × 18 m (total 18 m) for the vehicular underpass at 8+870. Schedule B lists 1 × 20 m (total 20 m), a difference of 2 m in total span. *Action:* confirm the arrangement from the hydraulic and structural design, then revise the drawing or Schedule B so both agree before bidding. *Evidence:* GAD Drawings p. 6; Schedule B p. 2. *Status:* pending officer review.

Every observation passes a seven-point evidence gate before it reaches the register: document, chapter, page, table or drawing, value read, clause, and action. One that misses any point is not dropped silently; it goes to a "needs evidence" queue the officer can see.

## 3. Proof that every page was read

The coverage map is PRAMAAN's answer to sampling. Each square is a page or sheet, coloured by what happened to it: an observation points at it, a rule checked a value on it, a value was extracted but not checked, the text was read only, it failed to read, or PRAMAAN has no reader for that kind of document. The officer sees the gaps instead of assuming there are none.

<figure class="wide"><img src="../img/readme/coverage.jpg"><figcaption><b>Figure</b>  The coverage map: one square per page or sheet, coloured by what happened to it. Gaps are shown, not hidden.</figcaption></figure>

## 4. Schedules, completeness and consistency

The schedule cross-check lays Schedule B's cross-sections, the stand-alone TCS schedule, service and slip roads, separators, underpasses and structures on one chainage axis, so a gap, an overlap or a mismatch is seen at once, with the row it came from.

<figure><img src="../img/report/app/schedules.jpg"><figcaption><b>Figure</b>  Schedule cross-check on one chainage axis, with the TCS and side-road tables below.</figcaption></figure>

Completeness puts the same quantity from several documents side by side: the structure inventory in the report against Schedule B's lists, the stated totals of Schedule A against its itemised rows, the project length in every document, and a checklist of the package against what a DPR must contain.

<figure><img src="../img/report/app/completeness.jpg"><figcaption><b>Figure</b>  Completeness and consistency: inventory against Schedule B, stated totals against itemised rows, project length across documents.</figcaption></figure>

The consistency matrix compares 19 project parameters across 8 documents. A blank cell means the document does not state the parameter; nothing is inferred to fill it. A conflict is raised only when two documents state different values beyond the parameter's tolerance.

<figure class="wide"><img src="../img/readme/consistency.jpg"><figcaption><b>Figure</b>  Nineteen parameters compared across eight documents; each cell links to its page.</figcaption></figure>

The chainage equation joins the two ways a DPR counts distance. Schedule A uses the existing road's kilometre stones; Schedule B and the drawings use design chainage. PRAMAAN builds the conversion from the DPR's own statements, so an existing bridge is found again in Schedule B instead of being reported missing.

<figure><img src="../img/report/app/chainage.jpg"><figcaption><b>Figure</b>  The chainage equation: all 15 Schedule A structures found in Schedule B through it (synthetic NH-16).</figcaption></figure>

## 5. Technical validation

Technical validation checks the design against the code limits for its terrain and design speed: horizontal curve radii against IRC:SP:84 Table 2.6, gradients against Table 2.8, vertical curve K-values against IRC:SP:23, underpass clearances against Clause 2.10.2, pavement crust against Schedule B, structure classification against IRC:5 and seismic zones against IS 1893.

<figure><img src="../img/report/app/technical.jpg"><figcaption><b>Figure</b>  Horizontal curves against the desirable and absolute minimum radius, and the vertical profile against the ruling and limiting gradient.</figcaption></figure>

The straight-line diagram draws the whole corridor on one chainage axis, the way highway engineers read a road: cross-sections, service roads, bridges, underpasses and culverts, the design profile over existing ground, and the findings beneath. It also lists the structures that fall in scope for independent proof-checking (any span of 40 m or more).

<figure><img src="../img/report/app/sld.jpg"><figcaption><b>Figure</b>  The straight-line diagram of NH-16: 49.82 km, 51 structures, 8 cross-sections, 19 findings on the strip.</figcaption></figure>

## 6. Drawings and structures

Drawings are read as data: drawing number, structure, chainage, span arrangement, clearances and widths from title blocks and dimension chains, and from scanned sheets by local OCR. Each is compared with Schedule B. The structure card then puts one structure side by side as every document describes it.

<div class="twocol">
<figure><img src="../img/readme/drawings.jpg"><figcaption><b>Figure</b>  Drawings read as data and compared with Schedule B.</figcaption></figure>
<figure><img src="../img/readme/structures.jpg"><figcaption><b>Figure</b>  One card per structure: schedule, drawing and report side by side.</figcaption></figure>
</div>

## 7. Quantities and costs

The cost ledger adds every BOQ line again: quantity times rate for every item, the items against every bill total, bill totals against the abstract, the abstract's build-up against its grand total, and that total against the cost stated in the main report. Items counted twice, units that do not fit the item, an item priced differently in different bills, and quantities that can be worked out again from Schedule B are each checked.

<div class="twocol">
<figure><img src="../img/readme/cost.jpg"><figcaption><b>Figure</b>  The cost ledger: every BOQ line added again at every level.</figcaption></figure>
<figure><img src="../img/readme/codes.jpg"><figcaption><b>Figure</b>  The clause library: each clause with where it was verified.</figcaption></figure>
</div>

PRAMAAN also estimates the embodied carbon of the main materials in the BOQ, using the UK Government's 2026 conversion factors (Open Government Licence), and what recycled aggregate and reclaimed asphalt could save. The page says which BOQ items are not counted, and that Indian factors would likely be higher.

<figure><img src="../img/report/app/carbon.jpg"><figcaption><b>Figure</b>  Embodied carbon of the main materials in the BOQ, by item, with what recycling could save.</figcaption></figure>

## 8. Package completeness and clearances

The package is checked against the deliverables NHAI's DPR consultancy terms of reference ask for. Each item is found as its own document, as a chapter of the main report, or reported missing, so the officer can return an incomplete package before spending time on it.

<figure><img src="../img/report/app/tor.jpg"><figcaption><b>Figure</b>  Terms-of-reference completeness: 12 of 26 deliverables found in the synthetic package, with what to ask the consultant for.</figcaption></figure>

The clearance register lists the stretches that need another authority's consent before work starts (forest land, sanctuaries, railway crossings, canals), from the DPR's own schedules, and checks whether the DPR provides for each in its cost and its report.

<figure><img src="../img/report/app/clearances.jpg"><figcaption><b>Figure</b>  Clearance register: each trigger from the schedules, with the cost provision and report chapter found for it.</figcaption></figure>

## 9. The design as a road

The digital twin builds the corridor from the DPR and lays it on real terrain and satellite imagery. Four views make design problems visible: a bridge built from its drawing and checked against the schedule; curves needing more grip than the limit at a chosen speed; low points of the road where water will gather; and the design over imagery, which shows waterway crossings with no structure in Schedule B.

<div class="twocol">
<figure><img src="../img/readme/twin-bridge.jpg"><figcaption><b>Figure</b>  Bridge twin: a structure built from its drawing, against the schedule.</figcaption></figure>
<figure><img src="../img/readme/twin-safety.jpg"><figcaption><b>Figure</b>  Safety twin: curves needing more grip than the limit at a chosen speed.</figcaption></figure>
</div>

<div class="twocol">
<figure><img src="../img/readme/twin-flood.jpg"><figcaption><b>Figure</b>  Flood twin: low points along the road over real terrain.</figcaption></figure>
<figure><img src="../img/readme/overlay.jpg"><figcaption><b>Figure</b>  Design on satellite imagery: waterway crossings with no structure in Schedule B.</figcaption></figure>
</div>

The safety screen scores each kilometre from what the DPR states and lists the places a road safety auditor should look at first, with the kind of crash each could cause. The land screen works out the width the road needs every 100 m against the right of way Schedule A says exists, and the area to acquire by kind of land.

<div class="twocol">
<figure><img src="../img/report/app/safety.jpg"><figcaption><b>Figure</b>  Safety screen: 3 of 50 km need work for safety; 12 issues for the auditor.</figcaption></figure>
<figure><img src="../img/report/app/land.jpg"><figcaption><b>Figure</b>  Land: 20.9 ha to acquire beyond the right of way, stretch by stretch.</figcaption></figure>
</div>

## 10. Ask the DPR, and the advisor

The officer can ask the DPR a question in plain words, typed or spoken in Hindi or English. Every answer is a line of the DPR itself, shown on its page, so it cannot say anything the DPR does not; a question the DPR cannot answer gets no answer, and the reply says which words were missing. On 72 test questions, the right line came first every time.

<figure><img src="../img/report/app/ask.jpg"><figcaption><b>Figure</b>  Ask the DPR: suggested questions, the named things in the DPR, and the codes and clauses it cites.</figcaption></figure>

The engineering advisor helps an officer judge a fix: for a pavement, it works out the layer composition from IRC:37-2018 relations with fatigue and rutting margins and gives the reason for each material choice. It is a screening tool; final designs are verified in IITPAVE.

<figure><img src="../img/report/app/advisor.jpg"><figcaption><b>Figure</b>  The advisor: pavement composition, design traffic, life margins and the reasons behind each layer.</figcaption></figure>

## 11. The loop: memo, compliance, resubmission

Accepted findings become an observation memo in English and Hindi, as a Word file for eOffice. The compliance loop then tracks each point: raised, sent to the consultant, reply received, verified, closed. A reply that does not satisfy the officer re-opens the point; every move is written to the audit chain.

<figure><img src="../img/report/app/compliance.jpg"><figcaption><b>Figure</b>  The compliance loop: each point from raised to closed, and the Critical and Major findings still waiting for a decision.</figcaption></figure>

When the consultant resubmits, PRAMAAN compares the new version with the last. A finding counts as fixed only when its entry is found again in the new version, read and passing, because a finding that simply disappears may mean the page was dropped. The result is a compliance sheet for the consultant.

<div class="twocol">
<figure><img src="../img/readme/intake.jpg"><figcaption><b>Figure</b>  Intake: packages from the shared folder, each resubmission compared with the last.</figcaption></figure>
<figure><img src="../img/readme/revisions.jpg"><figcaption><b>Figure</b>  Revisions: fixed, still open, changed and new, with a compliance sheet.</figcaption></figure>
</div>

## 12. Across all DPRs: workload, warehouse and briefs

The workload board shows every DPR an office holds: findings waiting for a decision, open Critical findings, the deadline and the pace needed to meet it, filtered by regional office and PIU. The warehouse lets an analyst ask questions across every review in SQL, and feeds Power BI and PostgreSQL. The executive brief puts one appraisal on one page for a senior officer.

<div class="twocol">
<figure><img src="../img/report/app/workload.jpg"><figcaption><b>Figure</b>  Workload: findings waiting for a decision across DPRs, by office, with the pace needed (synthetic DPRs).</figcaption></figure>
<figure><img src="../img/report/app/warehouse.jpg"><figcaption><b>Figure</b>  The warehouse: saved questions and a read-only SQL console across every review.</figcaption></figure>
</div>

<div class="twocol">
<figure><img src="../img/report/app/brief.jpg"><figcaption><b>Figure</b>  The executive brief: the recommendation, counts by severity, where the findings are on the road, and what to settle first.</figcaption></figure>
<figure><img src="../img/report/app/exchange.jpg"><figcaption><b>Figure</b>  Files for NHAI's own systems: PMIS, eOffice, PM Gati Shakti and Bhoomi Rashi.</figcaption></figure>
</div>

## 13. Beyond the brief

Two further tools use public data only. The overrun forecast, trained on MoSPI's monthly reports on central-sector projects, estimates the likely delay and cost risk of a project as its DPR describes it, and shows what drives the estimate. The live-site twin shows how construction progress would be watched once the contractor's AI-MC feed is connected; until then its progress is simulated and labelled so.

<div class="twocol">
<figure><img src="../img/report/app/forecast.jpg"><figcaption><b>Figure</b>  Overrun forecast from public MoSPI data: likely delay and what moves it.</figcaption></figure>
<figure><img src="../img/report/app/progress.jpg"><figcaption><b>Figure</b>  Live-site twin with a simulated AI-MC feed, labelled as simulated.</figcaption></figure>
</div>

::: {.opener data-n="06" data-sub="Stack, architecture, workflow and data protection"}
# Technology

One server, one container, open-source parts. The technical report gives the full design; this section is the overview.
:::

## Technology stack

| Layer | Used in the prototype | Why |
|---|---|---|
| **Backend** | Python 3.12, FastAPI, PyMuPDF, openpyxl, SQLite | Mature, open-source, runs on any NIC server; PyMuPDF keeps each word's position on the page. |
| **Reading drawings and scans** | Own drawing parser; Tesseract 5 OCR; a small layout model (scikit-learn) | All local; no GPU needed. |
| **Rules** | 55 deterministic rules in Python; YAML rule packs; versioned clause register | Same input, same output; engineers can adjust checks without programming. |
| **Language AI (optional)** | Ollama on localhost with Qwen 2.5; Whisper for voice | DPR text goes only to a model on the same machine; the review works without it. |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS | Fast, accessible (Lighthouse accessibility 100), English and Hindi. |
| **3-D twin** | three.js with React Three Fiber; AWS Terrain Tiles; Esri imagery | Real terrain and imagery; tiles carry only map coordinates. |
| **Data out** | OData v4, PostgreSQL script, Word, JSON schema, CSV | The formats NHAI's systems already read. |
| **Operations** | Docker Compose; nightly verified backups; Prometheus metrics; OpenID Connect | One command to install; works without internet. |

## System architecture

::: {.layers}
<div class="layer"><div>Officer</div><div><span class="chip g">Browser</span><span class="chip">Review pages</span><span class="chip">Observation register</span><span class="chip">Coverage</span><span class="chip">3-D twins</span><span class="chip">Pitch &amp; tour</span><span class="chip">English / हिन्दी</span></div></div>
<div class="layer"><div>Intake</div><div><span class="chip g">Upload</span><span class="chip g">Watched inbox folder</span><span class="chip">Revision compare</span><span class="chip">Project metadata</span></div></div>
<div class="layer"><div>Pipeline</div><div><span class="chip">Classify</span><span class="chip">Extract text, tables, cells</span><span class="chip">Drawings + OCR</span><span class="chip g">Evidence graph</span><span class="chip g">55 rules</span><span class="chip">Critic</span><span class="chip">Evidence gate</span><span class="chip">Writer + figure check</span></div></div>
<div class="layer"><div>Store</div><div><span class="chip">Decisions</span><span class="chip g">Hash-chained audit</span><span class="chip">Users &amp; roles</span><span class="chip">Rule packs</span><span class="chip">Warehouse (star schema)</span><span class="chip">Backups</span></div></div>
<div class="layer"><div>Out</div><div><span class="chip">Word memo (eOffice)</span><span class="chip">PostgreSQL</span><span class="chip">OData (Power BI)</span><span class="chip">PMIS / Gati Shakti / Bhoomi Rashi files</span><span class="chip">Webhooks</span><span class="chip">Metrics</span></div></div>
<div class="layer"><div>Local AI</div><div><span class="chip">Ollama on localhost only</span><span class="chip">Whisper (voice)</span><span class="chip">Tesseract (OCR)</span><span class="chip">scikit-learn models</span></div></div>
:::

<p style="font-size:9.5pt;color:#57514a"><b style="color:#0b6b3a">Figure</b>  System layers. Everything runs on one server; only map tiles are fetched from outside, carrying map coordinates and no DPR content.</p>

## Review workflow

::: {.flow}
<div><b>1 · Intake</b>Upload or shared folder; files classified</div>
<div><b>2 · Extract</b>Text, tables, cells, drawings, OCR; each value with its source</div>
<div><b>3 · Check</b>55 rules against codes and other documents</div>
<div><b>4 · Criticise</b>Each Critical and Major finding re-checked at its source</div>
<div><b>5 · Write</b>Observation in the rule's words; figures verified</div>
<div class="dark"><b>6 · Decide</b>Officer accepts, rejects or re-grades; audit</div>
:::

## How DPR data is protected

::: {.flow}
<div><b>Never committed</b>Sample DPRs, uploads, inbox and backups are outside version control</div>
<div><b>One model gateway</b>Only a model on this machine can be called</div>
<div><b>Socket lock</b>Offline mode refuses every outside address</div>
<div><b>Real badge</b>"Data never leaves this machine" reads the lock itself</div>
<div class="dark"><b>Audit</b>Every decision hash-chained; backups verified</div>
:::

::: {.opener data-n="07" data-sub="How the main checks decide, with worked examples"}
# Features and logic

What each family of checks looks at, what it compares, and what it reports.
:::

| Family | What is checked | Kind of finding it raises (illustrative) |
|---|---|---|
| **Technical (TEC, TRF)** | Curve radius by terrain (IRC:SP:84 Table 2.6), superelevation, radius for design speed, transitions, gradients (Table 2.8), vertical curve K-values (IRC:SP:23), underpass clearances (Cl. 2.10.2), median width, pavement design inputs, crust against Schedule B, structure classification (IRC:5), lane widths, lanes for design traffic, seismic zone | A horizontal curve below the absolute minimum radius for plain terrain |
| **Schedules (SCH)** | TCS segment arithmetic and continuity; Schedule B TCS against the stand-alone TCS schedule; service and slip roads; side roads; separators; rigid pavement; reconstruction scope | A gap in the TCS schedule between two consecutive rows |
| **Completeness and consistency (CON)** | Structure inventory, DPR against Schedule B; Schedule A totals; project length across documents; chainage tables; junctions; existing structures through the chainage equation; reduced design speed; the 19-parameter matrix | Design speed 100 km/h in the report, 80 km/h in Schedule B |
| **Drawings (DRG)** | GAD spans and chainages against Schedule B; a drawing for every structure and a structure for every drawing; drawing list against title blocks; dimension chains; cross-sections; underpass clearance on the drawing; unreadable sheets | VUP at 8+870: 1 × 18 m on the drawing, 1 × 20 m in Schedule B |
| **Cost (CST)** | Cost abstract arithmetic; abstract against the workbook; workbook integrity; BOQ item arithmetic; totals at every level; items counted twice; quantities worked out again; rates, units, one rate per item; cost per km; unpriced items; earthwork sheets; rates against the schedule of rates | A bill total that differs from the sum of its items |

## Severity, and why it is graded that way

| Severity | Meaning | Example |
|---|---|---|
| **Critical** | Safety, or the legal validity of the contract | Underpass clearance below the code minimum |
| **Major** | Would cause redesign or change of scope | Schedule and drawing disagree on a span |
| **Minor** | Clerical or presentational | A drawing list entry that does not match its title block |
| **Advisory** | A risk worth noting, not a breach | A rate far from what other DPRs pay |

Every severity comes with a one-line reason computed from the rule's own figures, and the officer can re-grade it. Officers' decisions are counted per rule; when the evidence is strong (a 90% Wilson interval, never two or three decisions), PRAMAAN suggests a change of severity as a rule pack for an officer to approve.

## Worked example: a structure that is not missing

*An illustration of how the check works.* Schedule A lists an existing minor bridge at existing chainage 14+200; Schedule B lists the same bridge at design chainage 16+050 because the alignment was shortened by a bypass upstream. A naive check reports the bridge missing from Schedule B. PRAMAAN builds the DPR's own chainage equation from the anchor points the schedules state (project ends, realignment and bypass from/to pairs), converts 14+200 to design chainage, finds the bridge within 150 m, and compares only its span. If the spans differ, the finding says the match was made "by the DPR's chainage equation", so the officer can see why.

## Worked example: costs added again

For every bill, PRAMAAN multiplies quantity by rate for each item, adds the items, compares the sum with the bill total, carries the bill totals to the abstract, applies the build-up the abstract states (labour cess, GST, contingencies, supervision, escalation), and compares the result with the cost in the main report. A difference at any level becomes a finding that names the sheet and cell at both ends.

## Worked example: a clearance below the code

The safety twin and rule TEC-07 both read the vertical clearance of each underpass from Schedule B and the drawing. The register holds the limit with its clause and verification record (for a VUP, 5.5 m vertical and 20.0 m horizontal under IRC:SP:84 Cl. 2.10.2). A VUP at 5.0 m is reported with the value found, the value required, the clause and both pages.

## Worked example: a drawing that disagrees

A GAD's title block reads the structure and chainage; its elevation's dimension chain gives the spans. PRAMAAN matches the drawing to the Schedule B structure at the same chainage (within a tolerance the rule pack sets), compares span arrangement and total span, and raises DRG-01 if they differ, citing the drawing number and page and the Schedule B page. If the sheet is a scan, it is read by local OCR first; if it cannot be read at all, DRG-09 says so rather than passing it silently.

## Around the review

- **Bilingual memo.** Accepted findings become an observation memo in English and Hindi, as a Word file for eOffice. Each finding's own text and values stay exactly as the rule wrote them.
- **Rule packs and circulars.** An office can switch rules off, change severities and set its own tolerances in a YAML pack, but no pack can change a limit taken from IRC or MoRTH. A circular is recorded and applied through a pack, with an impact report of which findings appear and which go away.
- **Workload board.** Every DPR's deadline, pace and open Critical findings, by regional office and PIU.
- **Site screens.** Forests, wetlands, waterway and railway crossings, heritage sites and flood-prone low points, from open data, labelled as screens rather than findings.
- **The pitch.** A narrated, chapter-by-chapter tour that drives the live app, for briefings and demonstrations.

<figure><img src="../img/report/app/rulepacks.jpg"><figcaption><b>Figure</b>  Rule packs: what a pack may change, and the schedule of rates an office can load.</figcaption></figure>

::: {.opener data-n="08" data-sub="How easily PRAMAAN plugs into what NHAI already runs"}
# Integration with NHAI's systems

No new cloud account, licence or vendor. Each integration is built, tested, and switched on with a setting or a command.
:::

PRAMAAN is built to sit beside NHAI's existing process, not to replace it. DPRs keep arriving the way they arrive today; officers keep writing to consultants through eOffice; management keeps reading PMIS and Power BI. PRAMAAN connects at each of those points through a file, a folder or an open format, so no other system has to change.

| NHAI today | How PRAMAAN connects | What it takes to switch on |
|---|---|---|
| **DPR receipt** (share, eOffice, e-mail) | A watched inbox folder; one folder per project, one per submission. Each package is reviewed on arrival and compared with the previous one. Nothing in the inbox is moved or deleted. | Mount the share and set `PRAMAAN_INBOX` |
| **eOffice** | Bilingual observation memo as Word, and an export in an eOffice-ready shape | A button |
| **NHAI Datalake / PMIS** | A PostgreSQL script of the whole warehouse, re-loadable every night; JSON in the published `pramaan.observation.v1` schema | One `psql -f` in a nightly job |
| **Power BI** | A live OData v4 feed, or CSVs with a Power Query script | Paste the feed address into Power BI |
| **PM Gati Shakti, Bhoomi Rashi** | File exports of the alignment, structures and land estimate | A download |
| **Office sign-in** | OpenID Connect single sign-on with any OIDC server the office runs (for example Parichay), or local users with three roles | Five settings |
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

## A day with PRAMAAN in a regional office

1. **Morning.** A consultant's revised DPR for a four-laning project lands in the office's DPR share, as it does today. PRAMAAN notices the new folder, waits a minute for the copy to finish, reviews it, and compares it with the previous submission.
2. **Officer's first look.** The workload board shows the project with 3 points fixed, 12 still open and 3 new. The officer opens the new findings first; each opens on the page with the value marked.
3. **Decisions.** The officer accepts most, re-grades one, and rejects one with a note. Each decision is in the audit chain.
4. **Memo.** The memo is downloaded as Word in Hindi and English and attached to the eOffice file. The compliance sheet goes to the consultant.
5. **Evening.** The nightly job loads the warehouse into PMIS; the Power BI dashboard at HQ shows open Critical findings by office. The nightly backup is verified.

None of these steps needs a new account, a new portal or an internet connection.

::: {.opener data-n="09" data-sub="Technical, operational and economic feasibility; scalability; sustainability; risks"}
# Feasibility and sustainability

It works today, on hardware NHAI already has, with no running cost beyond the server.
:::

## Feasibility

| Dimension | Evidence |
|---|---|
| **Technical** | Working prototype; 375 automated backend tests passing; same findings on every re-run; documented API (OpenAPI, 126 paths) with a typed client. |
| **Operational** | One container; one command; offline; nightly backups with verified restore; Prometheus metrics; role-based access and single sign-on; tamper-evident audit. |
| **Data and confidentiality** | DPR content never leaves the machine. AI runs locally. Sample DPRs and received packages are never committed or uploaded. |
| **Economic** | Free and open-source software throughout; no per-user licence, no cloud subscription, no GPU. Every library, model and dataset is listed with its licence. |
| **Organisational** | Assists, never decides: no change to who approves a DPR; outputs in the formats officers already use; Hindi and English. |
| **Skills** | Officers use a browser; administrators need Docker and a mounted folder; engineers adjust rules in YAML. |

## What it costs to run

| Item | Cost |
|---|---|
| Software licences | None: open source throughout |
| Cloud services | None: runs on NHAI or NIC servers |
| Hardware for one regional office | One virtual machine, 4 vCPU, 8 GB RAM, 100 GB disk (estimate) |
| GPU | Not needed |
| Internet | Not needed (map tiles optional) |
| Upkeep | Rule packs and clause register maintained by engineers; backups automatic |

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
<p style="font-size:9.5pt;color:#57514a"><b style="color:#0b6b3a">Figure</b>  DPRs reviewed a minute by number of worker processes (synthetic DPRs of about 100 pages, 8-core laptop).</p>

From one office to all of NHAI, the path is one server per regional office or per zone, each with its own inbox and backups, all loading the same warehouse schema into the NHAI data lake. Offices can share rule packs, so a circular applied at HQ reaches every office the same way.

## Sustainability

- **Rules are data.** Limits and clauses live in the clause register and YAML rule packs. A new IRC edition or circular is a register update, not a code change, and PRAMAAN shows which past findings it changes.
- **It learns from officers, not from the internet.** Accept, reject and re-grade decisions measure precision per rule and suggest severity changes, which an officer approves.
- **No lock-in, easy to maintain.** Data leaves in open formats (PostgreSQL, CSV, JSON with schema, OData, Word); the code is plain Python and TypeScript, covered by 375 tests.
- **Environmental.** Embodied-carbon estimates of each DPR's main materials, and what recycling could save, are part of the review.

## Risks and how they are handled

| Risk | Mitigation |
|---|---|
| Real consultants' layouts read worse than synthetic ones | Coverage map shows what was not read; shadow pilot measures precision before any reliance |
| A rule is wrong or too strict | Officer rejects; per-rule precision tracked; rule pack switches it off or re-grades it, with an audit entry |
| A clause changes | Versioned clause register; circulars applied through packs with an impact report |
| Over-reliance on the tool | Every finding pending until an officer decides; coverage shows gaps; memo signed by the officer |
| Data leak | Offline socket lock; local models only; webhooks to private addresses only; no DPR text in notices |
| Tampering with decisions | Hash-chained audit; verification on health, metrics, backup and restore |
| Server failure | Nightly verified backups; restore keeps what it replaces |

::: {.opener data-n="10" data-sub="What was measured, how, and what it does not show"}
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
<div class="bar"><span>Table cells read</span><div class="t"><i style="width:100%"></i></div><span class="v">100%</span></div>
<div class="bar"><span>OCR numbers, degraded scans</span><div class="t"><i class="y" style="width:83.5%"></i></div><span class="v">83.5%</span></div>
<div class="bar"><span>Layout model, unseen layout</span><div class="t"><i class="r" style="width:67%"></i></div><span class="v">67%</span></div>

<figure><img src="../img/report/app/submission.jpg"><figcaption><b>Figure</b>  The Submission page: the deliverables, the requirements met in full and in part, and the measured figures behind them.</figcaption></figure>

The mutation test is the main measure. The generator takes a clean synthetic DPR and changes one value at a time (a span, a clearance, a bill total, a chainage, a design speed), records exactly what it changed, and asks whether any finding fires and whether it points at the changed place. Each of the 6.9% not caught is listed with the reason, mostly a value no rule reads yet or a change within a rule's tolerance, so each miss is a candidate for a new rule rather than a hidden failure.

<div class="limit">

**What these figures do not show.** How PRAMAAN does on real DPRs from other consultants, with layouts it has not seen. The pilot (Section 13) exists to measure that, from officers' own accept and reject decisions, which the app already tracks per rule.

</div>

::: {.opener data-n="11" data-sub="What changes, and for whom"}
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
| **Environment** | Material choices not compared | Embodied carbon and recycling savings in every review |

## What the pilot will measure

| Measure | How it is measured in the app |
|---|---|
| Precision of findings | Share accepted by officers, per rule and severity |
| Recall against officers | Critical issues found by officers that PRAMAAN missed, recorded in the pilot log |
| Review time per DPR | Workload board: time from receipt to last decision, before and with PRAMAAN |
| Revision rounds | Compliance loop: rounds until every point is closed |
| Coverage | Share of each package used by at least one check |

<div class="note">

We do not claim a time saving or a cost saving in rupees: neither has been measured on NHAI's real process. Phase 1 of the rollout measures review time per DPR before and after, on the workload board.

</div>

::: {.opener data-n="12" data-sub="How PRAMAAN compares with the alternatives"}
# Why PRAMAAN
:::

| Capability | Manual review | Spreadsheets | Cloud AI assistant | **PRAMAAN** |
|---|---|---|---|---|
| Reads every page | No (sampling) | No | Partly | **Yes, with a coverage map** |
| Compares documents with each other | By eye | No | Unreliably | **Yes: 19 parameters, structures, chainage** |
| Reads drawings as data | By eye | No | No | **Yes, including scans by local OCR** |
| Cites page, cell or drawing for every value | Loosely | No | Sometimes | **Always** |
| Clauses verified, never invented | Depends | No | No | **Yes: verified register** |
| Same result every time | No | Yes | No | **Yes** |
| DPR stays on NHAI's server | Yes | Yes | **No** | **Yes, offline** |
| Tracks resubmissions | By hand | No | No | **Yes: fixed, open, new** |
| Feeds PMIS, Power BI, eOffice | No | Partly | No | **Yes** |
| Officer decides; audit trail | Yes; no trail | No | No | **Yes; hash-chained** |

::: {.opener data-n="13" data-sub="A measured rollout, and what we build next"}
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

| Priority | Work | Why |
|---|---|---|
| 1 | Shadow pilot in one regional office | Measure real precision and review time |
| 2 | DXF drawings, plan-and-profile sheets and scanned schedule tables | More of the package read as data |
| 3 | Limits for six-lane roads and expressways | More of NHAI's pipeline covered |
| 4 | Consultant self-check before submission | Errors fixed before they reach NHAI |
| 5 | Hydraulic checks; soil screen where licensed data allows | Drainage and foundations |
| 6 | PostgreSQL as the primary store | Many offices writing to one server |

## Honest limits

<div class="limit">

- Accuracy is measured on synthetic DPRs and planted errors; precision on real DPRs is still to be measured in the pilot.
- The layout model falls to 67% on an unseen drawing layout; OCR is weak on poor scans; scanned schedule tables read less well than scanned report text (54% of table values against 100% of report values).
- Expressway limits (IRC:SP:99-2013) are not added yet; IRC:64-1990 gives no design service volume above four lanes, so a six-lane road's capacity needs its own study. Drainage is a crossing screen, not a hydraulic check.
- Construction progress in the twin is simulated and labelled.

</div>

::: {.opener data-n="14" data-sub="Who built it, and where to find it"}
# Team and links

Made by Team Outliers for NHAI Hackathon 8.0.
:::

[[TEAM]]

| Resource | Where |
|---|---|
| Source code | github.com/Rishit1105/NHAI |
| Run it | `docker compose up` · http://127.0.0.1:8080 |
| Technical report | docs/PRAMAAN_Technical_Report.pdf |
| Adoption plan | docs/07_Adoption_Plan.md |
| Accuracy assessment | docs/03_Accuracy_Assessment.md |

## Glossary

| Term | Meaning |
|---|---|
| **DPR** | Detailed Project Report: the consultant's design, quantities and cost for a highway project |
| **Schedules A–D** | Contract schedules: site as it exists (A), development to be done (B), project facilities (C), specifications and standards (D) |
| **TCS** | Typical cross-section: the road's layout across its width, applied by chainage |
| **GAD** | General Arrangement Drawing of a structure |
| **VUP, LVUP, PUP** | Vehicular, light vehicular and pedestrian underpasses |
| **BOQ** | Bill of Quantities: every item with quantity, rate and amount |
| **Chainage** | Distance along the road, written km+metre (for example 116+670) |
| **msa** | Million standard axles: the design traffic for pavement |
| **RO, PIU** | Regional Office; Project Implementation Unit |
| **Coverage map** | PRAMAAN's record of what happened to every page and sheet |

## Sources and credits

- IRC and MoRTH publications cited by clause from PRAMAAN's verified register (IRC:SP:84-2019, IRC:SP:23, IRC:73, IRC:5-2015, IRC:37-2018, IS 1893 and others). PRAMAAN cites clauses; it does not reproduce the standards.
- Map data © OpenStreetMap contributors (ODbL); elevation from AWS Terrain Tiles; imagery © Esri World Imagery and its data providers.
- Embodied-carbon factors: UK Government GHG Conversion Factors 2026 (Open Government Licence v3.0). Overrun model: MoSPI IPMD Flash Reports (public).
- Software and models are listed with their licences in THIRD_PARTY_LICENSES.md and docs/DATA_SOURCES.md.
- The NHAI sample DPR provided for the hackathon is not included in, or published with, this project.
