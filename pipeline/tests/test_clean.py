from datetime import datetime
from decimal import Decimal

import polars as pl
import pytest

from retail_pipeline import clean, storage

COLS = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]


def row(invoice="500001", stock="85123A", desc="MUG", qty="2", ts="2010-12-01 08:26:00", price="2.55",
        cust="12345.0", country="United Kingdom"):
    return [invoice, stock, desc, qty, ts, price, cust, country]


def frame(*rows):
    return pl.DataFrame(list(rows), schema=COLS, orient="row")


def reasons(*rows):
    _, rej = clean.clean_frame(frame(*rows))
    return rej["reject_reason"].to_list()


def test_cancelled_invoice_C():
    assert reasons(row(invoice="C500002", qty="-1")) == ["cancelled_invoice"]


def test_quantity_zero_and_negative():
    assert reasons(row(qty="0"), row(invoice="500002", qty="-3")) == ["non_positive_quantity"] * 2


def test_missing_customer_id():
    assert reasons(row(cust=""), row(invoice="500002", cust=None)) == ["missing_customer_id"] * 2


def test_exact_duplicate_keeps_one():
    proc, rej = clean.clean_frame(frame(row(), row(), row()))
    assert proc.height == 1
    assert rej["reject_reason"].to_list() == ["duplicate_row"] * 2


def test_non_positive_price():
    assert reasons(row(price="0"), row(invoice="500002", price="-1.5")) == ["non_positive_price"] * 2


@pytest.mark.parametrize("code", ["POST", "D", "M", "BANK CHARGES", "dot", " post "])
def test_non_product_codes(code):
    assert reasons(row(stock=code)) == ["non_product_code"]


def test_first_matching_reason_only():
    assert reasons(row(invoice="C500003", qty="-2", cust="", price="0", stock="POST")) == ["cancelled_invoice"]


def test_duplicate_precedes_price_and_product_rules():
    _, rej = clean.clean_frame(frame(row(price="0"), row(price="0")))
    assert sorted(rej["reject_reason"].to_list()) == ["duplicate_row", "non_positive_price"]


def test_unparseable_values_rejected_not_crash():
    assert reasons(row(qty="abc"), row(invoice="500002", ts="garbage"), row(invoice="500003", price="x")) == [
        "unparseable_row"
    ] * 3


def test_stock_code_normalized_before_dedup():
    proc, rej = clean.clean_frame(frame(row(stock=" 85123a "), row(stock="85123A")))
    assert proc["stock_code"].to_list() == ["85123A"]
    assert rej["reject_reason"].to_list() == ["duplicate_row"]


def test_description_trimmed():
    proc, _ = clean.clean_frame(frame(row(desc="  MUG  ")))
    assert proc["description"].to_list() == ["MUG"]


def test_customer_id_float_string():
    proc, _ = clean.clean_frame(frame(row(cust="12345.0"), row(invoice="500002", cust="777")))
    assert proc["customer_id"].to_list() == [12345, 777]
    assert proc.schema["customer_id"] == pl.Int64


def test_silver_schema_and_types():
    proc, _ = clean.clean_frame(frame(row()))
    assert proc.columns == ["invoice", "stock_code", "description", "quantity", "invoice_ts", "price",
                            "customer_id", "country", "invoice_month"]
    assert proc.schema["price"] == pl.Decimal(10, 2)
    assert proc["price"].to_list() == [Decimal("2.55")]
    assert proc["invoice_ts"].to_list() == [datetime(2010, 12, 1, 8, 26)]
    assert proc.schema["invoice_ts"].time_zone is None


def test_month_boundary():
    proc, _ = clean.clean_frame(
        frame(row(ts="2010-12-31 23:59:00"), row(invoice="500002", ts="2011-01-01 00:00:00"))
    )
    assert proc["invoice_month"].to_list() == ["2010-12", "2011-01"]


def test_quarantine_keeps_original_columns_plus_reason():
    _, rej = clean.clean_frame(frame(row(qty="0")))
    assert rej.columns == COLS + ["reject_reason"]
    assert rej["Quantity"].to_list() == ["0"]


