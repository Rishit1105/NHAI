# PRAMAAN: adoption plan for NHAI

How NHAI can run PRAMAAN on the servers, systems and routines it already has. No new cloud account, licence or vendor is needed. Every figure here was measured on 13 Dec 2026 unless it says *estimate*.

## 1. Where it fits in today's work

| NHAI today | What PRAMAAN uses or gives back | Built and tested |
|---|---|---|
| The consultant's DPR arrives as files: on a share, by eOffice or by e-mail | A **watched inbox folder**, which can be a mounted office share. Each project gets a folder and each submission a sub-folder. A package is taken once its files stop changing, reviewed, and compared with the project's last submission. Nothing in the inbox is moved or deleted. | `/intake`; `tests/test_intake.py` |
| An officer uploads by hand | Drag-and-drop upload with live progress | `/upload` |
| The consultant resubmits after comments | The resubmission is **compared automatically**: findings fixed, still open, and new, plus a compliance sheet to send back | `/revisions`, `/intake` |
| Regional offices and PIUs | Office and PIU on every DPR (`project.json` in the inbox, or set in the app); the workload board filters by office | `/workload` |
| eOffice note file | A bilingual observation memo as Word, and a file export in eOffice's shape | `/observations` export; `interop.py` |
| NHAI Datalake / PMIS | **PostgreSQL script** of the warehouse (re-loadable each night); file exports; the `pramaan.observation.v1` JSON schema | `/api/warehouse/postgres.sql`; `tests/test_postgres_export.py` (loads into a real PostgreSQL 17, twice) |
| Power BI | Live **OData feed** (`/odata/`) and a CSV + Power Query package | `docs/powerbi/README.md` |
| PM Gati Shakti, Bhoomi Rashi | File exports of the alignment, structures and land figures | `interop.py` |
| Office sign-in | Local users with three roles (viewer, officer, admin), or **single sign-on** through any OpenID Connect server the office runs. Off by default. Whether NIC's own sign-on (Parichay) offers OpenID Connect to this kind of application must be confirmed with NIC. | `oidc.py`; `tests/test_webhooks_oidc.py` |
| Other office systems wanting to know when a review ends | **Webhooks** to addresses on the office network only, signed, carrying IDs and counts but no DPR text. Off by default. | `webhooks.py` |
| NIC monitoring | **Prometheus metrics** at `/metrics`: jobs, decisions, intake, audit-chain state, backup age, free disk. nginx serves them to private addresses only. | `ops.py`; `tests/test_ops.py` |
| Backups | **Nightly backup** to a disk or share the office controls; the last 14 are kept. Restore checks every file's SHA-256 and the audit chain, and keeps the state it replaces. | `backend/scripts/backup.py`; `tests/test_ops.py` |
| Audit | Every decision, upload, intake, backup and restore goes in a hash-chained log that shows the first changed row | `/audit` |
| Servers without internet | `PRAMAAN_OFFLINE=1` blocks every outbound connection. An air-gapped install guide covers carrying images in on a disk. | `docs/INSTALL_AIRGAPPED.md` |

## 2. Server sizing (measured)

Measured on one Apple M-series laptop (8 cores, 8 GB), one process reviewing one DPR, all text PDFs:

| DPR | Pages | Time | Peak memory |
|---|---:|---:|---:|
| Synthetic NH-275 | 95 | 10.7 s | 309 MB |
| A real DPR package (confidential, not named) | 650 | 71.9 s | 747 MB |

Scale test (`docs/SCALE_TEST.md`): 18 DPRs at once on 7 worker processes ran **3.58× faster** than one process.

What that means for a server (*estimates*, scaled linearly from the figures above):

| Server | Parallel reviews | 650-page DPRs an hour | 3,000-page DPR |
|---|---:|---:|---:|
| 4 cores, 8 GB (a basic NIC virtual machine) | 3 | about 120 | about 6 min |
| 8 cores, 16 GB | 6 | about 180 | about 6 min |
| 16 cores, 32 GB | 12 | about 300 or more | about 6 min |

