# Technical documentation

How PRAMAAN works, what it checks, how to run it, and where it falls short.

## 1. Architecture

![Architecture](img/architecture.svg)

PRAMAAN is a Python server and a web app. Both run on one machine.

| Part | Code | Job |
|---|---|---|
| Ingest | `backend/app/ingest` | Turns PDFs into text with page positions; reads chainages |
| Extract | `backend/app/extract`, `backend/app/drawings` | Turns text, tables, drawings and workbooks into values with sources |
| Rules | `backend/app/rules` | Runs <!--n:rules-->53<!--/n--> checks and raises findings |
| Coverage | `backend/app/coverage.py` | Records what happened to every page and sheet |
| Evidence | `backend/app/evidence.py` | Draws the source page or sheet with the value marked |
| Writer | `backend/app/writer` | Words a finding with a local model, and checks the wording |
| Fixes | `backend/app/fixes.py`, `advisor.py` | Suggests and compares remedies |
| Twin | `backend/app/twin`, `frontend/src/twin` | Builds the 3D corridor; construction progress is simulated |
| Forecast | `backend/app/ml` | Estimates time and cost overrun from MoSPI reports |
| Record | `backend/app/db.py` | Keeps officer decisions and the audit log |

## 2. From package to findings

1. **Classify.** Each file gets a role from its name and content, such as Schedule B, GAD drawings or cost estimate.
2. **Read.** PyMuPDF gives each line of text with its position. A heading that repeats on most pages is dropped. A drawing with no text layer is read by Tesseract; a scanned report is refused.
3. **Extract.** A reader for each role finds its tables and values. Each value keeps its source: file, page and box, or sheet and cell. A value that cannot be found is left blank and never guessed.
4. **Check.** Each rule compares values with a limit or with another document. It skips what is blank.
5. **Report.** A failed check becomes a finding.
6. **Account.** While rules run, each value records whether a rule read it. This produces the coverage map.

## 3. Validation logic

Rules are plain functions with no randomness and no AI. The same package always gives the same findings.

| Family | Example |
|---|---|
| **Technical** | A curve of radius 380 m, where the desirable minimum is 400 m and the stretch is not declared in Schedule B |
| **Schedule** | Row 26 ends at 27+200 but row 27 starts at 27+240: a 40 m gap in the cross-sections |
| **Completeness** | Schedule A states 14 box culverts but lists 12 |
| **Drawings** | A GAD shows 1 × 18 m; Schedule B lists 1 × 20 m |
| **Cost** | An item's amount is not its quantity × rate |

**Severity**

| Level | Meaning |
|---|---|
| Critical | Affects approval, such as breaking a mandatory limit |
| Major | Changes cost, scope or safety if built as drawn |
| Minor | An error that should be corrected |
| Advisory | Worth an officer's attention |

### All rules

