# Ask the DPR: evaluation

Run 2026-12-09 10:14 with `backend/scripts/ask_eval.py` on 9 synthetic DPRs.

The questions and their true answers come from the DPR generator, not from what PRAMAAN extracted, so the reader is not graded against itself. An answer is found when the true number is in one of the top k rows Ask returns, each row linked to its page or cell.

| Measure | Result |
|---|---:|
| Answerable questions | 72 |
| Found in the top 1 | 100.0% |
| Found in the top 3 | 100.0% |
| Found in the top 5 | 100.0% |
| Mean reciprocal rank | 1.000 |
| Unanswerable questions | 45 |
| Refused (no row returned) | 100.0% |

| Kind | Questions | Found in top 3 |
|---|---:|---:|
| count | 45 | 100% |
| value | 27 | 100% |

This evaluation found one fault, which is now fixed: 'does' became 'doe' when stemmed and was then required in every row, so every "How many spans does …" question was refused. Before the fix 87.5% were found at rank 1; after it, all were.

Limits: the question set is small (counts of structures, design speed, clearance, flyover spans), the wording is the generator's, and the DPRs are synthetic text PDFs. Scanned pages, paraphrased questions and questions that need two rows put together are not tested yet. Ask does not write prose answers: it returns source rows, so there is no generated text to check for invented values.
