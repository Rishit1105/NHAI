
### Technical schedule validation (14 rules)

| Rule | What it checks | Clause relied on |
|---|---|---|
| **SCH-01** | **TCS segment length arithmetic.** Stated length of every typical-cross-section segment equals (To − From). | IRC:SP:84-2019 Cl. 2.17 |
| **SCH-02** | **TCS chainage continuity & coverage.** Typical cross-section segments must be contiguous (no gaps/overlaps) and cover the full project extent. | IRC:SP:84-2019 Cl. 2.17 |
| **SCH-03** | **Schedule B TCS table vs stand-alone TCS Schedule.** Every TCS row in Schedule B must match the separately issued TCS Schedule (chainages and section type). | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **SCH-04** | **Service / slip / connecting road arithmetic.** For every side-road row: side length ≈ (To − From); Total = LHS + RHS; paved width within plausible range. | Schedule B (Contract) Cl. 2.8 |
| **SCH-05** | **Side-road table totals.** Sum of row totals equals the stated table total. | Schedule B (Contract) Cl. 2.8 |
| **SCH-06** | **Side roads vs typical cross-sections.** Each service/slip/connecting road must lie on a TCS segment of the same type and chainage range. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **SCH-07** | **Separators vs service roads.** Every separator stretch must coincide with a service road on the same side(s). | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **SCH-08** | **Grade-separated structures within approach sections.** VUP/LVUP must fall within an RS-wall approach TCS (TCS-8/9/13); flyovers within their TCS-13 stretch; spans add up. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **SCH-09** | **Rigid-pavement stretches across clauses.** Rigid main-carriageway stretches in Cl. 5.3.1, Cl. 5.4 and the TCS-13 sections must coincide. | Schedule B (Contract) Cl. 5.3.1 |
| **SCH-10** | **Reconstruction scope vs deficiency / realignment / bypass stretches.** Breaks in the reconstruction list (Cl. 5.4) should coincide with improved/realigned/bypass stretches. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-01** | **GAD span arrangement vs Schedule B.** Number and length of spans on each general arrangement drawing equal the Schedule B row for that structure. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-02** | **GAD chainage vs Schedule B.** Each structure is drawn at its Schedule B chainage (tolerance 10 m, set by PRAMAAN). | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-07** | **Cross-section drawings vs Schedule B.** Paved width and median on each cross-section drawing equal Schedule B, and every cross-section type used has a drawing. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-08** | **Underpass clearance on the drawing vs Schedule B.** Vertical clearance on each underpass drawing equals Schedule B. | Model Concession / EPC Agreement Schedules A–D, Annexures |

### Completeness & consistency (11 rules)

| Rule | What it checks | Clause relied on |
|---|---|---|
| **CON-01** | **Structure inventory: DPR vs Schedule B.** Structure counts in the DPR key-features table must match the itemised lists in Schedule B. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-02** | **Schedule A structure totals vs itemised lists.** Totals table (Annex-I §10) must equal the number of structures itemised in §4, §8 and §9. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-03** | **Project length & extent across documents.** Design length/extent must agree between Schedule B, TCS, DPR and the design alignment. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-04** | **Schedule A chainage tables arithmetic & continuity.** Land-use, carriageway and RoW tables: length = To − From, contiguous, and summing to the site length. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-05** | **Junction inventory ordering & attributes.** Junction chainages ascend; remarks agree with road category. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-06** | **Existing structure particulars: Schedule A vs Schedule B.** Existing bridges referenced in Schedule B must match the Schedule A inventory (chainage & span). | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CON-07** | **Reduced design speed declared in Schedule B.** Every alignment stretch designed below the ruling speed must be declared in Schedule B Cl. 2.3.1 / Schedule D. | Schedule B (Contract) Cl. 2.3.1 |
| **CON-08** | **Cross-document parameter matrix.** A parameter stated in two or more documents (design speed, toll plazas and others no other rule compares) has one value in all of them. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-03** | **Every structure has a drawing.** Each flyover, bridge and underpass in Schedule B has a general arrangement drawing in the package. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-04** | **Every drawing has a structure.** Each general arrangement drawing is of a structure that Schedule B lists. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **DRG-05** | **Drawing list vs title blocks.** Every sheet is in the list of drawings with the same revision, every listed drawing is present, and numbers are unique. | Model Concession / EPC Agreement Schedules A–D, Annexures |

### Technical validation (irc / morth) (15 rules)