<!--rules-->
| Rule | Checks that | Requirement |
|---|---|---|
| CON-01 | **Structure inventory: DPR vs Schedule B.** Structure counts in the DPR key-features table must match the itemised lists in Schedule B. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-02 | **Schedule A structure totals vs itemised lists.** Totals table (Annex-I §10) must equal the number of structures itemised in §4, §8 and §9. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-03 | **Project length & extent across documents.** Design length/extent must agree between Schedule B, TCS, DPR and the design alignment. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-04 | **Schedule A chainage tables arithmetic & continuity.** Land-use, carriageway and RoW tables: length = To − From, contiguous, and summing to the site length. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-05 | **Junction inventory ordering & attributes.** Junction chainages ascend; remarks agree with road category. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-06 | **Existing structure particulars: Schedule A vs Schedule B.** Existing bridges referenced in Schedule B must match the Schedule A inventory (chainage & span). | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CON-07 | **Reduced design speed declared in Schedule B.** Every alignment stretch designed below the ruling speed must be declared in Schedule B Cl. 2.3.1 / Schedule D. | Schedule B (Contract), Cl. 2.3.1 |
| CST-01 | **Cost abstract arithmetic.** Sum of sub-estimates = total civil cost; each centage/build-up line equals its stated basis; labels match the arithmetic. | NHAI / MoRTH cost-estimate norms, Abstract of cost (TPC build-up) |
| CST-02 | **DPR cost abstract vs cost workbook.** Every sub-estimate and total in the DPR report equals the corresponding figure in the cost workbook. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CST-03 | **Cost workbook integrity.** No broken references; no content carried over from other projects. | Good Industry Practice, Traceable computation |
| CST-04 | **BOQ item arithmetic.** On every BOQ item, quantity × rate equals the stated amount. | Good Industry Practice, Traceable computation |
| CST-05 | **BOQ totals at every level.** Items add up to their bill's total, and each bill's total is the sub-estimate in the abstract. | NHAI / MoRTH cost-estimate norms, Abstract of cost (TPC build-up) |
| CST-06 | **Items counted twice.** No two items have the same work, unit and quantity; within one bill, none repeats another's wording. | Good Industry Practice, Traceable computation |
| CST-07 | **BOQ quantities worked out again.** Pavement layers, subgrade, kerb, culverts, underpasses, bridges and flyovers: the billed quantity against one worked out from Schedule B and the DPR. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| CST-08 | **BOQ rates within a plausible range.** Rates of common items fall within a wide screening range. The ranges are PRAMAAN's own, not a schedule of rates. | Good Industry Practice, Traceable computation |
| CST-09 | **BOQ units fit the item.** Common items are measured in a unit that fits them: concrete by volume, kerb by length. | Good Industry Practice, Traceable computation |
| CST-10 | **One item, one rate.** An item that appears in several bills with the same wording and unit has the same rate. | Good Industry Practice, Traceable computation |
| CST-11 | **Cost per km.** Civil cost per km and per m² of main carriageway, against a wide screening range set by PRAMAAN, not an NHAI norm. | NHAI / MoRTH cost-estimate norms, Abstract of cost (TPC build-up) |
| CST-12 | **Items without a price.** Every item with a quantity has a rate and an amount. | Good Industry Practice, Traceable computation |
| CST-13 | **Earthwork measurement sheets.** Each cross section in a measurement sheet: area × length equals its volume. The measured volume is not more than the embankment billed in the BOQ. | Good Industry Practice, Traceable computation |
| CST-14 | **Rates against the schedule of rates.** When the active rule pack carries the office's schedule of rates, each BOQ rate is compared with the matching item, within the pack's tolerance. | NHAI / MoRTH cost-estimate norms, Abstract of cost (TPC build-up) |
| DRG-01 | **GAD span arrangement vs Schedule B.** Number and length of spans on each general arrangement drawing equal the Schedule B row for that structure. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-02 | **GAD chainage vs Schedule B.** Each structure is drawn at its Schedule B chainage (tolerance 10 m, set by PRAMAAN). | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-03 | **Every structure has a drawing.** Each flyover, bridge and underpass in Schedule B has a general arrangement drawing in the package. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-04 | **Every drawing has a structure.** Each general arrangement drawing is of a structure that Schedule B lists. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-05 | **Drawing list vs title blocks.** Every sheet is in the list of drawings with the same revision, every listed drawing is present, and numbers are unique. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-06 | **Dimensions on a drawing add up.** On each general arrangement drawing the span dimensions, the stated span arrangement and the overall length agree. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-07 | **Cross-section drawings vs Schedule B.** Paved width and median on each cross-section drawing equal Schedule B, and every cross-section type used has a drawing. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-08 | **Underpass clearance on the drawing vs Schedule B.** Vertical clearance on each underpass drawing equals Schedule B. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| DRG-09 | **Drawing sheets that could not be read.** Lists sheets whose structure or chainage could not be read, so that an officer checks them by eye. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| SCH-01 | **TCS segment length arithmetic.** Stated length of every typical-cross-section segment equals (To − From). | IRC:SP:84-2019, Cl. 2.17 |
| SCH-02 | **TCS chainage continuity & coverage.** Typical cross-section segments must be contiguous (no gaps/overlaps) and cover the full project extent. | IRC:SP:84-2019, Cl. 2.17 |
| SCH-03 | **Schedule B TCS table vs stand-alone TCS Schedule.** Every TCS row in Schedule B must match the separately issued TCS Schedule (chainages and section type). | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| SCH-04 | **Service / slip / connecting road arithmetic.** For every side-road row: side length ≈ (To − From); Total = LHS + RHS; paved width within plausible range. | Schedule B (Contract), Cl. 2.8 |
| SCH-05 | **Side-road table totals.** Sum of row totals equals the stated table total. | Schedule B (Contract), Cl. 2.8 |
| SCH-06 | **Side roads vs typical cross-sections.** Each service/slip/connecting road must lie on a TCS segment of the same type and chainage range. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| SCH-07 | **Separators vs service roads.** Every separator stretch must coincide with a service road on the same side(s). | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| SCH-08 | **Grade-separated structures within approach sections.** VUP/LVUP must fall within an RS-wall approach TCS (TCS-8/9/13); flyovers within their TCS-13 stretch; spans add up. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| SCH-09 | **Rigid-pavement stretches across clauses.** Rigid main-carriageway stretches in Cl. 5.3.1, Cl. 5.4 and the TCS-13 sections must coincide. | Schedule B (Contract), Cl. 5.3.1 |
| SCH-10 | **Reconstruction scope vs deficiency / realignment / bypass stretches.** Breaks in the reconstruction list (Cl. 5.4) should coincide with improved/realigned/bypass stretches. | Model Concession / EPC Agreement, Schedules A–D, Annexures |
| TEC-01 | **Horizontal curve radius (Table 2.6).** Radius ≥ 400 m desirable; ≥ 250 m absolute where declared in Schedule B. | IRC:SP:84-2019, Cl. 2.9.4, Table 2.6 |
| TEC-02 | **Superelevation limits (Cl. 2.9.3).** e ≤ 7%; e ≤ 5% where radius exceeds the desirable minimum. | IRC:SP:84-2019, Cl. 2.9.3 |
| TEC-03 | **Radius adequate for design speed.** R ≥ V² / (127 (e + f)), f = 0.15. | IRC:73 / IRC:38, Minimum radius equation |
| TEC-04 | **Transition curves (Cl. 2.9.2).** Circular curves flanked by spirals; spiral length ≥ IRC:73 centrifugal-acceleration criterion. | IRC:SP:84-2019, Cl. 2.9.2 |
| TEC-05 | **Longitudinal gradient (Table 2.8).** Ruling 2.5%, limiting 3.3% in plain/rolling terrain. | IRC:SP:84-2019, Cl. 2.9.6.2, Table 2.8 |
| TEC-06 | **Vertical curve K-values (IRC:SP:23; Schedule B Cl. 2.1 ISD).** Summit curves: K ≥ K(ISD) required by Schedule B; K ≥ K(SSD) absolute. Valley curves: K ≥ K(HSD). | IRC:SP:23, Vertical curve K-values |
| TEC-07 | **Underpass clearances (Cl. 2.10.2).** VUP ≥ 5.5 m × 20 m; LVUP ≥ 4.0 m × 12 m; SVUP ≥ 4.0 m × 7 m. | IRC:SP:84-2019, Cl. 2.10.2 |
| TEC-08 | **Median width deviation (Table 2.2).** Median narrower than Table 2.2 must be a declared deviation in Schedule D. | IRC:SP:84-2019, Cl. 2.5.1, Table 2.2 |
| TEC-09 | **Pavement design inputs.** Design MSA ≥ projected MSA, ≥ Schedule B minimum and ≥ 20 msa; design period ≥ 15 years; CBR within Schedule B range. | IRC:SP:84-2019, Cl. 5.4.1 |
| TEC-10 | **Pavement crust vs Schedule B minimum.** Each layer proposed in the DPR must be ≥ the minimum thickness fixed in Schedule B Cl. 5.3.1. | Schedule B (Contract), Cl. 5.3.1 |
| TEC-11 | **Structure classification (IRC:5).** Culvert ≤ 6 m total length; minor bridge 6–60 m; major bridge > 60 m. | IRC:5-2015, Cl. 101 (Definitions) |
| TEC-12 | **Carriageway width build-up.** Paved width = 2 × (2 lanes × 3.5 m + paved shoulder + edge strip). | IRC:SP:84-2019, Cl. 2.4 |
| TEC-13 | **Seismic zone for bridges.** A DPR with bridges states its seismic zone and zone factor, the same everywhere, and the factor fits the zone. PRAMAAN does not know the true zone of the site: there is no openly licensed zone map on this machine. | IS 1893 (Part 1), Seismic zone factor |
<!--/rules-->

