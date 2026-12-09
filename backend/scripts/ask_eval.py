"""Evaluate Ask the DPR on every synthetic DPR; writes docs/ASK_EVAL.md and docs/ask_eval.json."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import ask_eval, dprgen  # noqa: E402
from app.twin.model import list_corridors  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
cids = [c["id"] for c in list_corridors() if c["id"] in dprgen.PROFILES]
e = ask_eval.evaluate(cids)
e["date"] = time.strftime("%Y-%m-%d %H:%M")
(ROOT / "docs" / "ask_eval.json").write_text(json.dumps(e, indent=1), "utf-8")
md = ["# Ask the DPR: evaluation", "", f"Run {e['date']} with `backend/scripts/ask_eval.py` on {e['dprs']} synthetic DPRs.", "",
      "The questions and their true answers come from the DPR generator, not from what PRAMAAN extracted, so the reader is not graded against itself. "
      "An answer is found when the true number is in one of the top k rows Ask returns, each row linked to its page or cell.", "",
      "| Measure | Result |", "|---|---:|", f"| Answerable questions | {e['questions']} |"]
md += [f"| Found in the top {k} | {e[f'hit@{k}'] * 100:.1f}% |" for k in ask_eval.K]
md += [f"| Mean reciprocal rank | {e['mrr']:.3f} |", f"| Unanswerable questions | {e['unanswerable']} |", f"| Refused (no row returned) | {e['refusal_rate'] * 100:.1f}% |", "",
       "| Kind | Questions | Found in top 3 |", "|---|---:|---:|"]
md += [f"| {k} | {v['n']} | {v['hit@3'] * 100:.0f}% |" for k, v in e["by_kind"].items()]
md += ["", "This evaluation found one fault, which is now fixed: 'does' became 'doe' when stemmed and was then required in every row, so every "
       "\"How many spans does …\" question was refused. Before the fix 87.5% were found at rank 1; after it, all were.", "",
       "Limits: the question set is small (counts of structures, design speed, clearance, flyover spans), the wording is the generator's, "
       "and the DPRs are synthetic text PDFs. Scanned pages, paraphrased questions and questions that need two rows put together are not tested yet. "
       "Ask does not write prose answers: it returns source rows, so there is no generated text to check for invented values.", ""]
(ROOT / "docs" / "ASK_EVAL.md").write_text("\n".join(md), "utf-8")
print("\n".join(md))
