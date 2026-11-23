"""Tes unit (tanpa docker) untuk perbaikan review akhir."""

import os
import re
from pathlib import Path

import jinja2
import polars as pl
import pytest
import yaml

from retail_pipeline import clean, load

ROOT = Path(__file__).resolve().parents[2]


def test_load_month_rejects_trailing_newline():
    with pytest.raises(ValueError):
        load.load_month("2099-01\n", "r")


def test_dbt_profile_host_defaults_when_env_empty(monkeypatch):
    """POSTGRES_HOST kosong (mis. `.env` di-export Make) harus tetap jatuh ke localhost."""
    raw = (ROOT / "dbt" / "profiles.yml").read_text()

    def render(env: dict) -> str:
        def env_var(name, default=None):
            if name in env:
                return env[name]
            if default is None:
                raise KeyError(name)
            return default

        jenv = jinja2.Environment()
        jenv.filters["as_number"] = int
        tpl = jenv.from_string(raw)
        tpl.globals["env_var"] = env_var
        return tpl.render()

    full = {"POSTGRES_PORT": "5432", "POSTGRES_USER": "u", "POSTGRES_PASSWORD": "p", "POSTGRES_DB": "d"}
    for host_env in ({"POSTGRES_HOST": ""}, {}):
        cfg = yaml.safe_load(render({**full, **host_env}))
        assert cfg["retail"]["outputs"]["dev"]["host"] == "localhost"
    cfg = yaml.safe_load(render({**full, "POSTGRES_HOST": "db"}))
    assert cfg["retail"]["outputs"]["dev"]["host"] == "db"


def test_compose_ports_bound_to_loopback():
    cfg = yaml.safe_load((ROOT / "docker-compose.yml").read_text())
    for name, svc in cfg["services"].items():
        for port in svc.get("ports", []):
            assert str(port).startswith("127.0.0.1:"), f"{name}: {port}"


def test_env_example_postgres_host_localhost():
    assert re.search(r"^POSTGRES_HOST=localhost$", (ROOT / ".env.example").read_text(), re.M)


def test_customer_id_non_integral_is_rejected():
    cols = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]
    base = ["500001", "85123A", "MUG", "1", "2010-12-01 08:26:00", "2.55", "12345.5", "United Kingdom"]
    ok = ["500002", "85123A", "MUG", "1", "2010-12-01 08:26:00", "2.55", "12345.0", "United Kingdom"]
    df = pl.DataFrame([base, ok], schema=cols, orient="row")
    proc, rej = clean.clean_frame(df)
    assert proc["customer_id"].to_list() == [12345]
    assert proc["invoice"].to_list() == ["500002"]
    assert rej["Invoice"].to_list() == ["500001"]
    assert rej["reject_reason"].to_list() == ["missing_customer_id"]