## 4. A finding

Each finding follows the same form (`pramaan.observation.v1` in the JSON export):

| Field | Example |
|---|---|
| Severity, area, rule | Major, completeness, DRG-01 |
| Observation | What is wrong, in a sentence or two |
| Found and required | 1 × 18 m; 1 × 20 m |
| Evidence | File, page, box and the text there, for each document involved |
| Requirement | Code, clause and title |
| Action | What the consultant should do |
| Chainage | 8+870 |
| Confidence | Set by the rule: lower where it has to infer something |
| Status | Pending review, until an officer decides |

## 5. The writer and its check

A local model may reword a finding for a memo. It sees only that finding. The draft is then checked:

1. Every figure, chainage, clause, drawing number, page and cell must be in the finding. Units are converted first, so 0.04 m matches 40 mm.
2. The DPR's value and the required value must not be swapped.
3. "More" must not become "less".
4. The draft may not use words of substance that the finding does not use.

A draft that fails is tried once more, then replaced by the rule's own wording. The check cannot judge the sense of every sentence, so the text stays marked *Pending officer review*.

## 6. Privacy

- DPR text goes only to a model on this machine. The server refuses any model address but `localhost`, ignores proxy settings and will not use Ollama's hosted models.
- The app fetches map pictures and ground levels from the internet, sending only tile numbers.
- The sample DPR, uploads, caches and the database are kept out of git.
- **Not yet built:** sign-in, roles, encryption, and an offline switch that blocks all outside traffic. Run it on a trusted machine only.

