# Installing PRAMAAN on a server with no internet (NIC / on-premises)

PRAMAAN needs no internet once installed. Build and collect everything on a connected machine, carry it across on approved media, and load it on the closed server. The confidential DPR is copied only to the closed server and never to the connected one.

## What you need on the closed server

- Linux x86-64 (or arm64) with Docker Engine 24+ and the Compose plugin
- 4 CPU cores and 8 GB RAM; 16 GB if the local language model runs on the same box
- 15 GB of disk: about 3 GB for images, 5 GB for the language model, the rest for DPRs and reviews

## 1. On the connected machine: build and save the images

```bash
git clone https://github.com/Rishit1105/NHAI.git && cd NHAI
docker compose build                                       # backend with Tesseract OCR, and the web server
docker pull ollama/ollama:latest                           # only if the local language model is wanted
docker save nhai-backend nhai-web ollama/ollama:latest | gzip > pramaan-images.tar.gz
```

Build for the closed server's processor. If it differs from the build machine's, add `--platform linux/amd64` (or `linux/arm64`) to the build.

## 2. On the connected machine: fetch the models

The language model (Apache-2.0), only if Sahayak's free-form answers and the observation writer are wanted:

```bash
docker run -d --name ol -v ollama-export:/root/.ollama ollama/ollama
docker exec ol ollama pull qwen2.5:7b
docker exec ol ollama pull nomic-embed-text
docker run --rm -v ollama-export:/from -v "$PWD":/to alpine tar czf /to/ollama-models.tar.gz -C /from .
docker rm -f ol
```

The speech model for voice questions (MIT), only if voice is wanted:

```bash
python -c "from huggingface_hub import snapshot_download as s; s('Systran/faster-whisper-base', local_dir='backend/data/models/whisper-base')"
```

The drawing layout model and the document classifier are trained from the synthetic DPRs, so they need no download. Run `python backend/scripts/train_layout.py` once if `backend/data/models/layout.pkl` is missing.

Map imagery is fetched live from tile servers and is not available offline. The twin still draws the road, terrain and structures without it.

## 3. Carry across

Copy these to the closed server:

- `pramaan-images.tar.gz`
- `ollama-models.tar.gz`, if fetched
- the repository folder, including `backend/data/` with the synthetic DPRs, the OSM screens and `models/`

Check the files' SHA-256 checksums on both sides.

## 4. On the closed server

```bash
gunzip -c pramaan-images.tar.gz | docker load
cd NHAI
mkdir -p dpr-samples                                       # put the DPR packages here; mounted read-only
docker compose up -d                                       # app at http://127.0.0.1:8080
```

With the language model:

```bash
docker volume create nhai_ollama
docker run --rm -v nhai_ollama:/to -v "$PWD":/from alpine tar xzf /from/ollama-models.tar.gz -C /to
docker compose --profile ai up -d
```

`docker compose up` does not rebuild when the images are already loaded. Never add `--build` on the closed server: it would try to reach the package mirrors.

## 5. Check it

- `curl http://127.0.0.1:8080/api/health` returns `{"ok": true, ...}`.
- The sidebar badge reads **Data never leaves this machine**. It is green only when `PRAMAAN_OFFLINE=1` (the default in `docker-compose.yml`) is in force and the language model is local; `/api/privacy` shows the checks behind it.
- Open **Accuracy** and **Submission**: both should show figures without errors.

## 6. Users and access

The app is published on `127.0.0.1` only. To serve the office network, change the `web` service's port to `"<server-ip>:8080:80"` and put the server behind the office's TLS proxy. Create each officer's account inside the backend container with `docker compose exec backend python scripts/users.py add NAME ROLE` (ROLE is viewer, officer or admin; it asks for the password). Sign-in turns on as soon as one user exists.

## Updating

Repeat steps 1 and 3 with the new version, then `docker compose up -d` on the closed server. Reviews, decisions and the audit log live in `backend/data/` and are kept.
