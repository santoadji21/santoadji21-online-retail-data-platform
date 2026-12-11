"""Tes tabel tier bronze.sales_raw dan silver.quarantine (PLAN bagian 6).

Unit: validasi masukan tanpa DB. Integrasi: memakai prefix MinIO terpisah (`test_bronze/<id>`, `test_quarantine/<id>`)
dan tanggal/bulan fiktif (2099), sehingga berkas bronze/quarantine dan baris nyata tidak tersentuh; fixture
membersihkan keduanya.
"""

import hashlib
import io
import json
import uuid

import polars as pl
import psycopg
import pytest

from retail_pipeline import clean, load, storage
from retail_pipeline.config import Settings

FAKE_DATE = "2099-01-15"
FAKE_MONTHS = ("2099-01", "2099-02")

ROWS: list[list[str | None]] = [
    ["536365", " 85123a ", "WHITE HANGING HEART", "6", "2099-01-15 08:26:00", "2.55", "17850.0", "United Kingdom"],
    ["C536379", "D", "Discount", "-1", "2099-01-15 09:41:00", "27.50", "14527.0", "United Kingdom"],
    # Customer ID hilang: di CSV sumber ditulis tanpa kutip (,,) sehingga terbaca null, seperti data asli.
    ["536370", "22728", "ALARM CLOCK", "24", "2099-01-15 08:45:00", "3.75", None, "France"],
]


# --- unit: tanpa DB ---
@pytest.mark.parametrize("month", ["2099-13", "2099-1", "99-01", "", "0000-0"])
def test_quarantine_month_format_rejected(month):
    with pytest.raises(ValueError, match="format bulan quarantine"):
        load.load_quarantine_month(month, "rid")


def test_quarantine_month_regex_accepts_unparseable_partition():
    assert load.QUARANTINE_MONTH_RE.fullmatch("0000-00")
    assert load.QUARANTINE_MONTH_RE.fullmatch("2011-12")


def test_raw_db_columns_follow_source_order():
    # Kolom tabel tier harus urutan yang sama dengan kolom CSV sumber (COPY bergantung pada urutan).
    assert len(load.RAW_DB_COLUMNS) == len(clean.RAW_COLUMNS) == 8


# --- integrasi ---
def _dsn() -> str:
    return Settings.from_env().postgres_dsn


def _wipe_prefix(prefix: str) -> None:
    s3, bucket = storage.get_s3(), Settings.from_env().minio_bucket
    for obj in s3.list_objects_v2(Bucket=bucket, Prefix=prefix).get("Contents", []):
        s3.delete_object(Bucket=bucket, Key=obj["Key"])


@pytest.fixture
def bronze_prefix(monkeypatch):
    p = f"test_bronze/{uuid.uuid4().hex}"
    monkeypatch.setattr(load, "BRONZE_PREFIX", p)
    monkeypatch.setattr(clean, "BRONZE_PREFIX", p)

    def wipe_rows():
        with psycopg.connect(_dsn()) as c:
            c.execute("DELETE FROM bronze.sales_raw WHERE ingest_date = %s", (FAKE_DATE,))

    wipe_rows()
    yield p
    wipe_rows()
    _wipe_prefix(p)


def _put_bronze(prefix: str, rows: list[list[str | None]], sha: str | None = None, meta_rows: int | None = None) -> str:
    buf = io.StringIO()
    pl.DataFrame([dict(zip(clean.RAW_COLUMNS, r, strict=True)) for r in rows], schema=dict.fromkeys(clean.RAW_COLUMNS, pl.String)).write_csv(buf)
    data = buf.getvalue().encode()
    sha = sha or hashlib.sha256(data).hexdigest()
    storage.put_bytes(f"{prefix}/ingest_date={FAKE_DATE}/online_retail_ii.csv", data)
    meta = {"csv_sha256": sha, "rows": meta_rows if meta_rows is not None else len(rows), "ingest_date": FAKE_DATE}
    storage.put_bytes(f"{prefix}/ingest_date={FAKE_DATE}/_meta.json", json.dumps(meta).encode())
    return sha


