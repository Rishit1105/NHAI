# What NHAI needs, who else gains, and how PRAMAAN fits in

Desk research, 10 Dec 2026. Every claim links to its source. Where only a news report or secondary source exists, that is said. No confidential material was used.

## 1. How a DPR is appraised today

**Consultant stages.** A typical NHAI DPR contract has eight stages: inception and QAP; alignment options and feasibility; land and clearances I (strip plan, 3a/3A, clearance and utility proposals); draft and final DPR; technical schedules and the civil works contract; land and clearances II (JMS, 3D, final clearances and utilities); 3G award; possession. Each stage is submitted with a signed Yes/No/NA checklist (Appendix VII), with lines such as "Start and End Chainage" and "Number/Location of ROB and RUB" ([NHAI RFP](https://nhai.gov.in/nhai/sites/default/files/tender/OtherDocuments/2_RFP_GB.pdf)).

**Volumes.** I Main Report · II Design Report (roads and pavement; bridges and structures, with the sub-soil report) · III Materials · IV EIA/EMP/RAP · V Technical Specifications · VI Rate Analysis · VII Cost Estimate · VIII BOQ · IX Drawings (plan and profile at 1:2500 / 1:250, cross-sections every 50 m, structure drawings). Clearances Report II lists each clearance with status and dates; Utilities Report II lists each utility by chainage, agency, approval and estimate (same source). The base manual is IRC:SP:19-2001.

**Penalties the consultant faces** (GCC clause 7, same RFP): 15% retention for accuracy of design and quantities; 4% if consultant-caused change of scope raises cost by more than 10%; 3% if land to be acquired differs by up to ±5%; 3% if utility shifting cost differs by up to ±10%; 0.5–1% for survey or geotechnical errors; 0.2–0.5% if traffic or axle-load data differ by more than 25% on resurvey; 1–2% for unsafe or grossly over-designed structures; debarment for major deficiencies (Policy Circular 97/2012; the Delhi High Court said in Aug 2026 that debarment needs reasons, [LegalFirms](https://legalfirms.in/judgments/sai-consulting-engineers-pvt-ltd-vs-national-highways-authority-of-india-anr-20260811/)).

**Inside NHAI.** PIU and RO comment on each stage, then HQ. Since 2024 a **DPR Cell** at HQ (about 40 experts in safety, traffic, land, bridges, tunnels, geotechnics and forests) examines technical schedules and cost estimates against design features ([NHAI press release, 27 Jun 2024](https://nhai.gov.in/nhai/sites/default/files/2024-06/Press_Release_27-06-2024.pdf)). PATSC appraises, then SFC/EFC, then the Minister; above ₹1,000 crore civil cost PPPAC/EFC/PIB and the Cabinet ([PAC report](https://eparlib.sansad.in/bitstream/123456789/2976820/1/17_Public_Accounts_144.pdf); [Business Standard/PIB](https://www.business-standard.com/article/government-press-release/segregation-of-civil-construction-cost-from-capital-cost-of-national-highways-115111800717_1.html)). Projects above ₹500 crore also pass the PM Gati Shakti Network Planning Group ([Construction World](https://www.constructionworld.in/urban-infrastructure/warehouse-and-logistics/-logistics--infra-projects-over-rs-500-cr-to-pass-through-npg-/34325)).

**What goes wrong.** CAG Report 19 of 2023 (Bharatmala Phase I): ₹23.89 crore/km sanctioned against ₹13.98 crore/km approved; works awarded on faulty or un-appraised DPRs ([CAG](https://cag.gov.in/webroot/uploads/download_audit_report/2023/Report-No.-19-of-203--Bharatmala-English-064d5db7bc63c20.06754442.pdf)). The Minister has repeatedly blamed poor DPRs for accidents and overruns and announced consultant ratings (news: [Business Standard, Jan 2024](https://business-standard.com/india-news/gadkari-raises-concerns-over-poor-quality-dprs-for-highway-construction-124010901090_1.html); [Business Today, Aug 2026](https://www.businesstoday.in/india/story/defective-dprs-responsible-for-accidents-nitin-gadkari-warns-contractors-over-highway-deaths-550284-2026-08-20)). MoRTH's tunnel guidelines of 5 Dec 2025 require a Geotechnical Baseline Report and Risk Register in tunnel DPRs ([MoRTH](https://morth.gov.in/backend/documents/uploaded/Guidelines%20for%20Prevention%20and%20Mitigation%20of%20Road%20Tunnel%20Collapses%20dated%2005.12.2025.pdf)).

## 2. What already exists

- **NHAI's own AI reviewer.** Trade press (June 2026) reports an in-house tool that flags errors and deviations, a "technical schedule analyser" and an assistant for codes and circulars, used by officials, to be opened to consultants ([Indian Infrastructure](https://indianinfrastructure.com/roads-bridges/expanding-footprint-increasing-use-of-ai-across-the-road-project-lifecycle-12865792)). No primary NHAI source or accuracy figures were found.
- **Other hackathon prototypes** already do schedule arithmetic and cross-document counts.
- **Bentley OpenRoads** checks geometry inside the designer's model; **Singapore CORENET X** lets consultants self-check building models before submission; **UK National Highways** runs design departures through a workflow with an audit trail. None checks a submitted multi-document highway package.

So schedule cross-checks alone do not set PRAMAAN apart. What does: checks written against NHAI's own contract clauses and circulars, evidence down to the page box, offline operation, the officer deciding, and output into NHAI's systems.

## 3. Gaps that matter most, ranked

| # | Feature | PS | Who gains | Effort |
|---|---|---|---|---|
| 1 | ToR / Appendix VII completeness checklist: volumes I–IX, chapters, signatures, stage sign-off, each line with evidence | iv, v | DPR Cell, PIU, consultant self-check | S |
| 2 | Penalty-band risk panel: land ±5%, utilities ±10%, scope or cost drift >10%, traffic >25%, mapped to GCC clause 7 | iv, v | HQ, contract management | S |
| 3 | Traffic against lanes, ROW and shoulders, from MoRTH thresholds, kept in a rule pack | ii | Traffic expert, PATSC | S |
| 4 | Proof-check triage: structures needing independent design verification from Dec 2026 (span ≥ 40 m, discharge ≥ 3,000 m³/s) | v | AE/IE, RO | S |
| 5 | Clearance and approval register: ROB GAD approval, forest (PARIVESH), EC applicability, irrigation; against Schedule B structures | iii, iv | PIU, RO, PATSC | M |
| 6 | Drift from feasibility to DPR to sanction: length, cost/km, structures, land | iv | PATSC, SFC/EFC | M |
| 7 | Chainage equation (existing km to design chainage) used by every cross-document rule | iii | Everyone; fewer false alarms | M |
| 8 | Utility relocation plan against its estimate line | iv | PIU | S |
| 9 | BOQ rates against a state SOR / Standard Data Book extract | iv | Cost expert | M |
| 10 | Geotechnical adequacy: boreholes per major structure; tunnel GBR and risk register | ii, iv | Geotech experts | S |
| 11 | Consultant quality scorecard across DPRs, feeding the announced rating | v | MoRTH, NHAI HQ | S (exists in part) |

## 4. Who else works with NHAI, and what PRAMAAN gives each

| Who | Use |
|---|---|
| DPR consultants | Self-check each stage before submission; they carry the retention, penalties and rating |
| Authority's / Independent Engineers | Check the contractor's design submissions against Schedules B, C and D during construction; the revision diff doubles as a change-of-scope detector ([IE RFP](https://morth.gov.in/sites/default/files/RFP_Document_for_IE.pdf)) |
| Proof checkers (IITs, institutes) | Triage of structures in scope for independent verification, with an evidence pack ([news](https://swarajyamag.com/news-brief/nhai-makes-independent-design-verification-by-iits-mandatory-for-critical-bridges-on-highway-projects-from-december-2026)) |
| Contractors and concessionaires | Bid-stage check of quantities and schedules; early change-of-scope flags |
| Road safety auditors | Link audit observations to the DPR geometry findings (NHAI One already hosts audits, [PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2100383)) |
| MoRTH, NHIDCL, state PWD NH wings | Same RFP and code family: the same rule packs apply |
| Appraisal committees, lenders | One-page brief: traffic against capacity, cost/km drift, clearance status |

## 5. Fitting into NHAI's systems

**What exists.** Data Lake 3.0 (progress, closures, land, change of scope; no published DPR API, [TNF](https://www.tnf-india.com/series/the-as-built/nhai-data-lake-3-0-live-capabilities-data-ownership-and-the-handover-reality)); NHAI One field app; Bhoomi Rashi (3a/3A/3D notifications); eOffice with Parichay sign-in (REST, SAML 2.0, OAuth 2.0, [Jan Parichay](https://janparichay.meripehchaan.gov.in/v1/pehchaan/about-us.html)); PM Gati Shakti NMP portal with a DPR module ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2111288)). No published NHAI data-exchange standard was found, so PRAMAAN exchanges files.

**Rules for hosting.** GIGW 3.0 asks for a security audit or safe-to-host certificate before go-live ([GIGW](https://guidelines.india.gov.in/security-guidelines-and-attributes/)); data stays in India on NIC or a MeitY-empanelled cloud; the India AI Governance Guidelines (Nov 2025) ask for a human in the loop at critical decisions ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2186639)), which is how PRAMAAN already works.

**Path in four steps.**

1. **Pilot at one PIU**: Docker on one machine, offline, run on past DPRs whose outcome is known, to measure precision against what the officers actually raised.
2. **DPR Cell at HQ as shadow reviewer**: it already reviews schedules and estimates; PRAMAAN's register becomes its working list.
3. **Regional rollout**: Parichay sign-in, CERT-In empanelled audit, NIC or MeitY cloud hosting, Hindi interface, GIGW accessibility.
4. **Consultant self-check**: the same engine, run by consultants before submission, with the report attached to the stage submission.

**What PRAMAAN already has for this:** offline Docker, roles and a hash-chained audit log, Hindi labels, versioned rule packs keyed to circulars, and file exports for PMIS/Data Lake, eOffice, Gati Shakti and Bhoomi Rashi. **What is still needed:** Parichay SAML/OAuth sign-in, a security audit, and real API links once NHAI publishes them.

**Could not confirm:** the text of the Sept 2025 MoRTH DPR RFP, DPR review backlog figures, whether consultant ratings are in force, a primary source for NHAI's in-house AI tool, any NHAI API standard, or INAM-PRO, Bhuvan and GeM specifics.
