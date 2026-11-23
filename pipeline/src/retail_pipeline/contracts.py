"""Fase 3: validasi data terhadap kontrak ODCS lewat datacontract-cli, hasil ke ops.contract_results."""

import os
from pathlib import Path

import psycopg
import yaml
from datacontract.data_contract import DataContract
from psycopg.types.json import Jsonb

from retail_pipeline.config import Settings

BAD_RESULTS = {"failed", "error"}


def _s3_env() -> dict[str, str]:
    """Petakan kredensial MinIO dari .env ke variabel yang dibaca datacontract-cli (tidak ditulis ke kontrak)."""
    s = Settings.from_env()
    return {
        "DATACONTRACT_S3_ACCESS_KEY_ID": s.minio_access_key,
        "DATACONTRACT_S3_SECRET_ACCESS_KEY": s.minio_secret_key,
    }


def validate(contract_path: Path, run_id: str) -> bool:
    """Jalankan `datacontract test`, tulis satu baris ke ops.contract_results, kembalikan lulus/tidak.

    Lulus bila tidak ada cek berstatus failed/error. Cek tipe Parquet berstatus warning
    ("not supported yet" di CLI) tidak menggagalkan, tetapi dicatat jumlahnya di details.
    """
    contract_path = Path(contract_path)
    meta = yaml.safe_load(contract_path.read_text())
    os.environ.update(_s3_env())
    settings = Settings.from_env()  # juga memastikan MINIO_ENDPOINT/MINIO_BUCKET ada untuk ${...} di kontrak
    os.environ.setdefault("MINIO_ENDPOINT", settings.minio_endpoint)
    os.environ.setdefault("MINIO_BUCKET", settings.minio_bucket)

    run = DataContract(data_contract_file=str(contract_path)).test()
    checks = run.checks or []
    failed = [
        {"name": c.name, "field": c.field, "result": c.result.value, "reason": c.reason}
        for c in checks
        if c.result.value in BAD_RESULTS
    ]
    passed = not failed and run.result.value not in BAD_RESULTS
    details = {
        "checks": len(checks),
        "passed": sum(c.result.value == "passed" for c in checks),
        "warnings": sum(c.result.value == "warning" for c in checks),
        "failed": failed,
        "run_result": run.result.value,
    }
    with psycopg.connect(settings.postgres_dsn) as conn:
        conn.execute(
            "INSERT INTO ops.contract_results (run_id, contract, version, status, details) VALUES (%s, %s, %s, %s, %s)",
            (run_id, meta["name"], meta["version"], "PASSED" if passed else "FAILED", Jsonb(details)),
        )
    return passed
