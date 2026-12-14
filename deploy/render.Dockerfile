# PRAMAAN on Render (free web service, Docker runtime). Public copy: synthetic DPRs only, offline mode on.
# The code is cloned from the public GitHub repository, which never holds the NHAI sample (dpr-samples/ and every cache
# derived from it are git-ignored), so nothing confidential can enter the image.
ARG REPO=https://github.com/Rishit1105/NHAI.git
ARG REF=main

FROM alpine/git:latest AS src
ARG REPO
ARG REF
# Render passes its environment to the build: a new commit changes this value, so the clone below is never a stale cache hit
ARG RENDER_GIT_COMMIT=unknown
RUN echo "commit $RENDER_GIT_COMMIT" && git clone --depth 1 --branch "$REF" "$REPO" /src && rm -f /src/backend/data/corridors/nh753b.json

FROM node:22-alpine AS web
WORKDIR /app
COPY --from=src /src/frontend ./
RUN npm ci && VITE_DEFAULT_CORRIDOR=nh66 npm run build

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 tesseract-ocr && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY --from=src /src/backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=src /src/backend/app ./app
COPY --from=src /src/backend/scripts ./scripts
COPY --from=src /src/backend/data/corridors ./data/corridors
COPY --from=web /app/dist /app/web
ENV PYTHONUNBUFFERED=1 PRAMAAN_OFFLINE=1 PRAMAAN_HOSTED=1 PRAMAAN_STATIC=/app/web
# Render's free instance has 0.1 CPU: generate and review the synthetic DPRs here, at build time (peak 351 MB measured)
RUN python -c "from app import db; db.init(); \
from app.twin.model import list_corridors, has_dpr; from app.main import current_review; \
ids = [c['id'] for c in list_corridors() if has_dpr(c['id'])]; [current_review(i) for i in ids]; print('reviewed', ids)"
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --proxy-headers --forwarded-allow-ips='*'"]
