"""Fase 7: kontrak marts divalidasi terhadap tabel Postgres hidup lewat contracts.validate."""

import uuid
from pathlib import Path

import psycopg
import pytest
import yaml

from retail_pipeline import contracts
from retail_pipeline.config import Settings

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
MART_CONTRACTS = [
    "mart_fact_sales",
    "mart_daily_sales",
    "mart_monthly_sales",
    "mart_yearly_sales",
    "mart_top_products",
    "mart_country_summary",
    "mart_customer_summary",
    "mart_customer_rfm",
    "mart_dim_retail_calendar",
    "mart_weekly_sales",
    "mart_customer_rfm_quarterly",
    "mart_basket_product_weekly",
    "mart_basket_pair_weekly",
    "mart_dim_country",
    "mart_dim_customer",
    "mart_dim_date",
    "mart_dim_product",
]


def _status(run_id: str) -> list[tuple]:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        return conn.execute(
            "SELECT contract, version, status FROM ops.contract_results WHERE run_id = %s", (run_id,)
        ).fetchall()


def _cleanup(run_id: str) -> None:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        conn.execute("DELETE FROM ops.contract_results WHERE run_id = %s", (run_id,))


@pytest.mark.integration
@pytest.mark.parametrize("name", MART_CONTRACTS)
def test_mart_contract_passes_on_live_marts(name):
    run_id = f"test-marts-{uuid.uuid4().hex[:8]}"
    try:
        assert contracts.validate(CONTRACTS / f"{name}.odcs.yaml", run_id) is True
        assert _status(run_id) == [(name, "1.0.0", "PASSED")]
    finally:
        _cleanup(run_id)


@pytest.mark.integration
def test_mart_contract_with_wrong_expectation_fails(tmp_path):
    """Salinan kontrak dengan ekspektasi sengaja salah (tidak ada baris yang boleh ada) harus gagal."""
    spec = yaml.safe_load((CONTRACTS / "mart_fact_sales.odcs.yaml").read_text())
    for rule in spec["schema"][0]["quality"]:
        if rule.get("metric") == "rowCount":
            rule.pop("mustBeGreaterThan")
            rule["mustBe"] = 0
    bad = tmp_path / "mart_fact_sales_bad.odcs.yaml"
    bad.write_text(yaml.safe_dump(spec, sort_keys=False, allow_unicode=True))
    run_id = f"test-marts-bad-{uuid.uuid4().hex[:8]}"
    try:
        assert contracts.validate(bad, run_id) is False
        assert _status(run_id) == [("mart_fact_sales", "1.0.0", "FAILED")]
    finally:
        _cleanup(run_id)
