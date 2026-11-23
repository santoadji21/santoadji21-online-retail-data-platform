"""Fase 4: Parquet processed -> raw_lake.sales, idempotent per partisi bulan."""

import io
import re

import polars as pl
import psycopg

from retail_pipeline import storage
from retail_pipeline.config import Settings

PROCESSED_PREFIX = "processed"
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")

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


def load_month(month: str, run_id: str, processed_prefix: str = PROCESSED_PREFIX) -> int:
    """Ganti seluruh partisi `month` (YYYY-MM) di raw_lake.sales dengan isi Parquet-nya.

    DELETE + COPY dalam satu transaksi: gagal di tengah berarti DELETE ikut batal. Bila Parquet
    bulan itu tidak ada (tidak ada baris lolos clean), partisi dikosongkan. Mengembalikan jumlah baris.
    `processed_prefix` hanya untuk tes (data uji di prefix terpisah); produksi memakai default.
    """
    if not MONTH_RE.fullmatch(month):
        raise ValueError(f"format bulan harus YYYY-MM: {month!r}")
    df = _read_partition(month, processed_prefix)

    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        with conn.transaction():
            conn.execute("DELETE FROM raw_lake.sales WHERE invoice_month = %s", (month,))
            if df is None or df.height == 0:
                return 0
            cols = ", ".join(COLUMNS)
            with conn.cursor() as cur, cur.copy(f"COPY raw_lake.sales ({cols}, run_id) FROM STDIN") as copy:
                for row in df.select(COLUMNS).iter_rows():
                    copy.write_row((*row, run_id))
            return df.height
