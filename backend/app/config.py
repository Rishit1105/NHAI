"""Central configuration for PRAMAAN backend."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # .../NHAI
BACKEND = ROOT / "backend"
DATA = BACKEND / "data"
CACHE = DATA / "cache"
UPLOADS = DATA / "uploads"
DB_PATH = DATA / "pramaan.db"

# Official NHAI Hackathon sample DPR (NH-753B). Not redistributed.
SAMPLES = ROOT / "dpr-samples" / "extracted"

for p in (DATA, CACHE, UPLOADS):
    p.mkdir(parents=True, exist_ok=True)

# Canonical document roles understood by the pipeline
DOC_ROLES = {
    "schedule_a": "Schedule A — Site of the Project",
    "schedule_b": "Schedule B — Development of the Project",
    "schedule_c": "Schedule C — Project Facilities",
    "schedule_d": "Schedule D — Specifications & Standards",
    "tcs_schedule": "Typical Cross Section Schedule",
    "gad_drawings": "General Arrangement Drawings (GAD)",
    "tcs_drawings": "Typical Cross Section Drawings",
    "dpr_main": "DPR Main Report",
    "pavement_report": "Pavement Design Report",
    "traffic_report": "Traffic Survey Report",
    "cost_estimate": "Cost Estimate / BOQ Workbook",
    "curve_report": "Horizontal & Vertical Curve Reports",
    "alignment_kml": "Design Alignment (KML/KMZ)",
    "patsc_ppt": "PATSC Presentation",
    "furniture_drawings": "Road Furniture Drawings",
    "plan_profile": "Plan and Profile Drawings",
    "unknown": "Unclassified document",
}
