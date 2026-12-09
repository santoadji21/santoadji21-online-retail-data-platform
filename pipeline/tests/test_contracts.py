import io
import uuid
from datetime import datetime
from decimal import Decimal
from pathlib import Path

import polars as pl
import psycopg
import pytest

from retail_pipeline import contracts, storage
from retail_pipeline.config import Settings

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "processed_sales.odcs.yaml"


def _results(run_id: str) -> list[tuple]:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        return conn.execute(
            "SELECT contract, version, status, details FROM ops.contract_results WHERE run_id = %s", (run_id,)
        ).fetchall()


def _cleanup(run_id: str) -> None:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        conn.execute("DELETE FROM ops.contract_results WHERE run_id = %s", (run_id,))


def _fixture_frame(quantity: int = 2, ts: datetime = datetime(2010, 12, 1, 8, 26)) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "invoice": ["500001"],
            "stock_code": ["85123A"],
            "description": ["MUG"],
            "quantity": [quantity],
            "invoice_ts": [ts],
            "price": [Decimal("2.55")],
            "customer_id": [12345],
            "country": ["United Kingdom"],
            "invoice_month": ["2010-12"],
        },
        schema_overrides={"price": pl.Decimal(10, 2)},
    )


@pytest.mark.integration
def test_validate_passes_on_clean_output():
    run_id = f"test-pass-{uuid.uuid4().hex[:8]}"
    try:
        assert contracts.validate(CONTRACT, run_id) is True
        [(contract, version, status, details)] = _results(run_id)
        assert (contract, version, status) == ("processed_sales", "1.0.0", "PASSED")
        assert details["failed"] == []
    finally:
        _cleanup(run_id)


@pytest.mark.integration
def test_validate_fails_on_negative_quantity(tmp_path):
    """Fixture di prefix terpisah di bucket yang sama; zona processed/ asli tidak disentuh."""
    run_id = f"test-fail-{uuid.uuid4().hex[:8]}"
    prefix = f"_contract_test/{run_id}"
    buf = io.BytesIO()
    _fixture_frame(-1).write_parquet(buf)
    key = f"{prefix}/year=2010/month=12/part.parquet"
    storage.put_bytes(key, buf.getvalue())
    contract = tmp_path / "processed_sales.odcs.yaml"
    contract.write_text(CONTRACT.read_text().replace("/processed/*/*/*.parquet", f"/{prefix}/*/*/*.parquet"))
    try:
        assert contracts.validate(contract, run_id) is False
        [(_, _, status, details)] = _results(run_id)
        assert status == "FAILED"
        assert any("quantity" in c["name"] for c in details["failed"])
    finally:
        storage.get_s3().delete_object(Bucket=Settings.from_env().minio_bucket, Key=key)
        _cleanup(run_id)


@pytest.mark.integration
def test_validate_fails_on_invoice_ts_out_of_range(tmp_path):
    """Fixture di prefix terpisah; invoice_ts 2008 di luar cakupan data 2009-12-01..2011-12-09."""
    run_id = f"test-range-{uuid.uuid4().hex[:8]}"
    prefix = f"_contract_test/{run_id}"
    buf = io.BytesIO()
    _fixture_frame(ts=datetime(2008, 1, 1, 10, 0)).write_parquet(buf)
    key = f"{prefix}/year=2008/month=01/part.parquet"
    storage.put_bytes(key, buf.getvalue())
    contract = tmp_path / "processed_sales.odcs.yaml"
    contract.write_text(CONTRACT.read_text().replace("/processed/*/*/*.parquet", f"/{prefix}/*/*/*.parquet"))
    try:
        assert contracts.validate(contract, run_id) is False
        [(_, _, status, details)] = _results(run_id)
        assert status == "FAILED"
        assert any("invoice_ts" in (c["name"] or "") + (c["field"] or "") for c in details["failed"])
    finally:
        storage.get_s3().delete_object(Bucket=Settings.from_env().minio_bucket, Key=key)
        _cleanup(run_id)