def _bronze_rows():
    with psycopg.connect(_dsn()) as c:
        return c.execute(
            "SELECT source_row_number, invoice, stock_code, customer_id, source_sha256 FROM bronze.sales_raw "
            "WHERE ingest_date = %s ORDER BY source_row_number",
            (FAKE_DATE,),
        ).fetchall()


@pytest.mark.integration
def test_bronze_loaded_as_is_then_skipped(bronze_prefix):
    sha = _put_bronze(bronze_prefix, ROWS)
    assert load.load_bronze(FAKE_DATE) == {"rows": 3, "skipped": False}
    rows = _bronze_rows()
    # Apa adanya: spasi dan huruf kecil StockCode tidak dinormalisasi, Customer ID kosong tetap kosong (null).
    assert rows == [
        (1, "536365", " 85123a ", "17850.0", sha),
        (2, "C536379", "D", "14527.0", sha),
        (3, "536370", "22728", None, sha),
    ]
    assert load.load_bronze(FAKE_DATE) == {"rows": 3, "skipped": True}
    assert _bronze_rows() == rows


@pytest.mark.integration
def test_bronze_refuses_different_file_for_same_date(bronze_prefix):
    _put_bronze(bronze_prefix, ROWS)
    load.load_bronze(FAKE_DATE)
    before = _bronze_rows()
    _put_bronze(bronze_prefix, ROWS[:2], sha="f" * 64)
    with pytest.raises(ValueError, match="bronze immutable"):
        load.load_bronze(FAKE_DATE)
    assert _bronze_rows() == before


@pytest.mark.integration
def test_bronze_refuses_row_count_mismatch_with_meta(bronze_prefix):
    _put_bronze(bronze_prefix, ROWS, meta_rows=4)
    with pytest.raises(ValueError, match="_meta.json 4 baris"):
        load.load_bronze(FAKE_DATE)
    assert _bronze_rows() == []  # transaksi batal, tidak ada baris setengah jadi


@pytest.fixture
def quarantine_prefix():
    p = f"test_quarantine/{uuid.uuid4().hex}"

    def wipe_rows():
        with psycopg.connect(_dsn()) as c:
            c.execute("DELETE FROM silver.quarantine WHERE partition_month = ANY(%s)", (list(FAKE_MONTHS),))

    wipe_rows()
    yield p
    wipe_rows()
    _wipe_prefix(p)


def _put_quarantine(prefix: str, month: str, rows: list[list[str | None]], reasons: list[str]) -> None:
    year, mm = month.split("-")
    df = pl.DataFrame(
        [dict(zip(clean.RAW_COLUMNS, r, strict=True)) for r in rows], schema=dict.fromkeys(clean.RAW_COLUMNS, pl.String)
    ).with_columns(pl.Series("reject_reason", reasons))
    buf = io.BytesIO()
    df.write_parquet(buf)
    storage.put_bytes(f"{prefix}/year={year}/month={mm}/part.parquet", buf.getvalue())


def _quarantine_rows(month: str):
    with psycopg.connect(_dsn()) as c:
        return c.execute(
            "SELECT invoice, quantity, customer_id, reject_reason, run_id FROM silver.quarantine "
            "WHERE partition_month = %s ORDER BY invoice",
            (month,),
        ).fetchall()


@pytest.mark.integration
def test_quarantine_month_replaced_not_duplicated(quarantine_prefix):
    _put_quarantine(quarantine_prefix, "2099-01", ROWS[1:], ["cancelled_invoice", "missing_customer_id"])
    assert load.load_quarantine_month("2099-01", "test-q1", quarantine_prefix) == 2
    assert load.load_quarantine_month("2099-01", "test-q2", quarantine_prefix) == 2
    assert _quarantine_rows("2099-01") == [
        ("536370", "24", None, "missing_customer_id", "test-q2"),
        ("C536379", "-1", "14527.0", "cancelled_invoice", "test-q2"),
    ]
    # Bulan tanpa Parquet dikosongkan (mis. aturan clean berubah sehingga tidak ada lagi baris ditolak).
    assert load.load_quarantine_month("2099-02", "test-q3", quarantine_prefix) == 0
    assert _quarantine_rows("2099-02") == []
