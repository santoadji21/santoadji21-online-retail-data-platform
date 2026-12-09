"""Entry point pipeline end-to-end (PLAN bagian 14). Tiap tahap adalah fungsi (ingest_date, run_id).

Tahap yang gagal melempar StageFailed; `run_all` mencatatnya ke ops.pipeline_run_log, menandai
run FAILED, dan melewati tahap berikutnya. Detail log hanya berisi angka agregat.
"""

import json
import logging
import os
import re
import subprocess
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path

import psycopg

from retail_pipeline import clean, contracts, extract, load, ml_models, notifier, quality, run_log, storage
from retail_pipeline.config import DEFAULT_INGEST_DATE, Settings

log = logging.getLogger(__name__)
REPO_ROOT = Path(os.environ.get("PROJECT_ROOT") or Path(__file__).resolve().parents[3])
REQUIRED_DBT_TESTS = ("recon_curated", "recon_yearly", "recon_staging_to_fact", "recon_rfm", "recon_churn_features")
PROCESSED_KEY_RE = re.compile(r"/year=(\d{4})/month=(\d{2})/part\.parquet$")


class StageFailed(Exception):
    """Tahap pipeline gagal; pesan hanya berisi informasi agregat."""


def _csv_path() -> Path:
    return Path(os.environ.get("RETAIL_CSV_PATH") or REPO_ROOT / "data" / "online_retail_II.csv")


def _zip_path() -> Path:
    return Path(os.environ.get("RETAIL_ZIP_PATH") or REPO_ROOT / "data" / "online-retail-ii.zip")


def stage_extract(ingest_date: str, run_id: str) -> dict:
    """extract_to_raw: simpan CSV mentah ke zona raw/ (MinIO) beserta SHA-256-nya.

    raw/ tidak boleh diubah. Bila ingest_date yang sama sudah ada dan isinya sama, langkah ini dilewati;
    bila isinya berbeda, tahap gagal.
    """
    r = extract.extract_to_raw(_csv_path(), _zip_path(), ingest_date)
    return {"rows": r["rows"], "skipped": r["skipped"]}


def stage_clean(ingest_date: str, run_id: str) -> dict:
    """clean_to_processed: bersihkan data mentah lalu pisahkan jadi processed (lolos) dan rejected (ditolak).

    Task gagal bila jumlah baris, unit, atau revenue tidak cocok: raw harus sama dengan processed + rejected.
    Yang diperiksa di sini jumlahnya antar zona; isi processed diperiksa task berikutnya.
    """
    r = clean.run_clean(ingest_date)
    if not r["reconciled"]:
        raise StageFailed("rekonsiliasi clean gagal: raw != processed + rejected")
    # Alasan penolakan disimpan per run_id untuk MCP dan BI. Retry memakai run_id yang sama, jadi hasilnya tidak ganda.
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        clean.write_reject_reasons(conn, run_id, r["reject_detail"])
    return {"raw": r["raw"], "processed": r["processed"], "rejected": r["rejected"]}


def stage_validate_processed(ingest_date: str, run_id: str) -> dict:
    """validate_contract_processed: cek isi processed terhadap kontrak ODCS processed_sales.

    Yang dicek: kolom dan tipe, kolom wajib, tidak kosong, baris unik, dan tanggal dalam cakupan data.
    Hasilnya masuk ke ops.contract_results. Task load berikutnya hanya jalan bila kontrak lulus.
    """
    if not contracts.validate(REPO_ROOT / "contracts" / "processed_sales.odcs.yaml", run_id):
        raise StageFailed("kontrak processed_sales gagal")
    return {"contracts": 1}


def lake_months(prefix: str = load.PROCESSED_PREFIX) -> list[str]:
    months = []
    for key in storage.list_keys(prefix + "/"):
        m = PROCESSED_KEY_RE.search(key)
        if m:
            months.append(f"{m[1]}-{m[2]}")
    return sorted(months)


def load_all_months(run_id: str, processed_prefix: str = load.PROCESSED_PREFIX) -> int:
    """Muat semua bulan di processed/; bulan di raw_lake yang tidak ada di processed/ dikosongkan."""
    in_lake = lake_months(processed_prefix)
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        in_db = [r[0] for r in conn.execute("SELECT DISTINCT invoice_month FROM raw_lake.sales").fetchall()]
    total = 0
    for month in sorted(set(in_lake) | set(in_db)):
        total += load.load_month(month, run_id, processed_prefix=processed_prefix)
    return total


