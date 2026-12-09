"""Train the drawing layout model on the synthetic corridors and write the report.

    python scripts/train_layout.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import layout_model  # noqa: E402
from app.main import list_corridors  # noqa: E402
from app.twin.model import is_synthetic  # noqa: E402

cids = [c["id"] for c in list_corridors() if is_synthetic(c["id"]) and "-" not in c["id"]]
rep = layout_model.train(cids)
print(json.dumps({k: v for k, v in rep.items() if k not in ("classes", "corridors")}, indent=1))
for c, v in rep["classes"].items():
    print(f"{c:12s} n={v['n']:5d}  P={v['precision']:.3f}  R={v['recall']:.3f}  F1={v['f1']:.3f}")
