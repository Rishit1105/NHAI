# PRAMAAN: concept note

**NHAI Innovation Hackathon 8.0** · Automated checks for Detailed Project Reports

*Pramaan* is Hindi for *proof*. PRAMAAN reads a DPR package, checks it against codes and against itself, and gives the reviewing officer a list of findings. Each finding shows its proof: the page, the value, the requirement and a suggested action.

## The problem

A DPR runs to thousands of pages. An officer cannot read them all, so review is by sample. What gets noticed depends on who is reviewing and how busy they are. Codes and circulars keep changing. Errors in quantities and repeated BOQ items often come to light only during construction, when they cost most.

Many of these errors are contradictions between two documents: a drawing shows one span and the schedule another, or a total does not match its rows. People are poor at finding these across thousands of pages. Software is good at it.

## The solution

| NHAI asks for | PRAMAAN does |
|---|---|
| **Extraction** | Reads reports, schedules, drawings, cost workbooks and alignment files. Every value keeps its page and position, or its sheet and cell. |
| **Technical validation** | Checks curves, gradients, sight distance, clearances, pavement and medians against IRC and contract limits. |
| **Schedule validation** | Compares schedules with reports, drawings and each other: chainages, structures, spans and widths. |
| **Completeness and consistency** | Finds missing drawings, totals that do not match their lists, and figures that differ between documents. |
| **Review observations** | Writes each finding with severity, evidence, requirement and action, marked for an officer's review. |

On <!--n:dprs-->9<!--/n--> test DPRs it ran <!--n:checks-->14,671<!--/n--> checks on <!--n:pages-->577<!--/n--> pages in <!--n:seconds-->50.3<!--/n--> seconds and raised <!--n:findings-->248<!--/n--> findings, each with evidence.

> PRAMAAN generated these test DPRs itself, with errors planted in them, because the hackathon sample may not be published. Results on a real DPR may differ. See the [accuracy assessment](03_Accuracy_Assessment.md).

## What is new

1. **Rules decide, AI assists.** A language model asked to find errors can also invent them. In PRAMAAN, fixed rules find the errors, so the same DPR always gives the same findings. A language model may only reword a finding, and a checker rejects any wording whose figures or references are not in the finding.
2. **Coverage is shown, not claimed.** A map shows, for each page and sheet, what was read, what was checked and what was not. This answers sample-based review directly.
3. **Drawings are read as data.** Spans, chainages, widths and title blocks are taken from GADs and compared with Schedule B.
4. **Quantities are worked out again.** Pavement, kerbs and structures are recalculated from the design and compared with the BOQ. Repeated items are found even when they are worded differently.
5. **A finding can be seen on the road.** A 3D twin of the corridor flies to a finding's chainage and shows the DPR's design beside a suggested fix.

## How it works

![Architecture](img/architecture.svg)

1. **Classify** each file: schedule, report, drawing, workbook or alignment.
2. **Extract** values with their source.
3. **Check** them with <!--n:rules-->53<!--/n--> rules.
4. **Report** findings as Critical, Major, Minor or Advisory.
5. **Decide.** The officer accepts, rejects or re-grades each finding. Every decision is logged.

## Technology

| Part | Built with |
|---|---|
| Server | Python, FastAPI, SQLite |
| Reading documents | PyMuPDF, openpyxl, Tesseract OCR |
| Matching and forecasting | RapidFuzz, XGBoost |
| Web app and 3D twin | React, TypeScript, three.js |
| Language model (optional) | Qwen 2.5 through Ollama, on the same machine |

All of it is free to use. Licences are listed in [THIRD_PARTY_LICENSES.md](../THIRD_PARTY_LICENSES.md).

## Where it would be used

- **Consultants**, to check a DPR before submitting it.
- **Reviewing officers and domain experts**, for a first pass that covers every page, so their time goes to engineering judgement.
- **Appraisal Committees**, for a register of findings and how each was decided.

PRAMAAN assists these people. It does not approve or reject a DPR.

## Feasibility

- **It works now.** The prototype runs on a laptop with 8 GB of memory and no graphics card.
- **DPRs stay private.** Documents are read on NHAI's own machine. The app goes online only for map pictures and ground levels, and sends only map tile numbers.
- **It fits existing work.** Findings export to Excel, PDF and JSON. Links to NHAI's Data Lake and eOffice are not built; they need NHAI's specifications.

## Scale and sustainability

- A review took about <!--n:per100-->8.7<!--/n--> seconds per 100 pages. Packages of thousands of pages have not been timed yet.
- A new check is a short function with its own test, and cites a record in the clause library.
- The running cost is one ordinary computer. There are no per-page or per-user fees.

## Limits

PRAMAAN has not been scored on a consultant's DPR. Its readers suit one document layout, and six-lane roads and expressways are still checked against four-lane limits. The full list is in the [technical documentation](02_Technical_Documentation.md#10-limitations).
