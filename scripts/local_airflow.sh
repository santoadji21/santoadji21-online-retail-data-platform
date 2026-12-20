#!/usr/bin/env bash
# RUNTIME=local: Airflow 2.10.5 di host (tanpa Docker), meniru service `airflow` di docker-compose.yml.
#
#   setup       venv airflow/.venv (Python 3.12, constraints resmi Airflow) + venv pipeline (uv sync)
#   standalone  webserver + scheduler (SequentialExecutor, metadata SQLite) di 127.0.0.1:$AIRFLOW_PORT
#   dag-test    satu DAG run penuh tanpa scheduler (airflow dags test)
#   test        pytest airflow/tests dengan interpreter Airflow
#
# Dua venv terpisah seperti di image Docker: interpreter Airflow hanya memuat DAG + notifier, tahap pipeline jalan di
# pipeline/.venv lewat ExternalPythonOperator (PIPELINE_PYTHON), karena versi polars/dbt/datacontract-cli bentrok
# dengan constraints Airflow. Airflow 3 tidak dipakai: DAG memakai sla_miss_callback yang dihapus di Airflow 3.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AIRFLOW_VERSION="2.10.5"
PY_VERSION="3.12"
VENV="$ROOT/airflow/.venv"
CONSTRAINTS="https://raw.githubusercontent.com/apache/airflow/constraints-${AIRFLOW_VERSION}/constraints-${PY_VERSION}.txt"

export AIRFLOW_HOME="$ROOT/airflow/.home"
export AIRFLOW__CORE__DAGS_FOLDER="$ROOT/airflow/dags"
export AIRFLOW__CORE__LOAD_EXAMPLES=false
export AIRFLOW__DATABASE__SQL_ALCHEMY_CONN="sqlite:///$AIRFLOW_HOME/airflow.db"
export AIRFLOW__LOGGING__BASE_LOG_FOLDER="$ROOT/airflow/logs"
export AIRFLOW__WEBSERVER__WEB_SERVER_HOST=127.0.0.1
export AIRFLOW__WEBSERVER__WEB_SERVER_PORT="${AIRFLOW_PORT:-28088}"
export AIRFLOW__WEBSERVER__BASE_URL="http://localhost:${AIRFLOW_PORT:-28088}"
export PROJECT_ROOT="$ROOT"
export PYTHONPATH="$ROOT/pipeline/src${PYTHONPATH:+:$PYTHONPATH}"
# macOS: setproctitle crash (SIGSEGV) di proses hasil fork; pakai pengganti tanpa aksi (lihat airflow/macos_shims/setproctitle.py).
[ "$(uname -s)" = "Darwin" ] && export PYTHONPATH="$ROOT/airflow/macos_shims:$PYTHONPATH"
export PIPELINE_PYTHON="$ROOT/pipeline/.venv/bin/python"
# macOS: tanpa dua variabel ini, proses anak hasil fork (task) bisa crash di objc / pencarian proxy sistem.
export OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES
export no_proxy='*'
export PATH="$VENV/bin:$PATH"

need_venv() {
  [ -x "$VENV/bin/airflow" ] || { echo "Airflow lokal belum dipasang: make local-airflow-setup" >&2; exit 1; }
  [ -x "$PIPELINE_PYTHON" ] || { echo "venv pipeline belum ada: make local-airflow-setup" >&2; exit 1; }
  mkdir -p "$AIRFLOW_HOME"
  airflow db migrate >/dev/null
}

case "${1:-}" in
  setup)
    command -v uv >/dev/null || { echo "uv tidak ditemukan" >&2; exit 1; }
    uv sync --project "$ROOT/pipeline" --quiet
    [ -x "$VENV/bin/python" ] || uv venv --quiet --python "$PY_VERSION" "$VENV"
    uv pip install --quiet --python "$VENV/bin/python" "apache-airflow==${AIRFLOW_VERSION}" \
      -r "$ROOT/airflow/requirements.txt" --constraint "$CONSTRAINTS"
    echo "airflow $("$VENV/bin/airflow" version 2>/dev/null | tail -1) siap di $VENV; pipeline di $PIPELINE_PYTHON"
    ;;
  standalone)
    need_venv
    user="${AIRFLOW_ADMIN_USER:-airflow}"; pass="${AIRFLOW_ADMIN_PASSWORD:-airflow}"
    airflow users create -u "$user" -p "$pass" -r Admin -e "$user@example.com" -f Admin -l User >/dev/null 2>&1 \
      || airflow users reset-password -u "$user" -p "$pass" >/dev/null 2>&1
    echo "Airflow UI: http://localhost:${AIRFLOW_PORT:-28088} (login dari AIRFLOW_ADMIN_USER/PASSWORD, bawaan airflow/airflow)"
    exec airflow standalone
    ;;
  dag-test)
    need_venv
    exec airflow dags test online_retail "${2:-2011-12-09}"
    ;;
  test)
    need_venv
    exec "$VENV/bin/python" -m pytest -q -p no:cacheprovider "$ROOT/airflow/tests"
    ;;
  *)
    echo "pemakaian: $0 setup|standalone|dag-test [tanggal]|test" >&2; exit 2
    ;;
esac
