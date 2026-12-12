"""Fase 3: validasi data terhadap kontrak ODCS lewat datacontract-cli, hasil ke ops.contract_results."""

import os
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from contextlib import contextmanager
from pathlib import Path

import psycopg
import yaml
from datacontract.data_contract import DataContract
from psycopg.conninfo import conninfo_to_dict
from psycopg.types.json import Jsonb

from retail_pipeline.config import Settings

BAD_RESULTS = {"failed", "error"}
OK_RESULTS = {"passed", "warning"}
DEFAULT_TIMEOUT_S = 300.0


@contextmanager
def _temp_env(values: dict[str, str]):
    """Set env hanya selama validasi, lalu kembalikan seperti semula."""
    old = {k: os.environ.get(k) for k in values}
    os.environ.update(values)
    try:
        yield
    finally:
        for k, v in old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def _record(dsn: str, run_id: str, meta: dict, passed: bool, details: dict) -> None:
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "INSERT INTO ops.contract_results (run_id, contract, version, status, details) VALUES (%s, %s, %s, %s, %s)",
            (run_id, meta["name"], meta["version"], "PASSED" if passed else "FAILED", Jsonb(details)),
        )


def _error(exc: BaseException) -> str:
    """Hanya nama kelas exception; pesan tidak disimpan karena bisa memuat nilai baris."""
    return type(exc).__name__


def _run_with_timeout(path: Path, timeout: float):
    # Thread tidak bisa dibunuh: bila timeout, validasi dicatat FAILED dan thread dibiarkan selesai sendiri.
    pool = ThreadPoolExecutor(max_workers=1)
    try:
        return pool.submit(lambda: DataContract(data_contract_file=str(path)).test()).result(timeout=timeout)
    except FutureTimeout:
        raise TimeoutError(f"validasi melebihi {timeout:g}s") from None
    finally:
        pool.shutdown(wait=False)


def validate_staging(contract_path: Path, run_id: str, replacements: list[tuple[str, str]]) -> bool:
    """Validasi data STAGING memakai kontrak asli (write-audit-publish, PLAN 14.2).

    Kontrak ditulis untuk lokasi hidup (mis. `silver/sales/`, schema `gold`). Untuk memeriksa kandidat sebelum
    dipublikasikan, salinan sementara kontrak dibuat dengan penggantian regex (lokasi S3 atau nama schema), lalu
    divalidasi seperti biasa. Berkas kontrak di repo tidak diubah; nama dan versi kontrak di ops.contract_results sama.
    """
    contract_path = Path(contract_path)
    text = contract_path.read_text()
    for pattern, repl in replacements:
        text = re.sub(pattern, repl, text)
    with tempfile.TemporaryDirectory() as tmp:
        staged = Path(tmp) / contract_path.name
        staged.write_text(text)
        return validate(staged, run_id)


def validate(contract_path: Path, run_id: str) -> bool:
    """Jalankan `datacontract test`, tulis satu baris ke ops.contract_results, kembalikan lulus/tidak.

    Lulus hanya bila hasil run passed/warning DAN minimal satu cek berstatus passed DAN tidak ada
    cek failed/error. Run tanpa cek yang bisa dipakai (unknown/skipped) dianggap gagal. Crash atau
    timeout dicatat FAILED, tidak di-raise. Cek tipe Parquet berstatus warning tidak menggagalkan.
    `reason` dari CLI tidak disimpan karena bisa memuat nilai baris.
    """
    contract_path = Path(contract_path)
    meta = yaml.safe_load(contract_path.read_text())
    settings = Settings.from_env()
    timeout = float(os.environ.get("CONTRACT_TEST_TIMEOUT_S", DEFAULT_TIMEOUT_S))
    env = {
        "DATACONTRACT_S3_ACCESS_KEY_ID": settings.minio_access_key,
        "DATACONTRACT_S3_SECRET_ACCESS_KEY": settings.minio_secret_key,
        "MINIO_ENDPOINT": settings.minio_endpoint,
        "MINIO_BUCKET": settings.minio_bucket,
    }
    # Server Postgres: CLI membaca DATACONTRACT_POSTGRES_* (menimpa host/port/database di kontrak).
    pg = conninfo_to_dict(settings.postgres_dsn)
    env |= {
        "DATACONTRACT_POSTGRES_USERNAME": pg.get("user", ""),
        "DATACONTRACT_POSTGRES_PASSWORD": pg.get("password", ""),
        "DATACONTRACT_POSTGRES_HOST": pg.get("host", "localhost"),
        "DATACONTRACT_POSTGRES_PORT": str(pg.get("port", 5432)),
        "DATACONTRACT_POSTGRES_DATABASE": pg.get("dbname", ""),
    }
    try:
        with _temp_env(env):
            run = _run_with_timeout(contract_path, timeout)
        checks = run.checks or []
        failed = [
            {"name": c.name, "field": c.field, "result": c.result.value}
            for c in checks
            if c.result.value in BAD_RESULTS
        ]
        n_passed = sum(c.result.value == "passed" for c in checks)
        passed = not failed and run.result.value in OK_RESULTS and n_passed > 0
        details = {
            "checks": len(checks),
            "passed": n_passed,
            "warnings": sum(c.result.value == "warning" for c in checks),
            "failed": failed,
            "run_result": run.result.value,
        }
    except Exception as exc:  # noqa: BLE001 - gerbang harus mencatat FAILED untuk crash apa pun
        passed, details = False, {"error": _error(exc)}
    _record(settings.postgres_dsn, run_id, meta, passed, details)
    return passed
