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

from retail_pipeline import clean, contracts, extract, load, ml_models, notifier, publish, quality, run_log, storage
from retail_pipeline.config import (
    DEFAULT_INGEST_DATE,
    GOLD_STAGING_SCHEMA,
    QUARANTINE_PREFIX,
    QUARANTINE_STAGING_PREFIX,
    SILVER_PREFIX,
    SILVER_STAGING_PREFIX,
    Settings,
)

log = logging.getLogger(__name__)
REPO_ROOT = Path(os.environ.get("PROJECT_ROOT") or Path(__file__).resolve().parents[3])
REQUIRED_DBT_TESTS = ("recon_gold", "recon_yearly", "recon_silver_to_fact", "recon_rfm", "recon_churn_features")
SILVER_KEY_RE = re.compile(r"/year=(\d{4})/month=(\d{2})/part\.parquet$")


class StageFailed(Exception):
    """Tahap pipeline gagal; pesan hanya berisi informasi agregat."""


def _csv_path() -> Path:
    return Path(os.environ.get("RETAIL_CSV_PATH") or REPO_ROOT / "data" / "online_retail_II.csv")


def _zip_path() -> Path:
    return Path(os.environ.get("RETAIL_ZIP_PATH") or REPO_ROOT / "data" / "online-retail-ii.zip")


def stage_extract(ingest_date: str, run_id: str) -> dict:
    """ingest_bronze: simpan CSV mentah ke zona bronze/ (MinIO) beserta SHA-256-nya, lalu salin ke bronze.sales_raw.

    bronze/ tidak boleh diubah. Bila ingest_date yang sama sudah ada dan isinya sama, langkah ini dilewati;
    bila isinya berbeda, tahap gagal. Hal yang sama berlaku untuk tabel bronze.sales_raw, yang lalu diperiksa
    kontrak ODCS bronze_sales_raw.
    """
    try:
        r = extract.extract_to_bronze(_csv_path(), _zip_path(), ingest_date)
    except ValueError as exc:  # pesan buatan kita sendiri: tanggal dan potongan hash, tanpa data baris
        raise StageFailed(str(exc)) from exc
    try:
        b = load.load_bronze(ingest_date)
    except ValueError as exc:  # pesan buatan kita sendiri: hanya tanggal dan jumlah baris
        raise StageFailed(f"muat bronze.sales_raw gagal: {exc}") from exc
    if not contracts.validate(REPO_ROOT / "contracts" / "bronze_sales_raw.odcs.yaml", run_id):
        raise StageFailed("kontrak bronze_sales_raw gagal")
    return {"rows": r["rows"], "skipped": r["skipped"], "bronze_table_rows": b["rows"], "bronze_table_skipped": b["skipped"]}


def stage_clean(ingest_date: str, run_id: str) -> dict:
    """build_silver: bersihkan data bronze lalu pisahkan jadi silver (lolos) dan quarantine (ditolak).

    Task gagal bila jumlah baris, unit, atau revenue tidak cocok: bronze harus sama dengan silver + quarantine.
    Yang diperiksa di sini jumlahnya antar zona; isi silver diperiksa task berikutnya.
    """
    r = clean.run_clean(ingest_date)
    if not r["reconciled"]:
        raise StageFailed("rekonsiliasi clean gagal: bronze != silver + quarantine")
    # Alasan penolakan disimpan per run_id untuk MCP dan BI. Retry memakai run_id yang sama, jadi hasilnya tidak ganda.
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        clean.write_reject_reasons(conn, run_id, r["reject_detail"])
    return {"bronze": r["bronze"], "silver": r["silver"], "quarantine": r["quarantine"]}


def stage_validate_silver(ingest_date: str, run_id: str) -> dict:
    """validate_silver: cek Parquet silver di STAGING terhadap kontrak ODCS silver_sales (write-audit-publish).

    Yang dicek: kolom dan tipe, kolom wajib, tidak kosong, baris unik, dan tanggal dalam cakupan data.
    Hasilnya masuk ke ops.contract_results. publish_silver hanya jalan bila kontrak lulus, jadi silver hidup
    (MinIO dan silver.sales) tidak pernah memuat data yang gagal kontrak.
    """
    staging = [(rf"/{re.escape(SILVER_PREFIX)}/", f"/{SILVER_STAGING_PREFIX}/")]
    if not contracts.validate_staging(REPO_ROOT / "contracts" / "silver_sales.odcs.yaml", run_id, staging):
        raise StageFailed("kontrak silver_sales gagal")
    return {"contracts": 1}


