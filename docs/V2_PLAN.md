# PRAMAAN v2 plan

Written 10 Dec 2026. Submission closes **14 Dec 2026, 11:00 AM IST**, so this plan is cut to what fits in about three and a half days. The rule for every change: it must make NHAI's core ask easier to see, more reliable or more automated. That ask is deliverable 2, *"technical schedule validation and cross-document consistency checking"*. No new breadth.

## What the audit found

**Problem statement against the repo**

| PS item | Where it lives today | Gap |
|---|---|---|
| i. Extraction | `extract/`, `drawings/`, Coverage page | Evidence has no chapter or section field |
| ii. Technical validation | TEC-01..13 in `rules/engine.py` | Geometry limits assume plain or rolling terrain |
| iii. Schedule validation | SCH-01..10, DRG-01..09 | Spread over Review tabs; no single cross-document view |
| iv. Completeness and consistency | CON-01..07, CST-01..14 | Same: no matrix of one parameter across all documents |
| v. Observations | Writer, verifier, Observations register | Flat list (no grouping); no evidence gate; accept/reject only, no consultant loop |

**Facts that shape the plan**

- 53 rules, 327 backend tests passing, 38 page files, 31 nav items in four groups.
- The real sample was downloaded from the hackathon's Drive folder on 10 Dec into `dpr-samples/` (git-ignored). First full run: 15 documents, 650 pages, 2,618 checks, 158 findings in 72 s. The run exposed two reader faults, now fixed: a stated range ("80-100 kmph") read as its first number, and road-furniture drawings taken for the GAD volume.
- Research found that NHAI reportedly already runs an in-house AI reviewer with a schedule analyser. PRAMAAN therefore leads with checks written against NHAI's own contract clauses (Appendix VII checklist, GCC clause 7 penalty bands) and circulars, on top of the matrix.
- `.gitignore` ignored all of `docs/`. Docs had to be force-added. Fixed: only `submission_private/` and the sample stay ignored.
- Extractors already hold, for each document, the values a matrix needs, each with its evidence pointer (`ev`). The matrix needs no new extraction, only a new view and one rule family over it.

## Order of work

Ranked by marks per hour. Items lower down are cut first if time runs out.

| Phase | Scope | Status |
|---|---|---|
| A | Audit, this plan, `.gitignore` fix | Done |
| C | **Consistency Matrix**: `consistency.py`, `/api/consistency`, `/consistency` page, CON-08 observations, tests | Done |
| R | Research (docs/06_Research_NHAI_Needs.md); real sample downloaded and run: 15 documents, 650 pages, 6 matrix conflicts | Done |
| B | Redesign: new palette, five workspaces, feature launcher replacing the long sidebar | Next |
| N | From the research: ToR/Appendix VII completeness checklist, penalty-band risk panel, traffic vs lanes, proof-check triage | |
| D | Chainage Lanes (extend `ChainageStrip`), observation grouping, evidence gate with 7-dot badge and needs-evidence queue | |
| F | Compliance loop: status, consultant reply, verify and close; reply-sheet xlsx out and in; Kanban board | |
| H2 | `chapter` in evidence (schema v2), terrain-aware geometry limits | |
| G | Auto re-check on resubmission, watch folder, automations (5 recipes; a list of recipes, not a node editor, if time is short) | |
| E | Motion tokens, route transitions, rubber-stamp decision animation, Live Review Theatre on real progress events | |
| H | Real-sample run and hand-labelled gold set, accuracy docs, private submission pack | Blocked on the sample |
| E2/J | DPR twin with conflict ghosts and code-check overlays, revision morph, fly-through recorder, demo video | If time is left |

## Decisions taken without asking

- **Commit straight to `main`**, as the owner asked on 8 Dec, not one branch per phase.
- **No trailers in commit messages.** The owner's instructions and the master prompt both say so.
- **The owner asked for a new colour scheme and a better way to reach features than scrolling the sidebar** (10 Dec). The theme stays light; the sidebar becomes five workspaces, and a feature launcher (a grid of every feature, searchable, also on ⌘K) replaces the long list.
- **Nav is regrouped, not rebuilt.** Routes stay as they are so links in the docs and the Judge tour still work. The five workspaces are nav groups; out-of-scope pages move into a collapsed "Beyond the brief" group.
- **Matrix rows only for parameters a document actually states.** An empty cell means "not stated in this document", shown as a dash, never a guess. A row is a conflict only when two or more documents state the parameter and disagree beyond a stated tolerance.
- **Counts compare like with like.** Schedule A counts existing structures and Schedule B counts proposed ones. The matrix keeps them in separate rows rather than flag a false conflict.
- **Conflicts the existing CON rules already raise are not raised twice.** CON-08 covers only matrix rows that no other rule checks.
- **Esri imagery swap, DXF reader, React Flow automations and PDF.js viewer** are deferred until the P0 items are in: each adds a dependency and none moves deliverable 2.
- **De-scoped pages keep their code and routes.** They are only moved out of the primary nav.

## Licensing notes for this round

No new dependency so far. Any added later goes into `THIRD_PARTY_LICENSES.md` and the `/data` page in the same commit.
