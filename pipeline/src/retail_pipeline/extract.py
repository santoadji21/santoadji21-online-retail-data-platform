"""Fase 1: unggah CSV sumber ke zona bronze/ (immutable) beserta metadata hash."""

import csv
import hashlib
import json
from pathlib import Path

from retail_pipeline import storage
from retail_pipeline.config import BRONZE_PREFIX


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def count_data_rows(csv_path: Path) -> int:
    """Jumlah record data (header tidak dihitung); sel berkutip multi-baris dihitung benar."""
    with Path(csv_path).open("r", newline="", encoding="utf-8") as fh:
        reader = csv.reader(fh)
        next(reader, None)
        return sum(1 for _ in reader)


def extract_to_bronze(csv_path: Path, zip_path: Path, ingest_date: str) -> dict:
    csv_path, zip_path = Path(csv_path), Path(zip_path)
    prefix = f"{BRONZE_PREFIX}/ingest_date={ingest_date}"
    key = f"{prefix}/online_retail_ii.csv"
    meta_key = f"{prefix}/_meta.json"

    csv_sha = sha256_file(csv_path)
    zip_sha = sha256_file(zip_path)
    rows = count_data_rows(csv_path)
    result = {"key": key, "csv_sha256": csv_sha, "zip_sha256": zip_sha, "rows": rows, "skipped": False}

    # bronze/ immutable: isi berbeda pada ingest_date yang sama adalah error.
    if storage.exists(meta_key):
        existing = json.loads(storage.get_bytes(meta_key))
        if existing["csv_sha256"] == csv_sha:
            return {**result, "skipped": True}
        raise ValueError(
            f"bronze/ immutable: ingest_date {ingest_date} sudah ada dengan isi berbeda "
            f"(SHA-256 tersimpan {existing['csv_sha256'][:12]}, berkas baru {csv_sha[:12]})"
        )
    if storage.exists(key) and hashlib.sha256(storage.get_bytes(key)).hexdigest() != csv_sha:
        raise ValueError(f"bronze/ immutable: ingest_date {ingest_date} sudah ada dengan isi berbeda")

    if not storage.exists(key):
        storage.put_bytes(key, csv_path.read_bytes())
    meta = {"csv_sha256": csv_sha, "zip_sha256": zip_sha, "rows": rows, "ingest_date": ingest_date}
    storage.put_bytes(meta_key, json.dumps(meta, indent=2).encode())  # meta terakhir = penanda selesai
    return result
