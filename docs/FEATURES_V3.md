# PRAMAAN v3: fifty features

Written 10 Dec 2026 after the research in `06_Research_NHAI_Needs.md`. Each feature serves a clause of the problem statement (PS i–v) or another part of NHAI's work, and says who gains. Status is kept honest: **Built** means working in the app with tests; **Next** means in the current batch; **Planned** means not started.

## A. The appraisal core (deliverable 2 and the expected characteristics)

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 1 | Consistency matrix: one parameter, every document, every value opens its source | PS iii, iv | Reviewing officer | Built |
| 2 | Chapter and section on every piece of evidence | Expected: "document, chapter, page" | Officer, committee | Built |
| 3 | Evidence gate: a finding enters the register only with source, chapter, page, table, found value, requirement and action; the rest go to a Needs-evidence queue | Expected: no unsupported assertions | Officer | Built |
| 4 | Root-cause grouping: one defect repeated at many chainages becomes one issue with its instances; decide the whole group at once | PS v; officer workload | Officer | Built |
| 5 | Explain this severity: the threshold, the margin and why it is Critical, Major, Minor or Advisory | Expected: severity classes | Officer, committee | Built |
| 6 | Compliance loop: raised, sent to consultant, reply, verified, closed or re-opened | Expected: assist, officer decides | PIU, consultant | Built |
| 7 | Consultant reply sheet: export to xlsx, import the filled sheet | NHAI workflow | Consultant, PIU | Built |
| 8 | Compliance board: cards by status, with ageing | Workload | PIU, RO | Built |
| 9 | Auto re-check of a resubmission: resolved, persisting, new, regressed | PS v | PIU | Planned |
| 10 | Chainage lanes: every document on one chainage axis, gaps and offsets marked | PS iii | Officer | Planned |
| 11 | Structure card: one structure's chainage, spans and clearances across Schedule A, B, GAD, BOQ and the main report | PS iii | Bridges expert | Planned |
| 12 | Chainage equation: existing km to design chainage, used by every cross-check | PS iii | Everyone; fewer false alarms | Planned |
| 13 | Terrain-aware geometry limits (plain, rolling, mountainous, steep) | PS ii | Highway expert | Planned |

## B. Checks NHAI writes into its own contracts and circulars

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 14 | DPR completeness against the ToR and the stage checklist (volumes I–IX, chapters, annexures) | PS iv | DPR Cell, PIU | Built |
| 15 | Penalty-band panel: land ±5%, utilities ±10%, cost growth >10%, traffic >25%, as in the consultant contract | PS iv | HQ, contract management | Built (between versions) |
| 16 | Traffic against lanes: design-year PCU against the lane configuration, limits in a rule pack | PS ii | Traffic expert, PATSC | Built |
| 17 | Proof-check triage: structures that need independent design verification (span ≥ 40 m) with an evidence pack | Dec 2026 NHAI rule | AE/IE, RO, IITs | Built |
| 18 | Clearance register: forest, wildlife, railway GAD approval, irrigation, against the structures and chainages that need them | PS iv | PIU, RO | Planned |
| 19 | Utility relocation plan against its estimate line | PS iv | PIU | Planned |
| 20 | Drift from feasibility to DPR to sanction: length, cost per km, structures, land | PS iv; CAG finding | PATSC, SFC/EFC | Planned |
| 21 | Geotechnical adequacy: boreholes per major structure; tunnel baseline report and risk register | PS ii, iv | Geotech expert | Planned |
| 22 | Wayside amenity and truck lay-bye spacing against Schedule C | PS iv | Highway expert | Planned |
| 23 | Circular watcher: a new circular lists the rules and DPRs it touches | PS (evolving references) | HQ technical | Built (rule packs) |

## C. Reading more of the package

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 24 | DXF drawing reader: text, dimensions, layers, title block | PS i | Everyone | Planned |
| 25 | Plan-and-profile reader: FRL, OGL and grades from the profile sheets | PS i, ii | Highway expert | Planned |
| 26 | PATSC presentation reader: figures on the slides against the DPR | PS iv | PATSC | Planned |
| 27 | Schedule C reader: project facilities (toll plaza, amenities, lay-byes) | PS i, iv | Officer | Planned |

## D. Seeing it (presentation, and quicker review)

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 28 | All-features launcher and six workspaces | Usability | Everyone | Built |
| 29 | Highway-sign palette, light theme | Presentation | Everyone | Built |
| 30 | Straight-line diagram: the corridor as NHAI's classic strip chart, every structure, junction, TCS and finding by chainage | PS iii | Officer, committee | Built |
| 31 | Alignment profile chart: grades and curves with the code limits shaded | PS ii | Highway expert | Planned |
| 32 | Live review theatre: pages flow through classify, extract, validate, cross-check, write, driven by real progress events | Presentation | Jury, officer | Planned |
| 33 | Evidence split view with zoom-to-box and a side-by-side conflicting page | PS v | Officer | Planned |
| 34 | Agent trace as a graph | Presentation | Jury | Planned |
| 35 | Rubber-stamp animation on an officer decision | Presentation | Officer | Planned |
| 36 | Portfolio heat map: every DPR against every matrix parameter | Scale | HQ | Planned |
| 37 | Twin that draws the DPR as submitted, with conflict ghosts where documents disagree | PS iii | Committee | Planned |
| 38 | Code-check overlays in 3-D: radius arcs, gradient bands, sight lines, clearance boxes | PS ii | Committee | Planned |
| 39 | Section cutter: a live cross-section at any chainage from the TCS schedule | PS iii | Officer | Planned |
| 40 | Fly-through review that stops at each Critical and Major finding, recordable as video | Presentation | Jury, committee | Planned |
| 41 | Smooth 3-D: pauses off-screen, adaptive resolution, ground when tiles are offline | Usability | Everyone | Built |

## E. For the people who work with NHAI

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 42 | Consultant self-check: the same engine before submission, with a report to attach | Scale | DPR consultants | Planned |
| 43 | AE/IE design-submission check: the contractor's designs against Schedules B, C and D | Scale | Authority's / Independent Engineers | Planned |
| 44 | Change-of-scope detector: a revised design against the contract schedules | Scale | AE/IE, PIU | Planned |
| 45 | Consultant scorecard across DPRs, for the announced rating | Scale | MoRTH, NHAI HQ | Built (in part) |
| 46 | PATSC note: the appraisal in the committee's format | PS v | PATSC | Planned |
| 47 | Road safety audit link: audit observations at the same chainages as design findings | PS ii | Safety auditors | Planned |

## F. Running it at NHAI

| # | Feature | Serves | Who gains | Status |
|---|---|---|---|---|
| 48 | Watch folder: a DPR dropped in is reviewed without anyone asking | Feasibility | PIU | Planned |
| 49 | Nightly portfolio sweep with a digest of what changed | Scale | HQ | Planned |
| 50 | Parichay sign-in (SAML / OAuth) for NIC hosting | Integration | NHAI IT | Planned |