| Rule | What it checks | Clause relied on |
|---|---|---|
| **TEC-01** | **Horizontal curve radius (Table 2.6).** Radius ≥ 400 m desirable; ≥ 250 m absolute where declared in Schedule B. | IRC:SP:84-2019 Cl. 2.9.4, Table 2.6 |
| **TEC-02** | **Superelevation limits (Cl. 2.9.3).** e ≤ 7%; e ≤ 5% where radius exceeds the desirable minimum. | IRC:SP:84-2019 Cl. 2.9.3 |
| **TEC-03** | **Radius adequate for design speed.** R ≥ V² / (127 (e + f)), f = 0.15. | IRC:73 / IRC:38 Minimum radius equation |
| **TEC-04** | **Transition curves (Cl. 2.9.2).** Circular curves flanked by spirals; spiral length ≥ IRC:73 centrifugal-acceleration criterion. | IRC:SP:84-2019 Cl. 2.9.2 |
| **TEC-05** | **Longitudinal gradient (Table 2.8).** Ruling 2.5%, limiting 3.3% in plain/rolling terrain. | IRC:SP:84-2019 Cl. 2.9.6.2, Table 2.8 |
| **TEC-06** | **Vertical curve K-values (IRC:SP:23; Schedule B Cl. 2.1 ISD).** Summit curves: K ≥ K(ISD) required by Schedule B; K ≥ K(SSD) absolute. Valley curves: K ≥ K(HSD). | IRC:SP:23 Vertical curve K-values |
| **TEC-07** | **Underpass clearances (Cl. 2.10.2).** VUP ≥ 5.5 m × 20 m; LVUP ≥ 4.0 m × 12 m; SVUP ≥ 4.0 m × 7 m. | IRC:SP:84-2019 Cl. 2.10.2 |
| **TEC-08** | **Median width deviation (Table 2.2).** Median narrower than Table 2.2 must be a declared deviation in Schedule D. | IRC:SP:84-2019 Cl. 2.5.1, Table 2.2 |
| **TEC-09** | **Pavement design inputs.** Design MSA ≥ projected MSA, ≥ Schedule B minimum and ≥ 20 msa; design period ≥ 15 years; CBR within Schedule B range. | IRC:SP:84-2019 Cl. 5.4.1 |
| **TEC-10** | **Pavement crust vs Schedule B minimum.** Each layer proposed in the DPR must be ≥ the minimum thickness fixed in Schedule B Cl. 5.3.1. | Schedule B (Contract) Cl. 5.3.1 |
| **TEC-11** | **Structure classification (IRC:5).** Culvert ≤ 6 m total length; minor bridge 6–60 m; major bridge > 60 m. | IRC:5-2015 Cl. 101 (Definitions) |
| **TEC-12** | **Carriageway width build-up.** Paved width = 2 × (2 lanes × 3.5 m + paved shoulder + edge strip). | IRC:SP:84-2019 Cl. 2.4 |
| **TRF-01** | **Lanes against design-year traffic.** The design-year traffic of the DPR's lane table should fit the capacity of the lanes Schedule B builds, and not need far fewer. | IRC:64-1990 Table 4; Cl. 10.3, 11.1–11.3 Design service volume |
| **TEC-13** | **Seismic zone for bridges.** A DPR with bridges states its seismic zone and zone factor, the same everywhere, and the factor fits the zone. PRAMAAN does not know the true zone of the site: there is no openly licensed zone map on this machine. | IS 1893 (Part 1) Seismic zone factor |
| **TEC-14** | **Expressway geometry.** On an expressway DPR (design speed 120 km/h), curve radii, gradients, lane and shoulder widths and the median meet IRC:SP:99-2013 Section 2; four-lane limits are not enough. | IRC:SP:99-2013 Tables 2.3, 2.5, 2.9; Cl. 2.4, 2.6.1 |
| **DRG-06** | **Dimensions on a drawing add up.** On each general arrangement drawing the span dimensions, the stated span arrangement and the overall length agree. | Model Concession / EPC Agreement Schedules A–D, Annexures |

### Quantity & cost consistency (14 rules)

| Rule | What it checks | Clause relied on |
|---|---|---|
| **CST-01** | **Cost abstract arithmetic.** Sum of sub-estimates = total civil cost; each centage/build-up line equals its stated basis; labels match the arithmetic. | NHAI / MoRTH cost-estimate norms Abstract of cost (TPC build-up) |
| **CST-02** | **DPR cost abstract vs cost workbook.** Every sub-estimate and total in the DPR report equals the corresponding figure in the cost workbook. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CST-03** | **Cost workbook integrity.** No broken references; no content carried over from other projects. | Good Industry Practice Traceable computation |
| **CST-04** | **BOQ item arithmetic.** On every BOQ item, quantity × rate equals the stated amount. | Good Industry Practice Traceable computation |
| **CST-05** | **BOQ totals at every level.** Items add up to their bill's total, and each bill's total is the sub-estimate in the abstract. | NHAI / MoRTH cost-estimate norms Abstract of cost (TPC build-up) |
| **CST-06** | **Items counted twice.** No two items have the same work, unit and quantity; within one bill, none repeats another's wording. | Good Industry Practice Traceable computation |
| **CST-07** | **BOQ quantities worked out again.** Pavement layers, subgrade, kerb, culverts, underpasses, bridges and flyovers: the billed quantity against one worked out from Schedule B and the DPR. | Model Concession / EPC Agreement Schedules A–D, Annexures |
| **CST-08** | **BOQ rates within a plausible range.** Rates of common items fall within a wide screening range. The ranges are PRAMAAN's own, not a schedule of rates. | Good Industry Practice Traceable computation |
| **CST-09** | **BOQ units fit the item.** Common items are measured in a unit that fits them: concrete by volume, kerb by length. | Good Industry Practice Traceable computation |
| **CST-10** | **One item, one rate.** An item that appears in several bills with the same wording and unit has the same rate. | Good Industry Practice Traceable computation |
| **CST-11** | **Cost per km.** Civil cost per km and per m² of main carriageway, against a wide screening range set by PRAMAAN, not an NHAI norm. | NHAI / MoRTH cost-estimate norms Abstract of cost (TPC build-up) |
| **CST-12** | **Items without a price.** Every item with a quantity has a rate and an amount. | Good Industry Practice Traceable computation |
| **CST-13** | **Earthwork measurement sheets.** Each cross section in a measurement sheet: area × length equals its volume. The measured volume is not more than the embankment billed in the BOQ. | Good Industry Practice Traceable computation |
| **CST-14** | **Rates against the schedule of rates.** When the active rule pack carries the office's schedule of rates, each BOQ rate is compared with the matching item, within the pack's tolerance. | NHAI / MoRTH cost-estimate norms Abstract of cost (TPC build-up) |

### Automated information extraction (1 rules)

| Rule | What it checks | Clause relied on |
|---|---|---|
| **DRG-09** | **Drawing sheets that could not be read.** Lists sheets whose structure or chainage could not be read, so that an officer checks them by eye. | Model Concession / EPC Agreement Schedules A–D, Annexures |