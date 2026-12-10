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
from airflow.models.dagrun import DagRun
from airflow.models.param import Param
from airflow.operators.python import ExternalPythonOperator
from airflow.utils.types import DagRunType

from retail_pipeline import notifier

log = logging.getLogger(__name__)
PIPELINE_PYTHON = os.environ.get("PIPELINE_PYTHON", "/opt/airflow/pipeline-venv/bin/python")
SLA = timedelta(minutes=30)  # run normal ~2 menit, dengan 2 retry ~12 menit
DEFAULT_INGEST_DATE = "2011-12-09"  # dataset statis: snapshot terakhir UCI Online Retail II
# Urutan task = urutan tahap pipeline; tiap task bergantung pada task sebelumnya.
# Fungsi masing-masing tahap ada di docstring retail_pipeline.run (stage_*).
# Dua tahap yang mirip tapi berbeda: build_silver membuat processed/ (membersihkan, memisahkan, mencocokkan jumlah);
# validate_silver menguji hasilnya terhadap kontrak, dan baru sesudah lulus data boleh dimuat ke Postgres.
TASKS = (
    "ingest_bronze",  # simpan CSV mentah ke raw/ dengan SHA-256 (raw tidak boleh berubah)
    "build_silver",  # bersihkan data mentah: baris valid ke processed/, baris ditolak ke rejected/. Cek jumlah: raw = processed + rejected
    "validate_silver",  # uji isi processed/ terhadap kontrak ODCS (kolom, tipe, aturan). Jika gagal, load_silver_to_pg tidak jalan
    "load_silver_to_pg",  # muat processed/ ke raw_lake.sales di Postgres, per bulan (DELETE + INSERT)
    "build_gold",  # bangun staging dan marts, jalankan tes dbt termasuk tes rekonsiliasi wajib
    "score_customers",  # latih klaster pelanggan dan model churn, tulis skor dan metrik
    "validate_gold",  # cek setiap mart terhadap kontrak ODCS-nya
    "reconcile",  # cocokkan angka antar tahap, tulis hasil cek ke ops.dq_results
    "notify_run",  # kirim ringkasan run lewat kanal alert (hanya angka agregat)
)


def pipeline_run_id(airflow_run_id: str) -> str:
    """run_id pipeline yang stabil per DAG run, aman dipakai di tabel ops dan log."""
    return "airflow-" + re.sub(r"[^A-Za-z0-9_.-]", "_", airflow_run_id)


def run_pipeline_stage(stage_name: str, ingest_date: str, run_id: str) -> dict:
    # Dijalankan di venv pipeline: impor harus di dalam fungsi (ExternalPythonOperator menyalin source fungsi ini).
    from retail_pipeline import run

    stages = dict(run.STAGES) | {"notify_run": run.stage_notify}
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


def on_sla_miss(dag, task_list, blocking_task_list, slas, blocking_tis) -> None:
    """Alert WARN untuk task yang melewati SLA. Hanya nama task; tidak pernah melempar.

    SLA di Airflow 2 hanya dicek untuk run terjadwal, jadi run_id Airflow-nya berbentuk scheduled__<tanggal>.
    """
    try:
        airflow_run_id = DagRun.generate_run_id(DagRunType.SCHEDULED, slas[0].execution_date)
        tasks = ", ".join(sorted({s.task_id for s in slas}))
        message = notifier.format_warn(tasks, f"melewati SLA {int(SLA.total_seconds() // 60)} menit")
        notifier.send("WARN", pipeline_run_id(airflow_run_id), "sla_miss", message)
    except Exception as exc:  # noqa: BLE001 - callback alert tidak boleh melempar
        log.warning("alert SLA gagal: %s", type(exc).__name__)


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
        "sla": SLA,
    },
    sla_miss_callback=on_sla_miss,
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