def test_reconcile_rows_quantity_revenue():
    raw = frame(
        row(), row(),  # dup
        row(invoice="C500002", qty="-1"),
        row(invoice="500003", qty="0"),
        row(invoice="500004", cust=""),
        row(invoice="500005", price="0"),
        row(invoice="500006", stock="POST", price="18.00"),
        row(invoice="500007", qty="5", price="1.10"),
    )
    proc, rej = clean.clean_frame(raw)
    assert raw.height == proc.height + rej.height
    q = pl.col("Quantity").cast(pl.Int64)
    p = pl.col("Price").cast(pl.Decimal(18, 6))
    raw_q = raw.select(q.sum()).item()
    rej_q = rej.select(q.sum()).item()
    assert raw_q == proc["quantity"].sum() + rej_q
    raw_r = raw.select((q.cast(pl.Decimal(18, 6)) * p).sum()).item()
    rej_r = rej.select((q.cast(pl.Decimal(18, 6)) * p).sum()).item()
    proc_r = (proc["quantity"].cast(pl.Decimal(18, 6)) * proc["price"].cast(pl.Decimal(18, 6))).sum()
    assert raw_r == proc_r + rej_r


class FakeStore:
    def __init__(self):
        self.objects = {}

    def put_bytes(self, key, data):
        self.objects[key] = data

    def get_bytes(self, key):
        return self.objects[key]

    def exists(self, key):
        return key in self.objects

    def list_keys(self, prefix):
        return sorted(k for k in self.objects if k.startswith(prefix))

    def delete_key(self, key):
        del self.objects[key]

    def patch(self, monkeypatch):
        """Ganti semua fungsi storage yang dipakai clean, supaya tes unit tidak pernah menyentuh MinIO sungguhan."""
        for name in ("put_bytes", "get_bytes", "exists", "list_keys", "delete_key"):
            monkeypatch.setattr(storage, name, getattr(self, name))


def test_run_clean_writes_deterministic_partitions_and_is_idempotent(monkeypatch):
    f = FakeStore()
    f.patch(monkeypatch)
    raw = frame(
        row(ts="2010-12-31 23:59:00"),
        row(invoice="500002", ts="2011-01-01 00:00:00"),
        row(invoice="C500003", qty="-1", ts="2011-01-02 10:00:00"),
        row(invoice="500004", ts="bad"),
    )
    f.objects["bronze/online_retail_ii/ingest_date=2011-12-09/online_retail_ii.csv"] = raw.write_csv().encode()
    # Sisa staging dari run lama (bulan yang kini tidak ada) harus dibersihkan; data hidup tidak disentuh clean.
    f.objects["silver_next/sales/year=2009/month=12/part.parquet"] = b"stale"
    f.objects["silver/sales/year=2009/month=12/part.parquet"] = b"live"

    res = clean.run_clean("2011-12-09")
    assert (res["bronze"], res["silver"], res["quarantine"]) == (4, 2, 2)
    assert res["by_reason"] == {"cancelled_invoice": 1, "unparseable_row": 1}
    assert res["reconciled"] is True
    # Write-audit-publish: clean hanya menulis STAGING; prefix hidup baru berubah di publish_silver.
    keys = {k for k in f.objects if k.startswith(("silver_next/", "quarantine_next/"))}
    assert keys == {
        "silver_next/sales/year=2010/month=12/part.parquet",
        "silver_next/sales/year=2011/month=01/part.parquet",
        "quarantine_next/sales/year=2011/month=01/part.parquet",
        "quarantine_next/sales/year=0000/month=00/part.parquet",
    }
    assert f.objects["silver/sales/year=2009/month=12/part.parquet"] == b"live"
    before = {k: f.objects[k] for k in keys}
    assert clean.run_clean("2011-12-09") == res
    assert {k: f.objects[k] for k in keys} == before