## 7. Data

| Table | Holds |
|---|---|
| `review` | The latest decision on each finding |
| `audit` | Every decision, with time, officer and remark |
| `draft` | Text from the writer |
| `jobs` | Reserved for upload jobs |

Reviews are cached as JSON in `backend/data/cache` and rebuilt when the rules or readers change.

## 8. API

The server describes its full API at `http://localhost:8000/docs`. The main calls:

| Call | Returns |
|---|---|
| `GET /api/review?cid=nh16` | A DPR's findings, rules and summary |
| `POST /api/review/{id}` | Records an officer's decision |
| `GET /api/evidence/page` | A source page with the value marked |
| `GET /api/coverage?cid=nh16` | What was read and checked |
| `GET` or `POST /api/draft/{id}` | Memo text for a finding |
| `POST /api/jobs/upload` | Reviews an uploaded package |
| `GET /api/benchmark` | Accuracy results |
| `GET /api/report/xlsx` | The report as a workbook |

## 9. Install and run

Needs Python 3.11 or newer and Node.js 20 or newer. Tesseract and Ollama are optional.

```bash
pip install -r backend/requirements.txt
python -m uvicorn app.main:app --app-dir backend --port 8000
```

In a second terminal:

```bash
npm --prefix frontend install
npm --prefix frontend run dev
```

Open `http://localhost:5173`. The first start generates and reviews the test DPRs.

| If this is missing | Then |
|---|---|
| Tesseract | Scanned drawings are not read; the app says so |
| Ollama | The rule's own wording is used; the assistant answers from data only |

Run the tests with `cd backend && python -m pytest`. Rebuild these documents with `python backend/scripts/build_docs.py`.

## 10. Limitations

**Accuracy**

- Not yet scored on a consultant's DPR. The readers suit one layout.
- Six-lane roads and expressways are checked against four-lane limits.
- Some clauses were read from a related code or a quoting schedule, and need checking against the printed code.
- No rule uses the pavement or traffic report. Earthwork and crash barriers are not recalculated.
- The usual range of a rate is our own estimate.
- Scanned reports are not read.

**Product**

- No sign-in or roles. The officer's name is not verified.
- The clause library is edited in code; circulars cannot yet be uploaded.
- Two versions of a DPR cannot yet be compared.
- Nothing connects to NHAI's systems yet.
- Construction progress in the twin is simulated. Fix costs use indicative rates.

## 11. Further development

| Next | Why |
|---|---|
| Score the sample DPR by hand-checking its values | Gives the first real accuracy figure |
| Limits by road type | Removes wrong findings on expressways |
| Upload a circular and see which findings change | Codes keep changing |
| Compare two versions of a DPR | Shows what the consultant fixed |
| Sign-in, roles and an offline switch | Needed before use at NHAI |
| Links to the Data Lake and eOffice | Needs NHAI's specifications |
