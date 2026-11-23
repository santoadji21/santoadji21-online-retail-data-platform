# Image Airflow lokal untuk DAG online_retail. Build dari root repo:
#   docker compose build airflow
FROM apache/airflow:2.10.5-python3.12

ARG AIRFLOW_VERSION=2.10.5
ARG PYTHON_VERSION=3.12

# 1) Interpreter Airflow: hanya paket ringan untuk DAG + callback notifier, dengan constraints resmi.
COPY airflow/requirements.txt /tmp/airflow-requirements.txt
RUN pip install --no-cache-dir -r /tmp/airflow-requirements.txt \
      --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-${AIRFLOW_VERSION}/constraints-${PYTHON_VERSION}.txt"

# 2) Venv terpisah untuk tahap pipeline (versi polars/pyarrow/datacontract-cli/dbt bentrok dengan
#    constraints Airflow). Dipasang persis dari pipeline/uv.lock; task memakai ExternalPythonOperator.
#    Kode retail_pipeline tidak di-copy: di-mount dari repo dan masuk lewat PYTHONPATH.
COPY --from=ghcr.io/astral-sh/uv:0.11.6 /uv /usr/local/bin/uv
COPY pipeline/pyproject.toml pipeline/uv.lock /tmp/pipeline/
RUN uv export --frozen --project /tmp/pipeline --no-emit-project --no-hashes -o /tmp/pipeline-requirements.txt \
 && uv venv --python "python${PYTHON_VERSION}" /opt/airflow/pipeline-venv \
 && uv pip install --no-cache --python /opt/airflow/pipeline-venv/bin/python -r /tmp/pipeline-requirements.txt

# Direktori metadata SQLite (volume airflow_db) harus milik user airflow.
RUN mkdir -p /opt/airflow/db