def stage_publish_silver(ingest_date: str, run_id: str) -> dict:
    """publish_silver: jadikan staging silver/quarantine (sudah lulus validate_silver) sebagai data hidup di MinIO."""
    try:
        s = publish.publish_lake(SILVER_STAGING_PREFIX, SILVER_PREFIX)
        q = publish.publish_lake(QUARANTINE_STAGING_PREFIX, QUARANTINE_PREFIX)
    except ValueError as exc:  # pesan buatan kita sendiri: hanya prefix dan jumlah objek
        raise StageFailed(f"publish silver gagal: {exc}") from exc
    return {"silver_objects": s["objects"], "quarantine_objects": q["objects"], "removed": s["removed"] + q["removed"]}


def lake_months(prefix: str = load.SILVER_PREFIX) -> list[str]:
    months = []
    for key in storage.list_keys(prefix + "/"):
        m = SILVER_KEY_RE.search(key)
        if m:
            months.append(f"{m[1]}-{m[2]}")
    return sorted(months)


def load_all_months(run_id: str, silver_prefix: str = load.SILVER_PREFIX) -> int:
    """Muat semua bulan Parquet silver ke silver.sales; bulan di silver.sales yang tidak ada di lake dikosongkan."""
    in_lake = lake_months(silver_prefix)
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        in_db = [r[0] for r in conn.execute("SELECT DISTINCT invoice_month FROM silver.sales").fetchall()]
    total = 0
    for month in sorted(set(in_lake) | set(in_db)):
        total += load.load_month(month, run_id, silver_prefix=silver_prefix)
    return total


def load_all_quarantine(run_id: str, quarantine_prefix: str = load.QUARANTINE_PREFIX) -> int:
    """Muat semua bulan Parquet quarantine ke silver.quarantine; bulan di tabel yang tidak ada di lake dikosongkan."""
    in_lake = lake_months(quarantine_prefix)
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        in_db = [r[0] for r in conn.execute("SELECT DISTINCT partition_month FROM silver.quarantine").fetchall()]
    return sum(load.load_quarantine_month(m, run_id, quarantine_prefix) for m in sorted(set(in_lake) | set(in_db)))


def stage_load(ingest_date: str, run_id: str) -> dict:
    """load_silver_to_pg: muat Parquet silver/ ke silver.sales dan Parquet quarantine/ ke silver.quarantine, per bulan.

    Tiap bulan diganti utuh (DELETE + INSERT satu transaksi), jadi menjalankan ulang tidak menggandakan baris.
    silver.quarantine lalu diperiksa kontrak ODCS silver_quarantine.
    """
    try:
        rows = load_all_months(run_id)
        quarantine_rows = load_all_quarantine(run_id)
    except ValueError as exc:  # pesan buatan kita sendiri: bulan, nama kolom, jumlah baris
        raise StageFailed(f"muat silver gagal: {exc}") from exc
    if not contracts.validate(REPO_ROOT / "contracts" / "silver_quarantine.odcs.yaml", run_id):
        raise StageFailed("kontrak silver_quarantine gagal")
    return {"months": len(lake_months()), "rows": rows, "quarantine_rows": quarantine_rows}


# Batas waktu satu perintah dbt (PLAN 14.3): juga melindungi `make run` yang tidak punya execution_timeout Airflow.
DBT_TIMEOUT_S = float(os.environ.get("DBT_TIMEOUT_S", 20 * 60))


def _dbt(*args: str) -> subprocess.CompletedProcess:
    dbt = Path(sys.executable).parent / "dbt"
    cmd = [str(dbt) if dbt.exists() else "dbt", *args, "--project-dir", "dbt", "--profiles-dir", "dbt"]
    try:
        return subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True, timeout=DBT_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        raise StageFailed(f"dbt {args[-1] if args else ''} melewati batas waktu {DBT_TIMEOUT_S:g} detik") from None


