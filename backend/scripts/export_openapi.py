"""Writes PRAMAAN's OpenAPI description to docs/openapi.json, from the running code, for clients and for the typed TS client.

    python backend/scripts/export_openapi.py      then   npm --prefix frontend run gen:api
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402

spec = app.openapi()
spec["info"].update({"title": "PRAMAAN API", "description": "DPR appraisal and corridor digital twins. Every route runs on this machine."})
(ROOT / "docs" / "openapi.json").write_text(json.dumps(spec, indent=1, sort_keys=True) + "\n")
print(f"{len(spec['paths'])} paths written to docs/openapi.json")