def _raw_for_detail():
    return frame(
        row(), row(),  # duplicate_row: 1 baris, qty 2, price 2.55
        row(invoice="C500002", qty="-1", price="10.00"),
        row(invoice="C500003", qty="-4", price="0.25"),
        row(invoice="500004", qty="3", price="0", ts="2011-01-05 10:00:00"),
        row(invoice="500005", ts="bad"),
    )


def test_run_clean_reject_detail_per_reason(monkeypatch):
    f = FakeStore()
    f.patch(monkeypatch)
    f.objects["bronze/online_retail_ii/ingest_date=2011-12-09/online_retail_ii.csv"] = _raw_for_detail().write_csv().encode()
    res = clean.run_clean("2011-12-09")
    d = res["reject_detail"]
    assert sorted(d) == ["cancelled_invoice", "duplicate_row", "non_positive_price", "unparseable_row"]
    assert d["cancelled_invoice"] == {"rows": 2, "quantity": -5, "revenue": Decimal("-11.00")}
    assert d["duplicate_row"] == {"rows": 1, "quantity": 2, "revenue": Decimal("5.10")}
    assert d["non_positive_price"] == {"rows": 1, "quantity": 3, "revenue": Decimal("0")}
    assert d["unparseable_row"]["rows"] == 1
    assert all(isinstance(v["revenue"], Decimal) for v in d.values())
    # jumlah per alasan = quarantine, kunci by_reason tidak berubah, rekonsiliasi lama utuh
    assert sum(v["rows"] for v in d.values()) == res["quarantine"] == 5
    assert {k: v["rows"] for k, v in d.items()} == res["by_reason"]
    assert res["bronze"] == res["silver"] + res["quarantine"]
    assert sum(v["quantity"] for v in d.values()) == res["quantity"]["quarantine"]
    assert sum(v["revenue"] for v in d.values()) == res["revenue"]["quarantine"]
    assert res["reconciled"] is True


class FakeConn:
    """Tiruan koneksi psycopg: tabel reject_reasons berupa dict; transaction() mencatat penggunaan."""

    def __init__(self):
        self.table = {}
        self.transactions = 0

    def transaction(self):
        conn = self

        class _Tx:
            def __enter__(self):
                conn.transactions += 1

            def __exit__(self, *exc):
                return False

        return _Tx()

    def execute(self, sql, params=()):
        assert sql.lstrip().upper().startswith("DELETE FROM OPS.REJECT_REASONS WHERE RUN_ID")
        self.table = {k: v for k, v in self.table.items() if k[0] != params[0]}

    def cursor(self):
        conn = self

        class _Cur:
            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

            def executemany(self, sql, seq):
                assert "INSERT INTO ops.reject_reasons" in sql
                for run_id, reason, rows, qty, rev in seq:
                    conn.table[(run_id, reason)] = (rows, qty, rev)

        return _Cur()


def test_write_reject_reasons_idempotent_and_scoped_to_run_id():
    detail = {
        "cancelled_invoice": {"rows": 2, "quantity": -5, "revenue": Decimal("-11.00")},
        "duplicate_row": {"rows": 1, "quantity": 2, "revenue": Decimal("5.10")},
    }
    conn = FakeConn()
    conn.table[("other-run", "duplicate_row")] = (9, 9, Decimal("9"))
    clean.write_reject_reasons(conn, "r1", detail)
    first = dict(conn.table)
    clean.write_reject_reasons(conn, "r1", detail)
    assert conn.table == first
    assert conn.table[("r1", "cancelled_invoice")] == (2, -5, Decimal("-11.00"))
    assert conn.table[("other-run", "duplicate_row")] == (9, 9, Decimal("9"))
    assert len(conn.table) == 3 and conn.transactions == 2
    # jalan ulang dengan detail lebih sedikit menghapus alasan yang sudah tidak ada
    clean.write_reject_reasons(conn, "r1", {"duplicate_row": detail["duplicate_row"]})
    assert [k for k in conn.table if k[0] == "r1"] == [("r1", "duplicate_row")]