- A single DPR runs in one process, so more cores make the queue faster, not one review.
- Scanned sheets add OCR time.
- No GPU is needed. The optional local language model (Ollama, `qwen2.5:7b`) wants 8 GB more memory, or a GPU, to write fluent text. Without it, findings keep their fixed-rule wording.
- Storage: the database is small (232 KB here). Space goes on received packages and their reviews (40 MB for this machine's uploads). Allow a few GB per thousand DPRs.

## 3. Rollout

| Phase | Scope | How long | Exit check (all visible in the app) |
|---|---|---|---|
| 0. Install | One virtual machine at the NIC data centre or a regional office. `docker compose up`, offline mode on, backups to an office share, inbox pointed at a share. | 1 week | Health, metrics and a backup restore drill pass |
| 1. Shadow pilot | One regional office. Officers review as usual; PRAMAAN runs beside them on the same DPRs. Officers accept or reject its findings. | 2–3 months | Precision from officers' decisions (`/accuracy`) at least 80% for Critical and Major; no missed finding the officer rates Critical |
| 2. Assisted review | The same office uses PRAMAAN's findings as the first draft of its comments. Resubmissions come back through the inbox. | 3 months | Review time per DPR compared with phase 1 (workload board); consultants' compliance sheets used |
| 3. More offices | Regional offices added one by one on the same server, or one server per zone. Rule packs tuned per office where codes differ. | Ongoing | Same checks per office (office filter on the workload board) |

Nothing changes the officer's authority. Every finding stays "pending officer review" until an officer decides.

## 4. Keeping it running

| Task | Who | How often | How, without new code |
|---|---|---|---|
| A new IRC edition or MoRTH circular | Codes cell | When issued | Upload the circular on `/codes`; PRAMAAN shows which findings change. Clause versions are kept with the date verified. |
| An office-specific check | Officer with admin role | As needed | Write a YAML rule pack (`/rules`); no programming |
| Grading of findings | Officers | Daily, as they work | Their accept, reject and re-grade decisions feed severity calibration |
| Backups | IT | Nightly, automatic | `PRAMAAN_BACKUP_DIR`; a quarterly restore drill with `backup.py check` and `restore` |
| Watching | NIC monitoring | Always | `/metrics` |
| Updates | IT | Quarterly | New images carried in, `docker compose up -d`; reviews are re-run automatically when the build changes |

## 5. Why it lasts

- **No running cost beyond the server.** Every library, model and dataset is free and openly licensed (`THIRD_PARTY_LICENSES.md`, `docs/DATA_SOURCES.md`). There are no per-user licences and no cloud subscription.
- **No lock-in.**
  - Data leaves in open formats: PostgreSQL, CSV, JSON (with its schema), OData and Word.
  - The code is plain Python and TypeScript.
  - The API is described in OpenAPI (`docs/openapi.json`, 126 paths).
- **Rules are data.** Thresholds and clauses live in the clause register and rule packs, so engineers can change them.
- **It learns from the officers,** not from the internet. Their decisions grade severity and measure precision per rule.
- **Confidential by design.** DPR text never leaves the server; the badge checks the real configuration.
- **Tested.** The backend's automated tests cover rules, extraction, the audit chain, intake, export, backup and restore.

## 6. Honest limits

- All accuracy figures except the mutation test on the real sample come from DPRs PRAMAAN generated. Phase 1 exists to measure precision on NHAI's real DPRs.
- The throughput figures for larger servers are estimates from one machine. The scale-test script (`backend/scripts/scale_test.py`) should be run on the chosen server.
- Single sign-on was tested against a mock OpenID Connect server, not NIC's.
- The database is SQLite in one container. It is enough for one office's volume and is backed up nightly; a shared PostgreSQL database for many offices writing at once is future work. The warehouse already exports to PostgreSQL.
