# Scale test

Run 2026-12-09 10:07 on Darwin arm64, 8 logical CPUs, Python 3.12.13, with `backend/scripts/scale_test.py`.

Each run reviews **18 synthetic DPR packages** (9 corridors and their revisions, 1,154 pages in all) from their files, with no cached results, one worker process per DPR at a time.

| Workers | Wall time | DPRs a minute | Pages a second | Speed-up | Efficiency |
|---:|---:|---:|---:|---:|---:|
| 1 | 90.5 s | 11.9 | 12.7 | 1.0× | 100% |
| 2 | 48.1 s | 22.4 | 24.0 | 1.88× | 94% |
| 4 | 38.7 s | 27.9 | 29.8 | 2.34× | 58% |
| 7 | 25.3 s | 42.7 | 45.6 | 3.58× | 51% |

One DPR takes about 5.0 s of CPU. At the best setting (7 workers) this machine reviews 42.7 DPRs a minute, about 2,562 an hour.

Limits: the synthetic packages are about 100 pages each, far shorter than a real DPR of several thousand pages, and their PDFs are text, not scans. Time grows roughly with pages, and scanned sheets also need OCR. A Docker image build was running on the same machine during this test, so these figures are a floor. Speed-up below the number of workers also comes from start-up cost per process and from cores the operating system shares with other work.
