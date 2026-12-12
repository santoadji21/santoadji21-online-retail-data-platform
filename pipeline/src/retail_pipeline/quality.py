"""Fase 8: rekonsiliasi lengkap (PLAN bagian 12), hasil ditulis ke ops.dq_results.

Angka lake dihitung ulang dari objek di MinIO (bukan dari hasil cache run_clean), lalu dibandingkan
dengan tabel di Postgres. Hanya angka agregat yang disimpan; tidak ada data baris.
"""

import io
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

import polars as pl
import psycopg

from retail_pipeline import clean, storage
from retail_pipeline.config import DEFAULT_INGEST_DATE, GOLD_SCHEMA, Settings


@dataclass(frozen=True)
class CheckResult:
    check_name: str
    status: Literal["PASS", "FAIL"]
    expected: Decimal
    actual: Decimal


def _check(name: str, expected, actual) -> CheckResult:
    e, a = Decimal(expected or 0), Decimal(actual or 0)
    return CheckResult(name, "PASS" if e == a else "FAIL", e, a)


def run_status(results: list[CheckResult]) -> str:
    return "FAILED" if any(r.status == "FAIL" for r in results) else "SUCCESS"


def _read_prefix(prefix: str) -> list[pl.DataFrame]:
    return [pl.read_parquet(io.BytesIO(storage.get_bytes(k))) for k in storage.list_keys(prefix + "/")]


def _lake_numbers(ingest_date: str) -> dict:
    bronze = clean._read_bronze(ingest_date)
    b_q, b_r = clean._totals(bronze, "Quantity", "Price")
    p_rows = p_q = 0
    p_r = Decimal(0)
    for df in _read_prefix(clean.SILVER_PREFIX):
        p_rows += df.height
        p_q += int(df["quantity"].sum() or 0)
        p_r += (df["quantity"].cast(pl.Decimal(18, 6)) * df["price"].cast(clean.PRICE_PARSE)).sum() or Decimal(0)
    j_rows = j_q = 0
    j_r = Decimal(0)
    for df in _read_prefix(clean.QUARANTINE_PREFIX):
        q, r = clean._totals(df, "Quantity", "Price")
        j_rows, j_q, j_r = j_rows + df.height, j_q + q, j_r + r
    return {
        "bronze": (bronze.height, b_q, b_r),
        "silver": (p_rows, p_q, p_r),
        "quarantine": (j_rows, j_q, j_r),
    }


def _one(conn: psycopg.Connection, sql: str):
    return conn.execute(sql).fetchone()


def _db_checks(conn: psycopg.Connection, lake: dict, gold: str = GOLD_SCHEMA) -> list[CheckResult]:
    p_rows, _, p_rev = lake["silver"]
    db_rows, db_rev = _one(conn, "SELECT count(*), coalesce(sum(quantity * price), 0) FROM silver.sales")
    out = [_check("silver_lake_to_db_rows", p_rows, db_rows), _check("silver_lake_to_db_revenue", p_rev, db_rev)]

    stg_rev, stg_rows = _one(conn, "SELECT coalesce(sum(line_revenue), 0), count(*) FROM silver.stg_sales")
    fact_rev, fact_rows = _one(conn, f"SELECT coalesce(sum(revenue), 0), count(*) FROM {gold}.fact_sales")
    out += [
        _check("silver_to_fact_revenue", stg_rev, fact_rev),
        _check("silver_to_fact_rows", stg_rows, fact_rows),
    ]
    for table in ("daily_sales", "monthly_sales", "country_summary", "customer_summary"):
        (rev,) = _one(conn, f"SELECT coalesce(sum(revenue), 0) FROM {gold}.{table}")
        out.append(_check(f"gold_{table}_revenue", fact_rev, rev))
    for (year_type,) in conn.execute(
        "SELECT unnest(array['calendar', 'fiscal', 'retail']) ORDER BY 1"
    ).fetchall():
        (rev,) = conn.execute(
            f"SELECT coalesce(sum(revenue), 0) FROM {gold}.yearly_sales WHERE year_type = %s", (year_type,)
        ).fetchone()
        out.append(_check(f"yearly_{year_type}_revenue", fact_rev, rev))
    (missing,) = _one(
        conn,
        f"SELECT count(*) FROM (SELECT DISTINCT date_key FROM {gold}.fact_sales) f "
        f"WHERE NOT EXISTS (SELECT 1 FROM {gold}.dim_retail_calendar c WHERE c.date_key = f.date_key)",
    )
    out.append(_check("calendar_coverage", 0, missing))
    return out


def _compute(conn: psycopg.Connection, ingest_date: str, gold: str = GOLD_SCHEMA) -> list[CheckResult]:
    lake = _lake_numbers(ingest_date)
    (r_rows, r_q, r_r), (p_rows, p_q, p_r), (j_rows, j_q, j_r) = lake["bronze"], lake["silver"], lake["quarantine"]
    results = [
        _check("rows", r_rows, p_rows + j_rows),
        _check("quantity", r_q, p_q + j_q),
        _check("revenue", r_r, p_r + j_r),
    ]
    return results + _tier_table_checks(conn, lake, ingest_date) + _db_checks(conn, lake, gold)


def _tier_table_checks(conn: psycopg.Connection, lake: dict, ingest_date: str) -> list[CheckResult]:
    """Berkas lake vs tabel tier di Postgres, dan bronze = silver + quarantine di dalam database (jumlah baris)."""
    (bronze_db,) = conn.execute(
        "SELECT count(*) FROM bronze.sales_raw WHERE ingest_date = %s", (ingest_date,)
    ).fetchone()
    (silver_db,) = _one(conn, "SELECT count(*) FROM silver.sales")
    (quarantine_db,) = _one(conn, "SELECT count(*) FROM silver.quarantine")
    return [
        _check("bronze_lake_to_db_rows", lake["bronze"][0], bronze_db),
        _check("quarantine_lake_to_db_rows", lake["quarantine"][0], quarantine_db),
        _check("bronze_to_silver_db_rows", bronze_db, silver_db + quarantine_db),
    ]


def reconcile(
    run_id: str,
    ingest_date: str = DEFAULT_INGEST_DATE,
    conn: psycopg.Connection | None = None,
    gold_schema: str = GOLD_SCHEMA,
) -> list[CheckResult]:
    """Hitung semua cek dan tulis ke ops.dq_results.

    `gold_schema`: pipeline memeriksa kandidat `gold_next` sebelum dipublikasikan (write-audit-publish, PLAN 14.2).

    `conn` opsional: bila diberikan (tes), baca dan tulis lewat koneksi itu tanpa commit,
    sehingga perubahan sementara pada tabel bisa di-rollback oleh pemanggil.
    """
    own = conn is None
    c = psycopg.connect(Settings.from_env().postgres_dsn) if own else conn
    try:
        results = _compute(c, ingest_date, gold_schema)
        with c.cursor() as cur:
            # Idempotent per run_id: retry Airflow memakai run_id sama, hasil lama diganti, bukan ditambah.
            cur.execute("DELETE FROM ops.dq_results WHERE run_id = %s", (run_id,))
            cur.executemany(
                "INSERT INTO ops.dq_results (run_id, check_name, status, expected, actual) VALUES (%s, %s, %s, %s, %s)",
                [(run_id, r.check_name, r.status, r.expected, r.actual) for r in results],
            )
        if own:
            c.commit()
        return results
    finally:
        if own:
            c.close()