def stage_load(ingest_date: str, run_id: str) -> dict:
    """load_raw_lake: muat Parquet processed/ ke tabel raw_lake.sales di Postgres, per bulan.

    Tiap bulan diganti utuh (DELETE + INSERT satu transaksi), jadi menjalankan ulang tidak menggandakan baris.
    """
    return {"months": len(lake_months()), "rows": load_all_months(run_id)}


def _dbt(*args: str) -> subprocess.CompletedProcess:
    dbt = Path(sys.executable).parent / "dbt"
    cmd = [str(dbt) if dbt.exists() else "dbt", *args, "--project-dir", "dbt", "--profiles-dir", "dbt"]
    return subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True)


def stage_dbt_build(ingest_date: str, run_id: str) -> dict:
    """dbt_build: bangun staging dan marts (dimensi, fakta, tabel analitik) lalu jalankan tes dbt.

    Gagal bila dbt gagal, atau bila salah satu tes rekonsiliasi wajib (REQUIRED_DBT_TESTS) tidak jalan atau tidak lulus.
    """
    results_path = REPO_ROOT / "dbt" / "target" / "run_results.json"
    results_path.unlink(missing_ok=True)  # jangan pernah membaca hasil run lama
    if (deps := _dbt("deps")).returncode != 0:
        raise StageFailed(f"dbt deps gagal (exit {deps.returncode})")
    # --no-partial-parse: cache parse basi pernah melewatkan tes rekonsiliasi tanpa suara.
    proc = _dbt("--no-partial-parse", "build")
    if not results_path.exists():
        raise StageFailed(f"dbt build gagal (exit {proc.returncode}): run_results.json tidak ada")
    results = json.loads(results_path.read_text())["results"]
    by_name = {r["unique_id"].rsplit(".", 1)[-1]: r["status"] for r in results}
    counts: dict[str, int] = {}
    for r in results:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    tests = sum(r["unique_id"].startswith("test.") for r in results)
    summary = {"nodes": len(results), "tests": tests, "statuses": counts}
    not_passed = [t for t in REQUIRED_DBT_TESTS if t in by_name and by_name[t] != "pass"]
    if proc.returncode != 0:  # exit code dulu: compile error tidak boleh terbaca "tes tidak dijalankan"
        extra = f"; tes rekonsiliasi tidak lulus: {', '.join(not_passed)}" if not_passed else ""
        raise StageFailed(f"dbt build gagal (exit {proc.returncode}): {counts}{extra}")
    missing = [t for t in REQUIRED_DBT_TESTS if t not in by_name]
    if missing:
        raise StageFailed(f"tes rekonsiliasi dbt tidak dijalankan: {', '.join(missing)}")
    if not_passed:
        raise StageFailed(f"tes rekonsiliasi dbt tidak lulus: {', '.join(not_passed)}")
    return summary


def stage_ml_models(ingest_date: str, run_id: str) -> dict:
    """Latih klaster pelanggan dan model churn; keluaran ke marts.* dan metrik ke ops.model_runs (hanya angka agregat di log)."""
    try:
        return ml_models.run_models(run_id)
    except ValueError as exc:  # data tidak cukup/tak valid: pesan kita sendiri, agregat
        raise StageFailed(f"pelatihan model gagal: {exc}") from exc


def stage_validate_marts(ingest_date: str, run_id: str) -> dict:
    """validate_contract_marts: cek setiap mart terhadap kontrak ODCS-nya (contracts/mart_*.odcs.yaml).

    Hasil tiap kontrak masuk ke ops.contract_results. Gagal bila ada satu kontrak yang tidak lulus.
    """
    paths = sorted((REPO_ROOT / "contracts").glob("mart_*.odcs.yaml"))
    if not paths:
        raise StageFailed("tidak ada kontrak mart ditemukan")
    failed = [p.stem.removesuffix(".odcs") for p in paths if not contracts.validate(p, run_id)]
    if failed:
        raise StageFailed(f"kontrak mart gagal: {', '.join(failed)}")
    return {"contracts": len(paths)}


def stage_reconcile(ingest_date: str, run_id: str) -> dict:
    """reconcile: cocokkan angka antar tahap (baris, unit, revenue) dan tulis hasilnya ke ops.dq_results.

    Gagal bila ada cek berstatus FAIL. Hasil cek inilah yang tampil di halaman Pipeline & DQ.
    """
    results = quality.reconcile(run_id, ingest_date)
    failed = [r.check_name for r in results if r.status == "FAIL"]
    if failed:
        raise StageFailed(f"rekonsiliasi gagal: {', '.join(failed)}")
    return {"checks": len(results)}