def stage_dbt_build(ingest_date: str, run_id: str) -> dict:
    """build_gold: bangun kandidat gold di schema gold_next (write-audit-publish) lalu jalankan tes dbt.

    gold_next dibuat ulang kosong tiap run (plus tabel keluaran ML), lalu dbt membangun seluruh model gold ke sana
    dengan --full-refresh. Schema gold hidup tidak disentuh; ia baru diganti di publish_gold. View silver.stg_sales
    dan seed tetap dibangun langsung di silver. Gagal bila dbt gagal, atau bila salah satu tes rekonsiliasi wajib
    (REQUIRED_DBT_TESTS) tidak jalan atau tidak lulus.
    """
    results_path = REPO_ROOT / "dbt" / "target" / "run_results.json"
    results_path.unlink(missing_ok=True)  # jangan pernah membaca hasil run lama
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        publish.prepare_gold_staging(conn)
    if (deps := _dbt("deps")).returncode != 0:
        raise StageFailed(f"dbt deps gagal (exit {deps.returncode})")
    # --no-partial-parse: cache parse basi pernah melewatkan tes rekonsiliasi tanpa suara.
    proc = _dbt("--no-partial-parse", "build", "--full-refresh", "--vars", json.dumps({"gold_schema": GOLD_STAGING_SCHEMA}))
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
        # Nama model/tes yang gagal (nama node dbt, bukan isi data) supaya alert langsung menunjuk penyebabnya.
        broken = sorted(name for name, status in by_name.items() if status in ("error", "fail"))
        if broken and not not_passed:
            more = f" (+{len(broken) - 5} lagi)" if len(broken) > 5 else ""
            extra = f"; gagal: {', '.join(broken[:5])}{more}"
        raise StageFailed(f"dbt build gagal (exit {proc.returncode}): {counts}{extra}")
    missing = [t for t in REQUIRED_DBT_TESTS if t not in by_name]
    if missing:
        raise StageFailed(f"tes rekonsiliasi dbt tidak dijalankan: {', '.join(missing)}")
    if not_passed:
        raise StageFailed(f"tes rekonsiliasi dbt tidak lulus: {', '.join(not_passed)}")
    return summary


def stage_ml_models(ingest_date: str, run_id: str) -> dict:
    """Latih klaster pelanggan dan model churn; keluaran ke kandidat gold_next.* dan metrik ke ops.model_runs (hanya angka agregat di log)."""
    try:
        return ml_models.run_models(run_id, schema=GOLD_STAGING_SCHEMA)
    except ValueError as exc:  # data tidak cukup/tak valid: pesan kita sendiri, agregat
        raise StageFailed(f"pelatihan model gagal: {exc}") from exc


def stage_validate_gold(ingest_date: str, run_id: str) -> dict:
    """validate_gold: cek setiap tabel kandidat gold_next terhadap kontrak ODCS-nya (contracts/gold_*.odcs.yaml).

    Kontrak ditulis untuk schema gold; salinan sementaranya diarahkan ke gold_next (schema server dan SQL kualitas).
    Hasil tiap kontrak masuk ke ops.contract_results. Gagal bila ada satu kontrak yang tidak lulus.
    """
    paths = sorted((REPO_ROOT / "contracts").glob("gold_*.odcs.yaml"))
    if not paths:
        raise StageFailed("tidak ada kontrak gold ditemukan")
    staging = [(r"(?m)^(\s*schema:\s*)gold\s*$", rf"\g<1>{GOLD_STAGING_SCHEMA}"), (r"\bgold\.", f"{GOLD_STAGING_SCHEMA}.")]
    failed = [p.stem.removesuffix(".odcs") for p in paths if not contracts.validate_staging(p, run_id, staging)]
    if failed:
        raise StageFailed(f"kontrak gold gagal: {', '.join(failed)}")
    return {"contracts": len(paths)}


