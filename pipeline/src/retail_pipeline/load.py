"""Fase 4: berkas lake (MinIO) -> tabel Postgres per tier, idempotent.

- Parquet silver -> silver.sales, per partisi bulan (DELETE + COPY satu transaksi).
- Parquet quarantine -> silver.quarantine, per partisi bulan (sama).
- CSV bronze -> bronze.sales_raw, sekali per ingest_date (immutable seperti berkasnya).
"""

import io
import json
import re

import polars as pl
import psycopg

from retail_pipeline import clean, storage
from retail_pipeline.config import BRONZE_PREFIX, QUARANTINE_PREFIX, SILVER_PREFIX, Settings
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
# Quarantine juga punya partisi 0000-00 untuk baris yang tanggalnya tidak terbaca.
QUARANTINE_MONTH_RE = re.compile(r"^(\d{4}-(0[1-9]|1[0-2])|0000-00)$")
# Kolom sumber CSV (clean.RAW_COLUMNS) -> nama kolom tabel bronze.sales_raw / silver.quarantine, urutan sama.
RAW_DB_COLUMNS = ["invoice", "stock_code", "description", "quantity", "invoice_date", "price", "customer_id", "country"]

# Skema Parquet yang diharapkan dari clean; ketidakcocokan menggagalkan load sebelum DB disentuh.
EXPECTED_SCHEMA = {
    "invoice": pl.String,
    "stock_code": pl.String,
    "description": pl.String,
    "quantity": pl.Int64,
    "invoice_ts": pl.Datetime,
    "price": pl.Decimal(10, 2),
    "customer_id": pl.Int64,
    "country": pl.String,
    "invoice_month": pl.String,
}
COLUMNS = list(EXPECTED_SCHEMA)


def _check_schema(df: pl.DataFrame, month: str) -> None:
    for col, want in EXPECTED_SCHEMA.items():
        if col not in df.columns:
            raise ValueError(f"kolom {col} tidak ada di Parquet {month}")
        got = df.schema[col]
        ok = got == want and not (want == pl.Datetime and got.time_zone is not None)
        if not ok:
            raise ValueError(f"tipe kolom {col} salah di {month}: {got}, diharapkan {want}")
    bad = df.filter(pl.col("invoice_month") != month).height
    if bad:
        raise ValueError(f"{bad} baris di Parquet {month} punya invoice_month lain")


def _read_partition(month: str, prefix: str) -> pl.DataFrame | None:
    year, mm = month.split("-")
    key = f"{prefix}/year={year}/month={mm}/part.parquet"
    if not storage.exists(key):
        return None
    df = pl.read_parquet(io.BytesIO(storage.get_bytes(key)))
    _check_schema(df, month)
    return df


def load_month(month: str, run_id: str, silver_prefix: str = SILVER_PREFIX) -> int:
    """Ganti seluruh partisi `month` (YYYY-MM) di silver.sales dengan isi Parquet-nya.

    DELETE + COPY dalam satu transaksi: gagal di tengah berarti DELETE ikut batal. Bila Parquet
    bulan itu tidak ada (tidak ada baris lolos clean), partisi dikosongkan. Mengembalikan jumlah baris.
    `silver_prefix` hanya untuk tes (data uji di prefix terpisah); produksi memakai default.
    """
    if not MONTH_RE.fullmatch(month):
        raise ValueError(f"format bulan harus YYYY-MM: {month!r}")
    df = _read_partition(month, silver_prefix)

    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        with conn.transaction():
            conn.execute("DELETE FROM silver.sales WHERE invoice_month = %s", (month,))
            if df is None or df.height == 0:
                return 0
            cols = ", ".join(COLUMNS)
            with conn.cursor() as cur, cur.copy(f"COPY silver.sales ({cols}, run_id) FROM STDIN") as copy:
                for row in df.select(COLUMNS).iter_rows():
                    copy.write_row((*row, run_id))
            return df.height


