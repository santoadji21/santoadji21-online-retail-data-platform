"""Fase 2: CSV bronze (semua teks) -> Parquet silver + quarantine, dengan rekonsiliasi bronze = silver + quarantine."""

import io
from decimal import Decimal

import polars as pl

from retail_pipeline import storage
from retail_pipeline.config import (
    BRONZE_PREFIX,
    QUARANTINE_PREFIX,
    QUARANTINE_STAGING_PREFIX,
    SILVER_PREFIX,
    SILVER_STAGING_PREFIX,
)

# StockCode non-produk (biaya/ongkir/penyesuaian/uji), dicocokkan persis setelah UPPER(TRIM).
NON_PRODUCT_CODES = frozenset(
    {
        "POST",  # ongkos kirim
        "DOT",  # dotcom postage
        "D",  # discount
        "M",  # manual
        "S",  # samples
        "B",  # adjust bad debt
        "C2",  # carriage
        "CRUK",  # CRUK commission
        "BANK CHARGES",
        "ADJUST",
        "ADJUST2",
        "AMAZONFEE",
        "PADS",  # pads to match all cushions (price 0.001)
        "TEST001",
        "TEST002",
    }
)

REASONS = (
    "unparseable_row",
    "cancelled_invoice",
    "non_positive_quantity",
    "missing_customer_id",
    "duplicate_row",
    "non_positive_price",
    "non_product_code",
)

RAW_COLUMNS = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]
PRICE_PARSE = pl.Decimal(18, 6)
TS_FORMAT = "%Y-%m-%d %H:%M:%S"


def clean_frame(df: pl.DataFrame) -> tuple[pl.DataFrame, pl.DataFrame]:
    """df: kolom teks seperti CSV mentah. Mengembalikan (silver, quarantine)."""
    s = pl.col
    norm = df.select(
        s("Invoice").str.strip_chars().alias("invoice"),
        s("StockCode").str.strip_chars().str.to_uppercase().alias("stock_code"),
        s("Description").str.strip_chars().alias("description"),
        s("Quantity").str.strip_chars().alias("qty_txt"),
        s("InvoiceDate").str.strip_chars().alias("ts_txt"),
        s("Price").str.strip_chars().alias("price_txt"),
        s("Customer ID").str.strip_chars().alias("cust_txt"),
        s("Country").str.strip_chars().alias("country"),
    )
    text_cols = norm.columns
    cust_f = s("cust_txt").replace("", None).cast(pl.Float64, strict=False)
    typed = norm.with_columns(
        s("qty_txt").cast(pl.Int64, strict=False).alias("quantity"),
        s("ts_txt").str.to_datetime(TS_FORMAT, strict=False).alias("invoice_ts"),
        s("price_txt").cast(PRICE_PARSE, strict=False).alias("price_exact"),
        # "12345.0" -> 12345; nilai non-integral ("12345.5") jadi null (ditolak missing_customer_id).
        pl.when(cust_f == cust_f.floor()).then(cust_f.cast(pl.Int64, strict=False)).alias("customer_id"),
        (pl.int_range(pl.len()).over(text_cols) > 0).alias("is_dup"),
    )
    reason = pl.coalesce(
        pl.when(s("quantity").is_null() | s("invoice_ts").is_null() | s("price_exact").is_null()).then(
            pl.lit("unparseable_row")
        ),
        pl.when(s("invoice").str.starts_with("C")).then(pl.lit("cancelled_invoice")),
        pl.when(s("quantity") <= 0).then(pl.lit("non_positive_quantity")),
        pl.when(s("customer_id").is_null()).then(pl.lit("missing_customer_id")),
        pl.when(s("is_dup")).then(pl.lit("duplicate_row")),
        pl.when(s("price_exact") <= 0).then(pl.lit("non_positive_price")),
        pl.when(s("stock_code").is_in(list(NON_PRODUCT_CODES))).then(pl.lit("non_product_code")),
    ).alias("reject_reason")
    typed = typed.with_columns(reason)

    silver = typed.filter(s("reject_reason").is_null()).select(
        "invoice",
        "stock_code",
        "description",
        "quantity",
        "invoice_ts",
        s("price_exact").cast(pl.Decimal(10, 2)).alias("price"),
        "customer_id",
        "country",
        s("invoice_ts").dt.strftime("%Y-%m").alias("invoice_month"),
    )
    quarantine = df.with_columns(typed["reject_reason"]).filter(s("reject_reason").is_not_null())
    return silver, quarantine


def _read_bronze(ingest_date: str) -> pl.DataFrame:
    key = f"{BRONZE_PREFIX}/ingest_date={ingest_date}/online_retail_ii.csv"
    return pl.read_csv(io.BytesIO(storage.get_bytes(key)), infer_schema=False)


