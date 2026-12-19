FROM node:22-bookworm-slim AS node_runtime
FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-chi-sim tesseract-ocr-eng libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=node_runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /opt/reimbursement/web-prototype
COPY requirements-runtime.lock.txt .
RUN pip install --no-cache-dir -r requirements-runtime.lock.txt
COPY . .
RUN useradd --create-home --uid 10001 agent
USER agent
ENV REIMBURSEMENT_BIND=0.0.0.0 REIMBURSEMENT_PORT=8765 PYTHONDONTWRITEBYTECODE=1 RUC_NODE=/usr/local/bin/node
EXPOSE 8765
CMD ["python", "-X", "utf8", "server.py"]
