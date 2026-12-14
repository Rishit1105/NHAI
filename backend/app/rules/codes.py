"""Versioned reference knowledge base (IRC codes, MoRTH, NHAI/Ministry circulars, contract provisions).

Values marked `verified_from` were read from the source text during development
(IRC:SP:87-2019 full text; clauses of IRC:SP:84-2019 as quoted in a Schedule B).
Each rule cites a clause id from this table so every observation is traceable to its requirement.
"""

CODES = {
    # ---- IRC:SP:84-2019 (Four-laning manual) / IRC:SP:87-2019 (Six-laning manual, identical Section-2 tables)
    "SP84-T2.1": {
        "code": "IRC:SP:84-2019", "clause": "Cl. 2.2.1, Table 2.1", "title": "Design speed",
        "text": "Plain & rolling terrain (cross slope ≤ 25%): ruling 100 km/h, minimum 80 km/h. Mountainous & steep: ruling 60 km/h, minimum 40 km/h. Minimum design speed only where so specified as a deviation in Schedule B.",
        "values": {"plain_ruling": 100, "plain_min": 80, "hilly_ruling": 60, "hilly_min": 40},
        "verified_from": "IRC:SP:87-2019 Table 2.1 (p.9); Schedule B Cl. 2.2"},
    "SP84-T2.2": {
        "code": "IRC:SP:84-2019", "clause": "Cl. 2.5.1, Table 2.2", "title": "Minimum width of median",
        "text": "Plain & rolling, open country: raised 5.0 m / depressed 7.0 m; built-up: 2.5 m; approach to grade-separated structures: 5.0 m (including 0.5 m kerb shyness each side).",
        "values": {"open_raised": 5.0, "open_depressed": 7.0, "builtup": 2.5, "approach_gs": 5.0},
        "verified_from": "IRC:SP:87-2019 Table 2.2 (p.10)"},
    "SP84-DSV": {"code": "IRC:64-1990", "clause": "Table 4; Cl. 10.3, 11.1–11.3", "title": "Design service volume for the lanes built",
                 "text": "Design service volume at level of service B, plain terrain: two-lane road of low curvature 15,000 PCU/day "
                         "(Table 4), about 15 per cent more with paved shoulders of at least 1.5 m (Cl. 10.3); four-lane divided "
                         "carriageway 35,000 PCU/day, up to 40,000 PCU/day with 1.5 m paved shoulders (Cl. 11.1-11.2). The code "
                         "gives no value for six or more lanes.",
                 "values": {"2": 17250, "4": 40000},
                 "verified_from": "IRC:64-1990 full text (law.resource.org, Public.Resource.Org), Table 4 p. 12 and Cl. 10.3, 11.1-11.3 pp. 13-14. "
                                  "National highways have paved shoulders, so the paved-shoulder values are used."},
    "SP84-2.4": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.4", "title": "Lane width", "text": "Standard lane width shall be 3.5 m.",
                 "values": {"lane": 3.5}, "verified_from": "IRC:SP:87-2019 Cl. 2.4"},
    "SP84-2.8": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.8.1–2.8.3", "title": "Crossfall",
                 "text": "Crossfall 2.5% for bituminous and 2.0% for cement-concrete surfaces; earthen shoulder at least 0.5% steeper than pavement subject to minimum 3.0%.",
                 "values": {"bituminous": 2.5, "concrete": 2.0, "earthen_min": 3.0}, "verified_from": "IRC:SP:87-2019 Cl. 2.8 (p.12)"},
    "SP84-2.9.3": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.9.3", "title": "Superelevation",
                   "text": "Superelevation limited to 7% if radius is less than desirable minimum; limited to 5% if radius exceeds desirable minimum, and in urban sections / major junctions.",
                   "values": {"e_max": 7.0, "e_max_above_desirable": 5.0}, "verified_from": "IRC:SP:87-2019 Cl. 2.9.3 (p.12)"},
    "SP84-T2.6": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.9.4, Table 2.6", "title": "Radii of horizontal curves",
                  "text": "Plain & rolling: desirable minimum 400 m, absolute minimum 250 m. Mountainous & steep: 150 m / 75 m. Radius shall not be less than desirable minimum except for sections indicated in Schedule B, where it shall not be less than absolute minimum.",
                  "values": {"plain_desirable": 400, "plain_absolute": 250, "hilly_desirable": 150, "hilly_absolute": 75},
                  "verified_from": "IRC:SP:87-2019 Table 2.6 (p.12)"},
    "SP84-T2.7": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.9.5, Table 2.7", "title": "Safe sight distance",
                  "text": "100 km/h: SSD 180 m, desirable minimum (ISD) 360 m. 80 km/h: SSD 130 m, ISD 260 m. Vertical design at VUP/LVUP/ROB/bridges to use ISD.",
                  "values": {"100": {"ssd": 180, "isd": 360}, "80": {"ssd": 130, "isd": 260}, "60": {"ssd": 90, "isd": 180}},
                  "verified_from": "IRC:SP:87-2019 Table 2.7 (p.13)"},
    "SP84-T2.8": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.9.6.2, Table 2.8", "title": "Gradients",
                  "text": "Plain & rolling: ruling 2.5%, limiting 3.3%. Mountainous 5.0/6.0%; steep 6.0/7.0%. Limiting gradient only in difficult situations and for short lengths.",
                  "values": {"plain_ruling": 2.5, "plain_limiting": 3.3}, "verified_from": "IRC:SP:87-2019 Table 2.8 (p.13)"},
    "SP84-2.10.2": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.10.2", "title": "Clearances at underpasses",
                    "text": "Minimum vertical / horizontal clearance: VUP 5.5 m / 20.0 m; LVUP 4.0 m / 12.0 m; SVUP 4.0 m / 7.0 m.",
                    "values": {"VUP": [5.5, 20.0], "LVUP": [4.0, 12.0], "SVUP": [4.0, 7.0]},
                    "verified_from": "IRC:SP:87-2019 Cl. 2.10.2 (p.14); Schedule B Cl. 2.6.2"},
    "SP84-T2.5": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.7, Table 2.5", "title": "Extra width on curves",
                  "text": "Each carriageway: radius 75–100 m extra width 0.9 m; 101–300 m extra width 0.6 m.",
                  "values": {"75-100": 0.9, "101-300": 0.6}, "verified_from": "IRC:SP:87-2019 Table 2.5 (p.12)"},
    "SP84-2.9.2": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.9.2", "title": "Transition curves",
                   "text": "All horizontal curves shall consist of a circular portion flanked by spiral transitions at both ends.",
                   "verified_from": "IRC:SP:87-2019 Cl. 2.9.2 (p.12)"},
    "SP84-5.4.1": {"code": "IRC:SP:84-2019", "clause": "Cl. 5.4.1", "title": "Flexible pavement design period",
                   "text": "Flexible pavement: minimum design period 15 years subject to design traffic not less than 20 msa; stage construction not permitted. Rigid pavement: minimum 30 years.",
                   "values": {"flex_years": 15, "min_msa": 20, "rigid_years": 30}, "verified_from": "IRC:SP:87-2019 Cl. 5.4.1–5.4.2"},
    # ---- IRC:SP:99-2013 (Manual of Specifications and Standards for Expressways), Section 2, read from the code text
    "SP99-T2.1": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.2.1, Table 2.1", "title": "Design speed of expressways",
                  "text": "Plain terrain (cross slope less than 10 percent): 120 km/h. Rolling (10 to 25 percent): 100 km/h. Short hilly stretches where rolling standards are not expedient: 80 km/h, with speed limit signs (Cl. 2.2.2).",
                  "values": {"plain": 120, "rolling": 100, "hilly_stretch": 80}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Table 2.1, p. 10"},
    "SP99-2.4": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.4", "title": "Lane width of expressways",
                 "text": "The standard lane width of the Project Expressway shall be 3.75 m, with at least two lanes in each direction.",
                 "values": {"lane": 3.75}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Cl. 2.4, p. 11"},
    "SP99-T2.3": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.5.1, Table 2.3", "title": "Width of median of expressways",
                  "text": "Depressed median: minimum 12.0 m, desirable 15.0 m. Flush median: 4.5 m. Flush median accommodating a structure or pier: 8.0 m. A 0.75 m edge strip of a depressed median is paved (Cl. 2.5.3).",
                  "values": {"depressed_min": 12.0, "depressed_desirable": 15.0, "flush": 4.5, "flush_pier": 8.0}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Table 2.3, p. 11"},
    "SP99-2.6": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.6.1", "title": "Shoulders of expressways",
                 "text": "The outer shoulder shall be 3 m wide paved plus 2 m wide earthen.",
                 "values": {"paved": 3.0, "earthen": 2.0}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Cl. 2.6.1, p. 12"},
    "SP99-T2.5": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.9.2.3, Table 2.5", "title": "Minimum radii of horizontal curves on expressways",
                  "text": "120 km/h: absolute minimum 670 m, desirable minimum 1000 m. 100 km/h: 440 m / 700 m. 80 km/h: 260 m / 400 m. Radius not less than the desirable minimum, except for sections named in Schedule B, where not less than the absolute minimum.",
                  "values": {"120": [670, 1000], "100": [440, 700], "80": [260, 400]}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Table 2.5, p. 13"},
    "SP99-T2.9": {"code": "IRC:SP:99-2013", "clause": "Cl. 2.9.4.2, Table 2.9", "title": "Gradients on expressways",
                  "text": "Plain terrain: ruling 2.5 percent, limiting 3 percent. Rolling: ruling 3 percent, limiting 4 percent. Limiting gradients only in very difficult situations and for short lengths.",
                  "values": {"plain_ruling": 2.5, "plain_limiting": 3.0, "rolling_ruling": 3.0, "rolling_limiting": 4.0}, "verified_from": "IRC:SP:99-2013 full text (law.resource.org, Public.Resource.Org), Table 2.9, p. 14"},
    "SP23": {"code": "IRC:SP:23", "clause": "Vertical curve K-values", "title": "Vertical curves for highways",
             "text": "Minimum K for summit curves based on SSD / ISD and for valley curves on headlight sight distance (HSD); design speed 100 km/h: K(SSD)=73.6, K(ISD)=135, K(HSD)=41.5; 80 km/h: 38.4 / 70.4 / 27.9.",
             "values": {"100": {"ssd": 73.6, "isd": 135, "hsd": 41.5}, "80": {"ssd": 38.4, "isd": 70.4, "hsd": 27.9}},
             "verified_from": "DPR Curve Report 'K Values' sheet (IRC:SP:23 table as adopted by the consultant)"},
    "IRC73-R": {"code": "IRC:73 / IRC:38", "clause": "Minimum radius equation", "title": "Radius for design speed",
                "text": "R = V² / (127 (e + f)), with e ≤ 0.07 and design lateral friction f = 0.15.",
                "values": {"f": 0.15}, "verified_from": "IRC:73-1980 (standard geometric relation)"},
    "IRC5-101": {"code": "IRC:5-2015", "clause": "Cl. 101 (Definitions)", "title": "Classification of bridges and culverts",
                 "text": "Bridge: total length above 6 m. Culvert: total length up to 6 m. Minor bridge: total length up to 60 m. Major bridge: total length above 60 m.",
                 "values": {"culvert_max": 6.0, "minor_max": 60.0}, "verified_from": "IRC:5-2015 Cl. 101 definitions; IRC:SP:82-2008"},
    "SP84-7.3": {"code": "IRC:SP:84-2019", "clause": "Cl. 7.3", "title": "Width of structures",
                 "text": "Overall width of culverts equal to roadway width of approaches; new bridges and widened structures to full proposed cross-section.",
                 "verified_from": "Schedule B Cl. 7.2.1 / 7.2.5 quoting IRC:SP:84-2019 Cl. 7.3"},
    "SP84-2.17": {"code": "IRC:SP:84-2019", "clause": "Cl. 2.17", "title": "Typical cross-sections",
                  "text": "Typical cross sections for the project highway shall be developed for each section type and specified chainage-wise in Schedule B.",
                  "verified_from": "Schedule B Cl. 2.10"},
    # ---- Contract-internal provisions (Schedules) used as binding requirements
    "SCH-B-5.3.1": {"code": "Schedule B (Contract)", "clause": "Cl. 5.3.1", "title": "Minimum crust thickness — main carriageway",
                    "text": "The project's own Schedule B fixes the least thickness of each pavement layer, flexible and rigid. The design may be thicker, not thinner.",
                    "verified_from": "The Schedule B of the DPR under review"},
    "SCH-B-5.2": {"code": "Schedule B (Contract)", "clause": "Cl. 5.2.1–5.2.2", "title": "Pavement design inputs",
                  "text": "The project's own Schedule B fixes the design life, the range of subgrade CBR and the least design traffic.",
                  "verified_from": "The Schedule B of the DPR under review"},
    "SCH-B-2.3": {"code": "Schedule B (Contract)", "clause": "Cl. 2.3.1", "title": "Declared geometric deficiencies",
                  "text": "Stretches where improvement to prescribed standards is not possible are listed with the reduced design speed (≥ 80 km/h).",
                  "verified_from": "The Schedule B of the DPR under review"},
    "SCH-B-2.8": {"code": "Schedule B (Contract)", "clause": "Cl. 2.8", "title": "Service / slip / connecting roads",
                  "text": "Service, slip and connecting roads at the locations and lengths specified (± 5% without Change of Scope); paved width as per TCS.",
                  "verified_from": "The Schedule B of the DPR under review"},
    "SCH-CONSIST": {"code": "Model Concession / EPC Agreement", "clause": "Schedules A–D, Annexures", "title": "Internal consistency of contract schedules",
                    "text": "Schedules A, B, C, D and their annexures together define the scope; quantities, chainages and structure particulars must agree across schedules, drawings and the DPR, else they become sources of Change-of-Scope claims and disputes.",
                    "verified_from": "Schedule B Cl. 1 (provisions treated as minimum requirement)"},
    "NHAI-COST": {"code": "NHAI / MoRTH cost-estimate norms", "clause": "Abstract of cost (TPC build-up)", "title": "Cost build-up arithmetic",
                  "text": "Civil cost + 1% labour cess + utility shifting = (A); GST @18% on (A); IC & pre-operative 1% of (A); financing 1.5% on debt (70% of (A)); centages (contingency 1%, escalation 2.5% p.a., supervision 1%, O&M 2.5% with GST); pre-construction (forest, LA, environment). Labels must match the arithmetic actually used.",
                  "verified_from": "The cost abstract of the DPR under review (bases stated in its line items)"},
    "MORTH-CIRC-SR": {"code": "MoRTH Circular", "clause": "RW/NH-33044/33/2025-S&R(P&B) dt. 03.11.2025", "title": "Pavement type for service & slip roads",
                      "text": "Service roads / slip roads to be rigid pavement designed per circular criteria.",
                      "verified_from": "Schedule B Cl. 5.2.3 / Schedule D circular list item 13"},
    "IS1893-Z": {"code": "IS 1893 (Part 1)", "clause": "Cl. 6.4.2, Table 2", "title": "Zone factor Z for each seismic zone",
                 "text": "Each seismic zone has one zone factor: Zone II 0.10, Zone III 0.16, Zone IV 0.24, Zone V 0.36. Bridge design states the zone and uses its factor.",
                 "values": {"II": 0.10, "III": 0.16, "IV": 0.24, "V": 0.36},
                 "verified_from": "IS 1893 (Part 1):2002 full text (law.resource.org, Public.Resource.Org), Table 2 'Zone Factor, Z' (Cl. 6.4.2), PDF p. 20. "
                                  "The 2016 edition keeps the same factors (Table 3, Cl. 6.4.2); confirm against the edition the DPR adopts."},
    "DATA-INTEGRITY": {"code": "Good Industry Practice", "clause": "Traceable computation", "title": "Workbook integrity",
                       "text": "Estimates must be reproducible: broken references (#REF!, #N/A, #VALUE!) and content copied from other projects invalidate traceability of quantities and rates.",
                       "verified_from": "Problem statement: traceability of DPR appraisal"},
}


def cite(cid: str) -> dict:
    """the clause as a finding cites it: the latest recorded version of its wording, and which version that is"""
    c = CODES.get(cid, {})
    v = None
    if cid in CODES:
        from ..clause_versions import current
        v = current(cid)
    if v:
        c = {**c, **v["record"]}
    return {"id": cid, "code": c.get("code"), "clause": c.get("clause"), "title": c.get("title"), "text": c.get("text"),
            "version": v["version"] if v else 1}
