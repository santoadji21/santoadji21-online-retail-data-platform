"""Fase 7: kontrak gold divalidasi terhadap tabel Postgres hidup lewat contracts.validate."""

import uuid
from pathlib import Path

import psycopg
import pytest
import yaml

from retail_pipeline import contracts
from retail_pipeline.config import Settings

CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"
GOLD_CONTRACTS = [
    "gold_fact_sales",
    "gold_daily_sales",
    "gold_monthly_sales",
    "gold_yearly_sales",
    "gold_top_products",
    "gold_country_summary",
    "gold_customer_summary",
    "gold_customer_rfm",
    "gold_dim_retail_calendar",
    "gold_weekly_sales",
    "gold_customer_rfm_quarterly",
    "gold_basket_product_weekly",
    "gold_basket_pair_weekly",
    "gold_dim_country",
    "gold_dim_customer",
    "gold_dim_date",
    "gold_dim_product",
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
@pytest.mark.parametrize("name", GOLD_CONTRACTS)
def test_gold_contract_passes_on_live_gold(name):
    run_id = f"test-gold-{uuid.uuid4().hex[:8]}"
    try:
        assert contracts.validate(CONTRACTS / f"{name}.odcs.yaml", run_id) is True
        assert _status(run_id) == [(name, "2.0.0", "PASSED")]
    finally:
        _cleanup(run_id)


@pytest.mark.integration
def test_gold_contract_with_wrong_expectation_fails(tmp_path):
    """Salinan kontrak dengan ekspektasi sengaja salah (tidak ada baris yang boleh ada) harus gagal."""
    spec = yaml.safe_load((CONTRACTS / "gold_fact_sales.odcs.yaml").read_text())
    for rule in spec["schema"][0]["quality"]:
        if rule.get("metric") == "rowCount":
            rule.pop("mustBeGreaterThan")
            rule["mustBe"] = 0
    bad = tmp_path / "gold_fact_sales_bad.odcs.yaml"
    bad.write_text(yaml.safe_dump(spec, sort_keys=False, allow_unicode=True))
    run_id = f"test-gold-bad-{uuid.uuid4().hex[:8]}"
    try:
        assert contracts.validate(bad, run_id) is False
        assert _status(run_id) == [("gold_fact_sales", "2.0.0", "FAILED")]
    finally:
        _cleanup(run_id)
