"""Idempotency end-to-end: run_all dua kali pada data nyata harus menghasilkan keadaan identik."""

import hashlib
import uuid
from datetime import datetime
from decimal import Decimal

import polars as pl
import psycopg
import pytest

from retail_pipeline import load, run, storage
from retail_pipeline.config import Settings

pytestmark = pytest.mark.integration

INGEST_DATE = "2011-12-09"
FAKE_MONTH = "2099-01"
# Kolom bisnis per tabel; run_id dan loaded_at (metadata loader) sengaja dikecualikan.
SALES_COLS = "invoice, stock_code, description, quantity, invoice_ts, price, customer_id, country, invoice_month"


def _snapshot() -> dict:
    snap = {}
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        tables = conn.execute(
            "SELECT table_schema, table_name FROM information_schema.tables "
            "WHERE table_schema IN ('raw_lake', 'marts') AND table_type = 'BASE TABLE' ORDER BY 1, 2"
        ).fetchall()
        for schema, table in tables:
            cols = SALES_COLS if (schema, table) == ("raw_lake", "sales") else None
            if cols is None:
                cols = ", ".join(
                    r[0]
                    for r in conn.execute(
                        "SELECT column_name FROM information_schema.columns "
                        "WHERE table_schema = %s AND table_name = %s ORDER BY ordinal_position",
                        (schema, table),
                    )
                )
            n, digest = conn.execute(
                f"SELECT count(*), coalesce(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') "
                f"FROM (SELECT {cols} FROM {schema}.{table}) t"
            ).fetchone()
            snap[f"{schema}.{table}"] = (n, digest)
        snap["revenue_fact"] = conn.execute("SELECT sum(revenue) FROM marts.fact_sales").fetchone()[0]
    return snap


def _parquet_hashes() -> dict:
    s3 = storage.get_s3()
    bucket = Settings.from_env().minio_bucket
    out = {}
    for key in storage.list_keys("processed/"):
        out[key] = hashlib.sha256(s3.get_object(Bucket=bucket, Key=key)["Body"].read()).hexdigest()
    return out


@pytest.fixture
def idem_run_ids():
    """Kumpulkan run_id tes; run_all menulis ops.reject_reasons, ops.dq_results, dan ops.contract_results per run_id, jadi dihapus saat teardown."""
    ids: list[str] = []
    yield ids
    if ids:
        with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
            conn.execute("DELETE FROM ops.reject_reasons WHERE run_id = ANY(%s)", (ids,))
            conn.execute("DELETE FROM ops.dq_results WHERE run_id = ANY(%s)", (ids,))
            conn.execute("DELETE FROM ops.contract_results WHERE run_id = ANY(%s)", (ids,))


def test_idempotency_two_runs_identical(idem_run_ids):
    first_id, second_id = (f"test-idem-{uuid.uuid4().hex[:8]}" for _ in range(2))
    idem_run_ids.extend([first_id, second_id])
    assert run.run_all(INGEST_DATE, first_id) == "SUCCESS"
    snap1, files1 = _snapshot(), _parquet_hashes()
    assert run.run_all(INGEST_DATE, second_id) == "SUCCESS"
    snap2, files2 = _snapshot(), _parquet_hashes()
    assert snap1 == snap2
    assert files1 and files1 == files2
    assert snap1["raw_lake.sales"][0] == 776_579
    assert snap1["revenue_fact"] == Decimal("17068582.72")


@pytest.fixture
def fake_month():
    prefix = f"test_processed/{uuid.uuid4().hex[:8]}"
    yield prefix
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        conn.execute("DELETE FROM raw_lake.sales WHERE invoice_month = %s", (FAKE_MONTH,))
    s3 = storage.get_s3()
    for key in storage.list_keys(prefix + "/"):
        s3.delete_object(Bucket=Settings.from_env().minio_bucket, Key=key)


def _count_all() -> int:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        return conn.execute("SELECT count(*) FROM raw_lake.sales").fetchone()[0]


def _count(month: str) -> int:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        return conn.execute("SELECT count(*) FROM raw_lake.sales WHERE invoice_month = %s", (month,)).fetchone()[0]


def test_reload_month_no_duplicates_and_absent_month_cleared(fake_month):
    import io

    df = pl.DataFrame(
        {
            "invoice": ["X1", "X2"],
            "stock_code": ["A1", "A1"],
            "description": ["t", "t"],
            "quantity": [1, 2],
            "invoice_ts": [datetime(2099, 1, 15, 10)] * 2,
            "price": [Decimal("1.50")] * 2,
            "customer_id": [1, 2],
            "country": ["UK", "UK"],
            "invoice_month": [FAKE_MONTH] * 2,
        },
        schema_overrides={"price": pl.Decimal(10, 2)},
    )
    buf = io.BytesIO()
    df.write_parquet(buf)
    storage.put_bytes(f"{fake_month}/year=2099/month=01/part.parquet", buf.getvalue())
    assert load.load_month(FAKE_MONTH, "t1", processed_prefix=fake_month) == 2
    assert load.load_month(FAKE_MONTH, "t2", processed_prefix=fake_month) == 2
    assert _count(FAKE_MONTH) == 2  # tidak menggandakan
    # Bulan ada di raw_lake tetapi tidak ada di processed/ nyata -> load_all_months harus mengosongkannya.
    before = _count_all()
    run.load_all_months("t3")
    assert _count(FAKE_MONTH) == 0
    assert _count_all() == before - 2
