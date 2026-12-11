"""Tes rekonsiliasi. Integrasi memakai data nyata yang sudah dimuat (jalankan `make run` lebih dulu)."""

import uuid
from decimal import Decimal

import psycopg
import pytest

from retail_pipeline import quality
from retail_pipeline.config import Settings
from retail_pipeline.quality import CheckResult


def _c(name: str, status: str) -> CheckResult:
    return CheckResult(name, status, Decimal(1), Decimal(1))


def test_run_status_failed_on_any_fail():
    assert quality.run_status([_c("a", "PASS"), _c("b", "FAIL")]) == "FAILED"
    assert quality.run_status([_c("a", "PASS"), _c("b", "PASS")]) == "SUCCESS"


@pytest.mark.integration
def test_reconcile_all_pass_on_real_run():
    run_id = f"test-recon-{uuid.uuid4().hex[:8]}"
    results = quality.reconcile(run_id)
    names = {r.check_name for r in results}
    assert {"rows", "quantity", "revenue", "silver_lake_to_db_rows", "silver_lake_to_db_revenue", "calendar_coverage",
            "bronze_lake_to_db_rows", "quarantine_lake_to_db_rows", "bronze_to_silver_db_rows"} <= names
    assert [r for r in results if r.status == "FAIL"] == []
    by = {r.check_name: r for r in results}
    assert by["rows"].expected == 1_067_371
    assert by["revenue"].expected == by["revenue"].actual
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        n = conn.execute("SELECT count(*) FROM ops.dq_results WHERE run_id = %s", (run_id,)).fetchone()[0]
        conn.execute("DELETE FROM ops.dq_results WHERE run_id = %s", (run_id,))
    assert n == len(results)


@pytest.mark.integration
def test_reconcile_twice_same_run_id_keeps_one_set():
    run_id = f"test-recon2-{uuid.uuid4().hex[:8]}"
    dsn = Settings.from_env().postgres_dsn
    try:
        quality.reconcile(run_id)
        results = quality.reconcile(run_id)
        with psycopg.connect(dsn) as conn:
            n = conn.execute("SELECT count(*) FROM ops.dq_results WHERE run_id = %s", (run_id,)).fetchone()[0]
        assert n == len(results)
    finally:
        with psycopg.connect(dsn) as conn:
            conn.execute("DELETE FROM ops.dq_results WHERE run_id = %s", (run_id,))


@pytest.mark.integration
def test_reconcile_detects_tampered_revenue():
    run_id = f"test-tamper-{uuid.uuid4().hex[:8]}"
    dsn = Settings.from_env().postgres_dsn
    with psycopg.connect(dsn) as conn:
        before = conn.execute("SELECT sum(quantity * price) FROM silver.sales").fetchone()[0]
        try:
            # Satu baris diubah harganya +1.00 di dalam transaksi yang selalu di-rollback.
            qty = conn.execute(
                "WITH t AS (SELECT ctid FROM silver.sales WHERE quantity > 0 LIMIT 1) "
                "UPDATE silver.sales s SET price = price + 1.00 FROM t WHERE s.ctid = t.ctid RETURNING s.quantity"
            ).fetchone()[0]
            results = quality.reconcile(run_id, conn=conn)
            by = {r.check_name: r for r in results}
            r = by["silver_lake_to_db_revenue"]
            assert r.status == "FAIL"
            assert r.actual - r.expected == Decimal(qty)
            assert by["silver_lake_to_db_rows"].status == "PASS"
            assert quality.run_status(results) == "FAILED"
        finally:
            conn.rollback()
    with psycopg.connect(dsn) as conn:
        assert conn.execute("SELECT sum(quantity * price) FROM silver.sales").fetchone()[0] == before
        assert conn.execute("SELECT count(*) FROM ops.dq_results WHERE run_id = %s", (run_id,)).fetchone()[0] == 0