def load_quarantine_month(month: str, run_id: str, quarantine_prefix: str = QUARANTINE_PREFIX) -> int:
    """Ganti partisi `month` di silver.quarantine dengan isi Parquet quarantine bulan itu (DELETE + COPY, satu transaksi).

    Nilai sumber disimpan apa adanya (teks), karena sebagian baris justru ditolak sebab tidak terparse.
    """
    if not QUARANTINE_MONTH_RE.fullmatch(month):
        raise ValueError(f"format bulan quarantine harus YYYY-MM atau 0000-00: {month!r}")
    year, mm = month.split("-")
    key = f"{quarantine_prefix}/year={year}/month={mm}/part.parquet"
    df = pl.read_parquet(io.BytesIO(storage.get_bytes(key))) if storage.exists(key) else None
    if df is not None:
        missing = [c for c in [*clean.RAW_COLUMNS, "reject_reason"] if c not in df.columns]
        if missing:
            raise ValueError(f"kolom {missing} tidak ada di Parquet quarantine {month}")
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        with conn.transaction():
            conn.execute("DELETE FROM silver.quarantine WHERE partition_month = %s", (month,))
            if df is None or df.height == 0:
                return 0
            cols = ", ".join([*RAW_DB_COLUMNS, "reject_reason", "partition_month", "run_id"])
            with conn.cursor() as cur, cur.copy(f"COPY silver.quarantine ({cols}) FROM STDIN") as copy:
                for row in df.select([*clean.RAW_COLUMNS, "reject_reason"]).iter_rows():
                    copy.write_row((*row, month, run_id))
            return df.height


def load_bronze(ingest_date: str) -> dict:
    """Salin CSV bronze `ingest_date` ke bronze.sales_raw, sekali saja.

    Berkas di MinIO adalah sumber kebenaran; tabel ini salinan apa adanya (semua kolom teks) dengan nomor baris dan
    SHA-256 berkas. Sudah ada dengan hash dan jumlah baris sama -> dilewati. Hash berbeda -> galat (bronze immutable).
    Jumlah baris berbeda dengan hash sama -> galat (jangan menambal diam-diam). Satu transaksi dengan advisory lock,
    jadi dua run paralel tidak memuat ganda.
    """
    prefix = f"{BRONZE_PREFIX}/ingest_date={ingest_date}"
    meta = json.loads(storage.get_bytes(f"{prefix}/_meta.json"))
    sha, expected = meta["csv_sha256"], int(meta["rows"])
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        with conn.transaction():
            conn.execute("SELECT pg_advisory_xact_lock(hashtext('bronze.sales_raw:' || %s))", (ingest_date,))
            n, hashes = conn.execute(
                "SELECT count(*), array_agg(DISTINCT source_sha256) FROM bronze.sales_raw WHERE ingest_date = %s",
                (ingest_date,),
            ).fetchone()
            if n:
                if hashes != [sha]:
                    raise ValueError(f"bronze immutable: bronze.sales_raw {ingest_date} berasal dari berkas lain")
                if n != expected:
                    raise ValueError(f"bronze.sales_raw {ingest_date}: {n} baris, berkas {expected} baris")
                return {"rows": n, "skipped": True}
            df = clean._read_bronze(ingest_date)
            if df.height != expected:
                raise ValueError(f"CSV bronze {ingest_date}: {df.height} baris, _meta.json {expected} baris")
            cols = ", ".join([*RAW_DB_COLUMNS, "ingest_date", "source_row_number", "source_sha256"])
            with conn.cursor() as cur, cur.copy(f"COPY bronze.sales_raw ({cols}) FROM STDIN") as copy:
                for i, row in enumerate(df.select(clean.RAW_COLUMNS).iter_rows(), start=1):
                    copy.write_row((*row, ingest_date, i, sha))
            return {"rows": df.height, "skipped": False}
