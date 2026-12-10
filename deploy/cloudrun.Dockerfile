# PRAMAAN as one container for Google Cloud Run: the backend serves the built frontend on $PORT.
# A public copy: synthetic DPRs only. The NHAI sample and everything derived from it stay out (see cloudrun.Dockerfile.dockerignore).
#
#   docker build -f deploy/cloudrun.Dockerfile -t pramaan .
#   docker run -p 8080:8080 pramaan          → http://localhost:8080

FROM node:22-alpine AS web
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
ARG DEFAULT_CORRIDOR=nh66
ENV VITE_DEFAULT_CORRIDOR=$DEFAULT_CORRIDOR
RUN npm run build

FROM python:3.12-slim-bookworm
# libgomp for XGBoost
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/scripts ./scripts
COPY backend/data/corridors ./data/corridors
COPY --from=web /app/dist /app/web
ENV PYTHONUNBUFFERED=1 PRAMAAN_OFFLINE=1 PRAMAAN_HOSTED=1 PRAMAAN_STATIC=/app/web PORT=8080
# generate the synthetic DPRs and review them once at build time, so the first visitor does not wait for it
RUN python -c "from app import db; db.init(); \
from app.twin.model import list_corridors, has_dpr; from app.main import current_review; \
ids = [c['id'] for c in list_corridors() if has_dpr(c['id'])]; [current_review(i) for i in ids]; print('reviewed', ids)"
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