def stage_reconcile(ingest_date: str, run_id: str) -> dict:
    """reconcile: cocokkan angka antar tahap (baris, unit, revenue) dan tulis hasilnya ke ops.dq_results.

    Tabel gold yang dicek adalah kandidat gold_next. Gagal bila ada cek berstatus FAIL; publish_gold tidak jalan,
    sehingga gold hidup tetap data terakhir yang lulus. Hasil cek inilah yang tampil di halaman Pipeline & DQ.
    """
    results = quality.reconcile(run_id, ingest_date, gold_schema=GOLD_STAGING_SCHEMA)
    failed = [r.check_name for r in results if r.status == "FAIL"]
    if failed:
        raise StageFailed(f"rekonsiliasi gagal: {', '.join(failed)}")
    return {"checks": len(results)}


def stage_publish_gold(ingest_date: str, run_id: str) -> dict:
    """publish_gold: tukar gold_next (sudah lulus semua gerbang) menjadi gold dalam satu transaksi Postgres."""
    try:
        return publish.publish_gold()
    except ValueError as exc:
        raise StageFailed(f"publish gold gagal: {exc}") from exc


STAGES = (
    ("ingest_bronze", stage_extract),
    ("build_silver", stage_clean),
    ("validate_silver", stage_validate_silver),
    ("publish_silver", stage_publish_silver),
    ("load_silver_to_pg", stage_load),
    ("build_gold", stage_dbt_build),
    ("score_customers", stage_ml_models),
    ("validate_gold", stage_validate_gold),
    ("reconcile", stage_reconcile),
    ("publish_gold", stage_publish_gold),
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
            ctx = notifier.failure_context(run_id, stage, error)
            message = notifier.format_error(stage, ingest_date, ctx["error"], checks=ctx["checks"], contracts=ctx["contracts"])
            notifier.send("ERROR", run_id, stage, message)
        else:
            stage_notify(ingest_date, run_id)
    except Exception:  # noqa: BLE001 - alert tidak boleh mengubah hasil run
        log.warning("alert run_all gagal dikirim")
    return status


def run_summary(run_id: str) -> dict:
    """Angka agregat untuk alert INFO: baris bronze/silver/quarantine, revenue gold.fact_sales, durasi run, dan bukti gerbang
    (kontrak lulus, cek rekonsiliasi PASS, tes dbt) plus jumlah baris quarantine per alasan."""
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        clean_details = conn.execute(
            "SELECT details FROM ops.pipeline_run_log WHERE run_id = %s AND task = 'build_silver' "
            "AND status = 'SUCCESS' ORDER BY finished_at DESC LIMIT 1",
            (run_id,),
        ).fetchone()
        (revenue,) = conn.execute("SELECT coalesce(sum(revenue), 0) FROM gold.fact_sales").fetchone()
        (duration_s,) = conn.execute(
            "SELECT coalesce(extract(epoch FROM now() - min(started_at)), 0) FROM ops.pipeline_run_log WHERE run_id = %s",
            (run_id,),
        ).fetchone()
        contracts = conn.execute(
            "SELECT count(*) FILTER (WHERE status = 'PASSED'), count(*) FROM ops.contract_results WHERE run_id = %s",
            (run_id,),
        ).fetchone()
        dq_checks = conn.execute(
            "SELECT count(*) FILTER (WHERE status = 'PASS'), count(*) FROM ops.dq_results WHERE run_id = %s", (run_id,)
        ).fetchone()
        gold_details = conn.execute(
            "SELECT details FROM ops.pipeline_run_log WHERE run_id = %s AND task = 'build_gold' AND status = 'SUCCESS' "
            "ORDER BY finished_at DESC LIMIT 1",
            (run_id,),
        ).fetchone()
        reasons = dict(conn.execute("SELECT reason, rows FROM ops.reject_reasons WHERE run_id = %s", (run_id,)).fetchall())
    d = clean_details[0] if clean_details else {}
    g = gold_details[0] if gold_details else {}
    return {
        "contracts": tuple(contracts) if contracts and contracts[1] else None,
        "dq_checks": tuple(dq_checks) if dq_checks and dq_checks[1] else None,
        "dbt_tests": int(g["tests"]) if "tests" in g else None,
        "reasons": reasons or None,
        "bronze": int(d.get("bronze", 0)),
        "silver": int(d.get("silver", 0)),
        "quarantine": int(d.get("quarantine", 0)),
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
