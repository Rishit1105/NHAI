# Product

<!-- impeccable:product-schema 1 -->

> Inferred from the user's written brief and the NHAI Hackathon 8.0 problem statement; no interview round was run in this session (the session was instructed to proceed without further questions). Items marked *(inferred)* should be confirmed.

## Platform

web

## Stack

delegated: Vite + React + TypeScript frontend, FastAPI (Python) backend, React Three Fiber for the 3-D twin, `motion` for animation, React Bits components where they fit. The user named impeccable, React Bits and motion.dev as tools to use.

## Users

- **NHAI reviewing officers / Principal & Domain Experts at the PIU, RO and HQ** who appraise Detailed Project Reports (DPRs) for highway projects before PATSC/appraisal committee. They work at a desk on a large monitor, cross-referencing hundreds of pages of schedules, reports, drawings and cost workbooks. Their job: find every deficiency, cite the clause, and record a decision.
- **Project monitoring staff** *(inferred)* watching execution progress of sanctioned corridors (the digital twin's live progress layer).
- **Hackathon jury** evaluating Innovation, Feasibility, Scalability and Presentation.

## Product Purpose

PRAMAAN ("proof") reads a DPR package (Schedules A–D, TCS, main report, pavement and traffic reports, cost workbook, curve reports, alignment KMZ), extracts every entity with its page and bounding box, validates it against IRC / MoRTH / Schedule B requirements and across documents, and produces structured, evidence-linked observations (document, page, table, extracted value, code clause, suggested action) classed Critical / Major / Minor / Advisory. Officers accept, modify or reject each one; every decision is audited. A 3-D digital twin of the corridor, built from the DPR's own alignment, profile and schedules, pins observations to chainages and shows (simulated) construction progress across ten real highway corridors.

Success: an officer can go from "145 machine findings" to a verified, clause-cited observation register in hours rather than weeks, and every finding can be traced back to the exact cell or line that produced it.

## Positioning

Every observation is traceable to a highlighted region of a real page or a workbook cell. No unsupported assertion is ever displayed. The twin is not a generic 3-D model: it is generated from the DPR's own design alignment, vertical profile and typical-cross-section schedule.

## Operating Context

- Source material: the NH-753B (Sagbara–Dediapada–Netrang, Gujarat) sample DPR supplied for the hackathon (509 pages, 13 documents). It is confidential: it must not be published or sent to external services.
- Codes: IRC:SP:84 / SP:87 Section 2 tables, IRC:5, IRC:SP:23, IRC:37, IRC:73, MoRTH circulars, Schedule B of the concession agreement.
- Officers assist; they are not replaced. Every machine finding is marked "pending review".

## Capabilities and Constraints

- Requirement areas, each with a dedicated feature: (i) information extraction, (ii) technical validation against IRC/MoRTH, (iii) technical schedule validation, (iv) completeness and consistency, (v) structured observations with evidence. The product also covers cost/BOQ arithmetic.
- Accuracy is measured by mutation testing (recall) plus officer accept/reject decisions (precision).
- Construction progress on the twin is **simulated** (modelled on AI-MC daily data feeds). Layouts for the nine non-NH-753B corridors are **parametric** on real OSM/OSRM geometry. Both must be labelled as such in the UI.
- Terrain comes from AWS Terrarium elevation tiles; imagery comes from Esri World Imagery, proxied and cached by the backend.

## Brand Commitments

- Name: PRAMAAN.
- The user pinned a **light** theme ("colour should be on the lighter side and not dark") and a **neat and clean** UI.

## Evidence on Hand

- Real extracted figures and observations from the NH-753B sample (backend cache).
- Real corridor geometry for 10 highways.
- No customer testimonials, deployments or adoption claims exist; none may be invented.

## Product Principles

1. Evidence before assertion: every number on screen can open its source.
2. The officer decides: machine output is a draft, clearly marked.
3. Chainage is the common language: documents, findings and the twin all meet on the chainage axis.
4. Honest labelling: simulated and parametric data are always declared.

## Accessibility & Inclusion

*(inferred)* WCAG 2.1 AA contrast; keyboard operable review workflow.
