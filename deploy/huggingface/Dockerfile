# PRAMAAN on a Hugging Face Space (Docker SDK, free CPU basic). Synthetic DPRs only; offline mode on.
FROM node:22-alpine AS web
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
ENV VITE_DEFAULT_CORRIDOR=nh66
RUN npm run build

FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 tesseract-ocr && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
WORKDIR /home/user/app/backend
COPY --chown=user backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=user backend/app ./app
COPY --chown=user backend/scripts ./scripts
COPY --chown=user backend/data/corridors ./data/corridors
COPY --chown=user --from=web /app/dist /home/user/web
USER user
ENV PYTHONUNBUFFERED=1 PRAMAAN_OFFLINE=1 PRAMAAN_HOSTED=1 PRAMAAN_STATIC=/home/user/web PORT=7860
# generate the synthetic DPRs and review them once at build time, so the first visitor does not wait
RUN python -c "from app import db; db.init(); \
from app.twin.model import list_corridors, has_dpr; from app.main import current_review; \
ids = [c['id'] for c in list_corridors() if has_dpr(c['id'])]; [current_review(i) for i in ids]; print('reviewed', ids)"
EXPOSE 7860
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port 7860 --proxy-headers --forwarded-allow-ips='*'"]