STAGES = (
    ("extract_to_raw", stage_extract),
    ("clean_to_processed", stage_clean),
    ("validate_contract_processed", stage_validate_processed),
    ("load_raw_lake", stage_load),
    ("dbt_build", stage_dbt_build),
    ("ml_models", stage_ml_models),
    ("validate_contract_marts", stage_validate_marts),
    ("reconcile", stage_reconcile),
)


def run_stage(name: str, stage, ingest_date: str, run_id: str) -> dict:
    """Jalankan satu tahap dengan catatan di ops.pipeline_run_log; exception diteruskan setelah dicatat.

    Dipakai `run_all` dan task Airflow, sehingga logika pencatatan hanya ada di satu tempat.
    """
    run_log.start(run_id, name)
    try:
        details = stage(ingest_date, run_id)
    except Exception as exc:
        # Pesan hanya dicatat untuk StageFailed (agregat by construction); pesan lain bisa memuat
        # data baris, jadi ke DB hanya nama kelas, traceback penuh ke logger proses (stderr).
        error = f"{type(exc).__name__}: {str(exc)[:200]}" if isinstance(exc, StageFailed) else type(exc).__name__
        log.exception("tahap %s gagal", name)
        run_log.finish(run_id, name, "FAILED", {"error": error})
        raise
    details = json.loads(json.dumps(details, default=str))
    run_log.finish(run_id, name, "SUCCESS", details)
    return details


def run_all(ingest_date: str, run_id: str) -> str:
    """Jalankan semua tahap berurutan; mengembalikan "SUCCESS" atau "FAILED".

    Seperti DAG: ERROR (kind = nama tahap gagal) bila FAILED, ringkasan INFO bila SUCCESS. Alert tidak
    pernah mengubah status run. run_id `make run` berbeda dari run_id DAG, dan ERROR di-dedupe per
    (run_id, kind), jadi tidak ada alert ganda.
    """
    run_log.start(run_id, "run_all")
    status, summary, error = "SUCCESS", {}, None
    for name, stage in STAGES:
        try:
            run_stage(name, stage, ingest_date, run_id)
        except Exception as exc:  # noqa: BLE001 - sudah dicatat oleh run_stage; run dihentikan, tidak ditelan
            status, summary, error = "FAILED", {"failed_stage": name}, exc
            break
    run_log.finish(run_id, "run_all", status, summary)
    try:
        if status == "FAILED":
            stage = summary["failed_stage"]
            notifier.send("ERROR", run_id, stage, notifier.format_error(stage, ingest_date, error))
        else:
            stage_notify(ingest_date, run_id)
    except Exception:  # noqa: BLE001 - alert tidak boleh mengubah hasil run
        log.warning("alert run_all gagal dikirim")
    return status


def run_summary(run_id: str) -> dict:
    """Angka agregat untuk alert INFO: baris dari tahap clean run ini, revenue fact_sales, durasi run."""
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        clean_details = conn.execute(
            "SELECT details FROM ops.pipeline_run_log WHERE run_id = %s AND task = 'clean_to_processed' "
            "AND status = 'SUCCESS' ORDER BY finished_at DESC LIMIT 1",
            (run_id,),
        ).fetchone()
        (revenue,) = conn.execute("SELECT coalesce(sum(revenue), 0) FROM marts.fact_sales").fetchone()
        (duration_s,) = conn.execute(
            "SELECT coalesce(extract(epoch FROM now() - min(started_at)), 0) FROM ops.pipeline_run_log WHERE run_id = %s",
            (run_id,),
        ).fetchone()
    d = clean_details[0] if clean_details else {}
    return {
        "raw": int(d.get("raw", 0)),
        "processed": int(d.get("processed", 0)),
        "rejected": int(d.get("rejected", 0)),
        "revenue": revenue,
        "duration_s": float(duration_s),
    }


def stage_notify(ingest_date: str, run_id: str) -> dict:
    """Kirim ringkasan INFO. Gagal kirim tidak menggagalkan tahap (notifier tidak pernah melempar).

    Bila ringkasan tidak bisa dibaca (mis. DB mati), kirim versi singkat tanpa angka.
    """
    try:
        message = notifier.format_success(**run_summary(run_id))
    except Exception as exc:  # noqa: BLE001
        log.warning("ringkasan run tidak tersedia: %s", type(exc).__name__)
        message = f"Run sukses\nRingkasan angka tidak tersedia ({type(exc).__name__})"
    return {"sent": notifier.send("INFO", run_id, "run_success", message)}


def main() -> None:
    ingest_date = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_INGEST_DATE
    run_id = f"run-{datetime.now(UTC):%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    status = run_all(ingest_date, run_id)
    print(f"run_id={run_id} status={status}")
    sys.exit(0 if status == "SUCCESS" else 1)


if __name__ == "__main__":
    main()
