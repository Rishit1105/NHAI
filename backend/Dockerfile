# The full Debian image already carries libgomp (for XGBoost), so the default build needs no apt download.
FROM python:3.12-bookworm
# Tesseract reads scanned drawing sheets. Without it PRAMAAN skips OCR and says so on the Drawings page.
# Build with --build-arg WITH_OCR=1 to add it (needs a working connection to the Debian mirrors).
ARG WITH_OCR=0
RUN if [ "$WITH_OCR" = "1" ]; then apt-get -o Acquire::Retries=5 -o Acquire::ForceIPv4=true update \
      && apt-get -o Acquire::Retries=5 -o Acquire::ForceIPv4=true install -y --no-install-recommends tesseract-ocr \
      && rm -rf /var/lib/apt/lists/*; fi
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/scripts ./scripts
ENV PYTHONUNBUFFERED=1
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=2)" || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
