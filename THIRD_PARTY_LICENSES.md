# Third-party licences

What PRAMAAN is built with, checked on 8 December 2026 against each package's own metadata unless noted. Nothing here is paid for.

## Needs attention

| Item | Licence | What it means |
|---|---|---|
| **PyMuPDF** | AGPL-3.0, or a paid licence from Artifex | It reads every PDF, so it is not optional. Publishing PRAMAAN's source under an AGPL-compatible licence satisfies it. A closed deployment would need Artifex's licence or another PDF library. |
| **React Bits** (`CountUp`) | MIT + Commons Clause | Free to use in a product. The component may not be resold. |
| **qwen2.5:3b** | Qwen Research licence | Not used. The app picks 7b or 1.5b, which are Apache-2.0. |

## Backend

| Package | Licence |
|---|---|
| FastAPI, Pydantic, openpyxl, RapidFuzz, pytest | MIT |
| Starlette, Uvicorn, pypdf, pandas, scikit-learn, NumPy, SciPy | BSD-3-Clause (NumPy and SciPy include parts under other permissive licences) |
| python-multipart, requests, XGBoost | Apache-2.0 |
| Pillow | MIT-CMU |
| PyMuPDF | AGPL-3.0 (see above) |
| Tesseract (optional, run as a separate program) | Apache-2.0 |
| faster-whisper, CTranslate2 (voice input, optional) | MIT |
| PyAV (decodes recordings) | BSD-3-Clause |
| python-docx (the memo as a Word file) | MIT |
| pandoc (builds the submission PDFs on the developer's machine; not shipped) | GPL-2.0-or-later |
| Whisper "base" weights, CTranslate2 conversion `Systran/faster-whisper-base` (in `backend/data/models/whisper-base`, not in the repo) | MIT |

## Container images, pulled by `docker compose` and not in this repository

| Image | Licence |
|---|---|
| `python:3.12-bookworm` (Debian 12) | Python: PSF-2.0; Debian packages under their own free licences |
| `node:22-alpine` (build stage only) | Node.js: MIT |
| `nginx:1.27-alpine` | BSD-2-Clause |
| `ollama/ollama` (optional, `--profile ai`) | MIT |

## Frontend

| Package | Licence |
|---|---|
| React, React Router, three.js, React Three Fiber, drei, react-postprocessing, Motion, Zustand, clsx, Hugeicons (free set), Tailwind CSS, Vite, oxlint, type packages | MIT |
| lucide-react | ISC |
| postprocessing | Zlib |
| TypeScript | Apache-2.0 |
| React Bits (`CountUp`) | MIT + Commons Clause (see above) |

## Models, run locally by Ollama and not in this repository

| Model | Licence |
|---|---|
| Qwen2.5 7B and 1.5B, Qwen2.5-Coder 1.5B | Apache-2.0 |
| nomic-embed-text | Apache-2.0 |
| XGBoost overrun models (`backend/app/ml/models`) | Trained by this project on MoSPI reports |

## Fonts and textures

| Asset | Licence |
|---|---|
| Public Sans, JetBrains Mono | SIL Open Font Licence 1.1 |
| Poly Haven textures | CC0 (listed in `frontend/public/assets/CREDITS.md`) |
