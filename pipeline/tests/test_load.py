"""Tes load ke raw_lake. Memakai bulan fiktif (2098-xx/2099-xx) dan prefix `test_processed/<id>`
di MinIO supaya data processed/ dan raw_lake nyata tidak tersentuh; fixture membersihkan keduanya."""

import io
import uuid
from datetime import datetime
from decimal import Decimal

import polars as pl
import psycopg
import pytest

from retail_pipeline import load, run_log, storage
from retail_pipeline.config import Settings

pytestmark = pytest.mark.integration

TEST_MONTHS = ("2098-12", "2099-01", "2099-02")
SCHEMA = {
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


def _frame(month: str, n: int, price: str = "2.50", ts: datetime | None = None) -> pl.DataFrame:
    ts = ts or datetime.fromisoformat(f"{month}-15T10:00:00")
    return pl.DataFrame(
        {
            "invoice": [f"INV{i}" for i in range(n)],
            "stock_code": ["A1"] * n,
            "description": ["thing"] * n,
            "quantity": [2] * n,
            "invoice_ts": [ts] * n,
            "price": [Decimal(price)] * n,
            "customer_id": [100 + i for i in range(n)],
            "country": ["UK"] * n,
            "invoice_month": [month] * n,
        },
        schema=SCHEMA,
    )


@pytest.fixture
def prefix():
    p = f"test_processed/{uuid.uuid4().hex}"
    yield p
    s3 = storage.get_s3()
    bucket = Settings.from_env().minio_bucket
    for obj in s3.list_objects_v2(Bucket=bucket, Prefix=p).get("Contents", []):
        s3.delete_object(Bucket=bucket, Key=obj["Key"])


@pytest.fixture(autouse=True)
def clean_tables():
    def wipe():
        with psycopg.connect(Settings.from_env().postgres_dsn) as c:
            c.execute("DELETE FROM raw_lake.sales WHERE invoice_month = ANY(%s)", (list(TEST_MONTHS),))
            c.execute("DELETE FROM ops.pipeline_run_log WHERE run_id LIKE 'test-%'")

    wipe()
    yield
    wipe()


def put(prefix: str, df: pl.DataFrame, month: str) -> None:
    year, mm = month.split("-")
    buf = io.BytesIO()
    df.write_parquet(buf)
    storage.put_bytes(f"{prefix}/year={year}/month={mm}/part.parquet", buf.getvalue())


def q(sql: str, *args):
    with psycopg.connect(Settings.from_env().postgres_dsn) as c:
        return c.execute(sql, args).fetchall()


def state(month: str):
    return q(
        "SELECT invoice, stock_code, description, quantity, invoice_ts, price, customer_id, country, invoice_month "
        "FROM raw_lake.sales WHERE invoice_month = %s ORDER BY invoice",
        month,
    )


def test_load_twice_same_count(prefix):
    put(prefix, _frame("2099-01", 5), "2099-01")
    assert load.load_month("2099-01", "test-1", prefix) == 5
    first = state("2099-01")
    assert load.load_month("2099-01", "test-2", prefix) == 5
    assert state("2099-01") == first
    assert len(first) == 5


def test_load_replaces_changed_partition(prefix):
    put(prefix, _frame("2099-01", 5), "2099-01")
    load.load_month("2099-01", "test-1", prefix)
    put(prefix, _frame("2099-01", 2, price="9.99"), "2099-01")
    assert load.load_month("2099-01", "test-2", prefix) == 2
    rows = state("2099-01")
    assert len(rows) == 2
    assert {r[5] for r in rows} == {Decimal("9.99")}


def test_other_months_untouched(prefix):
    put(prefix, _frame("2099-01", 3), "2099-01")
    put(prefix, _frame("2099-02", 4), "2099-02")
    load.load_month("2099-01", "test-1", prefix)
    load.load_month("2099-02", "test-1", prefix)
    put(prefix, _frame("2099-01", 1), "2099-01")
    load.load_month("2099-01", "test-2", prefix)
    assert len(state("2099-02")) == 4


def test_failed_insert_rolls_back_delete(prefix):
    put(prefix, _frame("2099-01", 5), "2099-01")
    load.load_month("2099-01", "test-1", prefix)
    before = state("2099-01")
    bad = _frame("2099-01", 3).with_columns(pl.when(pl.col("invoice") == "INV1").then(None).otherwise(pl.col("invoice")).alias("invoice"))
    put(prefix, bad, "2099-01")  # invoice NULL melanggar NOT NULL, gagal saat COPY setelah DELETE
    with pytest.raises(psycopg.Error):
        load.load_month("2099-01", "test-2", prefix)
    assert state("2099-01") == before


def test_empty_month_clears_partition(prefix):
    put(prefix, _frame("2099-01", 5), "2099-01")
    load.load_month("2099-01", "test-1", prefix)
    assert load.load_month("2099-01", "test-2", prefix + "/kosong") == 0
    assert state("2099-01") == []


def test_wrong_column_type_fails_and_keeps_data(prefix):
    put(prefix, _frame("2099-01", 5), "2099-01")
    load.load_month("2099-01", "test-1", prefix)
    before = state("2099-01")
    wrong = _frame("2099-01", 3).with_columns(pl.col("quantity").cast(pl.String))
    put(prefix, wrong, "2099-01")
    with pytest.raises(ValueError, match="quantity"):
        load.load_month("2099-01", "test-2", prefix)
    assert state("2099-01") == before


def test_db_rejects_wrong_type_even_without_schema_check(prefix):
    # Lapis kedua: tabel bertipe kuat. Nilai di luar integer 32-bit ditolak Postgres dan DELETE dibatalkan.
    put(prefix, _frame("2099-01", 5), "2099-01")
    load.load_month("2099-01", "test-1", prefix)
    before = state("2099-01")
    big = _frame("2099-01", 3).with_columns(pl.lit(2**40).cast(pl.Int64).alias("quantity"))
    put(prefix, big, "2099-01")
    with pytest.raises(psycopg.Error):
        load.load_month("2099-01", "test-2", prefix)
    assert state("2099-01") == before


def test_invoice_month_mismatch_rejected(prefix):
    put(prefix, _frame("2099-02", 3), "2099-01")
    with pytest.raises(ValueError, match="invoice_month"):
        load.load_month("2099-01", "test-1", prefix)


def test_month_boundary_naive_timestamp(prefix):
    put(prefix, _frame("2098-12", 1, ts=datetime(2098, 12, 31, 23, 59)), "2098-12")
    put(prefix, _frame("2099-01", 1, ts=datetime(2099, 1, 1, 0, 0)), "2099-01")
    load.load_month("2098-12", "test-1", prefix)
    load.load_month("2099-01", "test-1", prefix)
    got = q(
        "SELECT invoice_month, invoice_ts::text FROM raw_lake.sales WHERE invoice_month = ANY(%s) ORDER BY invoice_ts",
        ["2098-12", "2099-01"],
    )
    assert got == [("2098-12", "2098-12-31 23:59:00"), ("2099-01", "2099-01-01 00:00:00")]


def test_bad_month_format():
    with pytest.raises(ValueError):
        load.load_month("2099-13", "test-1")


def test_run_log_start_finish():
    run_log.start("test-rl", "load_silver_to_pg")
    (status,) = q("SELECT status FROM ops.pipeline_run_log WHERE run_id = 'test-rl'")[0]
    assert status == "RUNNING"
    run_log.finish("test-rl", "load_silver_to_pg", "SUCCESS", {"rows": 3})
    rows = q("SELECT status, finished_at IS NOT NULL, details->>'rows' FROM ops.pipeline_run_log WHERE run_id = 'test-rl'")
    assert rows == [("SUCCESS", True, "3")]