def _revenue(qty: pl.Expr, price: pl.Expr) -> pl.Expr:
    return (qty.cast(pl.Decimal(18, 6)) * price.cast(PRICE_PARSE)).sum()


def _totals(df: pl.DataFrame, qty: str, price: str) -> tuple[int, Decimal]:
    """(SUM quantity, SUM quantity*price) dari kolom teks/angka; baris tak terparse dilewati."""
    q = pl.col(qty).cast(pl.Int64, strict=False)
    p = pl.col(price).cast(PRICE_PARSE, strict=False)
    r = df.select(q.sum().alias("q"), _revenue(q, p).alias("r"))
    return int(r["q"][0] or 0), r["r"][0] or Decimal(0)


def _write_partitions(df: pl.DataFrame, prefix: str, year_month: pl.Expr) -> None:
    df = df.with_columns(year_month.alias("_ym")).sort(df.columns)  # urutan baris deterministik
    for (ym,), part in df.group_by("_ym", maintain_order=True):
        year, month = (ym or "0000-00").split("-")
        buf = io.BytesIO()
        part.drop("_ym").write_parquet(buf, compression="zstd", statistics=False)
        storage.put_bytes(f"{prefix}/year={year}/month={month}/part.parquet", buf.getvalue())


def run_clean(
    ingest_date: str,
    silver_prefix: str = SILVER_STAGING_PREFIX,
    quarantine_prefix: str = QUARANTINE_STAGING_PREFIX,
) -> dict:
    """Bersihkan CSV bronze lalu tulis Parquet silver + quarantine ke prefix STAGING (write-audit-publish, PLAN 14.2).

    Staging dikosongkan dulu supaya bulan dari run lama tidak tersisa. Prefix hidup (silver/sales, quarantine/sales)
    baru berubah di publish_silver, sesudah validate_silver lulus.
    """
    bronze = _read_bronze(ingest_date)
    silver, quarantine = clean_frame(bronze)

    for prefix in (silver_prefix, quarantine_prefix):
        for key in storage.list_keys(prefix + "/"):
            storage.delete_key(key)
    _write_partitions(silver, silver_prefix, pl.col("invoice_month"))
    _write_partitions(
        quarantine,
        quarantine_prefix,
        pl.col("InvoiceDate").str.strip_chars().str.to_datetime(TS_FORMAT, strict=False).dt.strftime("%Y-%m"),
    )

    b_q, b_r = _totals(bronze, "Quantity", "Price")
    s_q = int(silver["quantity"].sum() or 0)
    s_r = (silver["quantity"].cast(pl.Decimal(18, 6)) * silver["price"].cast(PRICE_PARSE)).sum() or Decimal(0)
    q_q, q_r = _totals(quarantine, "Quantity", "Price")
    by_reason = {r["reject_reason"]: r["n"] for r in quarantine.group_by("reject_reason").len("n").to_dicts()}
    # Rincian per alasan: baris, SUM quantity, SUM quantity*price (Decimal). Baris tak terparse dilewati
    # di jumlah, sama seperti total quarantine, sehingga jumlah semua alasan = total quarantine.
    reject_detail = {}
    for reason in sorted(by_reason):
        sub = quarantine.filter(pl.col("reject_reason") == reason)
        q, r = _totals(sub, "Quantity", "Price")
        reject_detail[reason] = {"rows": sub.height, "quantity": q, "revenue": r}
    return {
        "bronze": bronze.height,
        "silver": silver.height,
        "quarantine": quarantine.height,
        "by_reason": dict(sorted(by_reason.items())),
        "reject_detail": reject_detail,
        "quantity": {"bronze": b_q, "silver": s_q, "quarantine": q_q},
        "revenue": {"bronze": b_r, "silver": s_r, "quarantine": q_r},
        "reconciled": bronze.height == silver.height + quarantine.height
        and b_q == s_q + q_q
        and b_r == s_r + q_r,
    }


def write_reject_reasons(conn, run_id: str, by_reason_detail: dict) -> None:
    """Tulis rincian penolakan per alasan ke ops.reject_reasons; idempotent per run_id.

    DELETE + INSERT dalam satu transaksi, jadi menjalankan ulang run_id yang sama (retry) menghasilkan
    baris identik dan alasan yang sudah tidak ada ikut hilang. Hanya agregat, tanpa data baris.
    """
    with conn.transaction():
        conn.execute("DELETE FROM ops.reject_reasons WHERE run_id = %s", (run_id,))
        with conn.cursor() as cur:
            cur.executemany(
                "INSERT INTO ops.reject_reasons (run_id, reason, rows, quantity, revenue) "
                "VALUES (%s, %s, %s, %s, %s)",
                [
                    (run_id, reason, d["rows"], d["quantity"], d["revenue"])
                    for reason, d in sorted(by_reason_detail.items())
                ],
            )
