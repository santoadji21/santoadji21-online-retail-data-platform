"""DAG online_retail (PLAN bagian 14): orkestrasi tahap pipeline yang sudah ada di retail_pipeline.run.

Setiap task memanggil `run.run_stage(<nama>, <fungsi stage_*>, ingest_date, run_id)`, jadi tidak ada
logika pipeline di sini. Tahap jalan di venv pipeline terpisah (ExternalPythonOperator) karena
versi polars/pyarrow/datacontract-cli/dbt bentrok dengan constraints Airflow.

run_id pipeline diturunkan dari run_id Airflow, sehingga retry dalam satu DAG run memakai run_id
yang sama (tahap idempotent, ops.dq_results diganti, alert ERROR di-dedupe).
"""

import logging
import os
import re
from datetime import timedelta

import pendulum
from airflow import DAG
from airflow.models.param import Param
from airflow.operators.python import ExternalPythonOperator

from retail_pipeline import notifier

log = logging.getLogger(__name__)
PIPELINE_PYTHON = os.environ.get("PIPELINE_PYTHON", "/opt/airflow/pipeline-venv/bin/python")
DEFAULT_INGEST_DATE = "2011-12-09"  # dataset statis: snapshot terakhir UCI Online Retail II
TASKS = (
    "extract_to_raw",
    "clean_to_processed",
    "validate_contract_processed",
    "load_raw_lake",
    "dbt_build",
    "validate_contract_marts",
    "reconcile",
    "notify",
)


def pipeline_run_id(airflow_run_id: str) -> str:
    """run_id pipeline yang stabil per DAG run, aman dipakai di tabel ops dan log."""
    return "airflow-" + re.sub(r"[^A-Za-z0-9_.-]", "_", airflow_run_id)


def run_pipeline_stage(stage_name: str, ingest_date: str, run_id: str) -> dict:
    # Dijalankan di venv pipeline: impor harus di dalam fungsi (ExternalPythonOperator menyalin source fungsi ini).
    from retail_pipeline import run

    stages = dict(run.STAGES) | {"notify": run.stage_notify}
    return run.run_stage(stage_name, stages[stage_name], ingest_date, run_id)


def on_task_failure(context) -> None:
    """Alert ERROR setelah retry habis. Hanya nama task/cek dan angka agregat; tidak pernah melempar."""
    task_id = context["task_instance"].task_id
    run_id = pipeline_run_id(context["run_id"])
    try:
        # Exception asli tertinggal di subprocess venv; teks error yang sudah disaring ada di run_log.
        error = notifier.load_stage_error(run_id, task_id) or context.get("exception")
        checks = notifier.load_failed_checks(run_id) if task_id == "reconcile" else []
    except Exception as exc:  # noqa: BLE001 - DB tidak terjangkau: tetap kirim pesan minimal
        log.warning("detail alert tidak bisa dibaca: %s", type(exc).__name__)
        error, checks = context.get("exception"), []
    message = notifier.format_error(task_id, context["ds"], error, context["task_instance"].log_url, checks)
    notifier.send("ERROR", run_id, task_id, message)


with DAG(
    dag_id="online_retail",
    description="UCI Online Retail II: raw -> processed -> raw_lake -> dbt marts -> rekonsiliasi -> alert",
    schedule="@daily",
    start_date=pendulum.datetime(2011, 12, 9, tz="UTC"),
    catchup=False,
    max_active_runs=1,
    default_args={
        "retries": 2,
        "retry_delay": timedelta(minutes=5),
        "on_failure_callback": on_task_failure,
    },
    params={"ingest_date": Param(DEFAULT_INGEST_DATE, type="string", format="date")},
    user_defined_filters={"pipeline_run_id": pipeline_run_id},
    tags=["capstone", "retail"],
) as dag:
    previous = None
    for task_id in TASKS:
        task = ExternalPythonOperator(
            task_id=task_id,
            python=PIPELINE_PYTHON,
            python_callable=run_pipeline_stage,
            op_kwargs={
                "stage_name": task_id,
                "ingest_date": "{{ params.ingest_date }}",
                "run_id": "{{ run_id | pipeline_run_id }}",
            },
            expect_airflow=False,
        )
        if previous is not None:
            previous >> task
        previous = task
