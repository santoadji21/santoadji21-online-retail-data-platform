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

from retail_pipeline import clean, contracts, extract, load, quality, run_log, storage
from retail_pipeline.config import DEFAULT_INGEST_DATE, Settings

log = logging.getLogger(__name__)
REPO_ROOT = Path(os.environ.get("PROJECT_ROOT") or Path(__file__).resolve().parents[3])
REQUIRED_DBT_TESTS = ("recon_curated", "recon_yearly", "recon_staging_to_fact")
PROCESSED_KEY_RE = re.compile(r"/year=(\d{4})/month=(\d{2})/part\.parquet$")


class StageFailed(Exception):
    """Tahap pipeline gagal; pesan hanya berisi informasi agregat."""


def _csv_path() -> Path:
    return Path(os.environ.get("RETAIL_CSV_PATH") or REPO_ROOT / "data" / "online_retail_II.csv")


def _zip_path() -> Path:
    return Path(os.environ.get("RETAIL_ZIP_PATH") or REPO_ROOT / "data" / "online-retail-ii.zip")


def stage_extract(ingest_date: str, run_id: str) -> dict:
    r = extract.extract_to_raw(_csv_path(), _zip_path(), ingest_date)
    return {"rows": r["rows"], "skipped": r["skipped"]}


def stage_clean(ingest_date: str, run_id: str) -> dict:
    r = clean.run_clean(ingest_date)
    if not r["reconciled"]:
        raise StageFailed("rekonsiliasi clean gagal: raw != processed + rejected")
    return {"raw": r["raw"], "processed": r["processed"], "rejected": r["rejected"]}


def stage_validate_processed(ingest_date: str, run_id: str) -> dict:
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
    return {"months": len(lake_months()), "rows": load_all_months(run_id)}


def _dbt(*args: str) -> subprocess.CompletedProcess:
    dbt = Path(sys.executable).parent / "dbt"
    cmd = [str(dbt) if dbt.exists() else "dbt", *args, "--project-dir", "dbt", "--profiles-dir", "dbt"]
    return subprocess.run(cmd, cwd=REPO_ROOT, capture_output=True, text=True)


def stage_dbt_build(ingest_date: str, run_id: str) -> dict:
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


def stage_validate_marts(ingest_date: str, run_id: str) -> dict:
    paths = sorted((REPO_ROOT / "contracts").glob("mart_*.odcs.yaml"))
    if not paths:
        raise StageFailed("tidak ada kontrak mart ditemukan")
    failed = [p.stem.removesuffix(".odcs") for p in paths if not contracts.validate(p, run_id)]
    if failed:
        raise StageFailed(f"kontrak mart gagal: {', '.join(failed)}")
    return {"contracts": len(paths)}


def stage_reconcile(ingest_date: str, run_id: str) -> dict:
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
    ("validate_contract_marts", stage_validate_marts),
    ("reconcile", stage_reconcile),
)


def run_all(ingest_date: str, run_id: str) -> str:
    """Jalankan semua tahap berurutan; mengembalikan "SUCCESS" atau "FAILED"."""
    run_log.start(run_id, "run_all")
    status, summary = "SUCCESS", {}
    for name, stage in STAGES:
        run_log.start(run_id, name)
        try:
            details = stage(ingest_date, run_id)
        except Exception as exc:  # noqa: BLE001 - dicatat ke log lalu run dihentikan, tidak ditelan
            # Pesan hanya dicatat untuk StageFailed (agregat by construction); pesan lain bisa memuat
            # data baris, jadi ke DB hanya nama kelas, traceback penuh ke logger proses (stderr).
            error = f"{type(exc).__name__}: {str(exc)[:200]}" if isinstance(exc, StageFailed) else type(exc).__name__
            log.exception("tahap %s gagal", name)
            run_log.finish(run_id, name, "FAILED", {"error": error})
            status, summary = "FAILED", {"failed_stage": name}
            break
        run_log.finish(run_id, name, "SUCCESS", json.loads(json.dumps(details, default=str)))
    run_log.finish(run_id, "run_all", status, summary)
    return status


def main() -> None:
    ingest_date = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_INGEST_DATE
    run_id = f"run-{datetime.now(UTC):%Y%m%dT%H%M%S}-{uuid.uuid4().hex[:6]}"
    status = run_all(ingest_date, run_id)
    print(f"run_id={run_id} status={status}")
    sys.exit(0 if status == "SUCCESS" else 1)


if __name__ == "__main__":
    main()
