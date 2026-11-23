"""Konfigurasi kalender yang tidak valid harus menghentikan dbt sejak parse, dengan pesan jelas.

`dbt parse` tidak membuka koneksi database, jadi tes ini tidak butuh docker.
"""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

DBT_DIR = Path(__file__).resolve().parents[2] / "dbt"

pytestmark = pytest.mark.skipif(
    shutil.which("dbt") is None or not (DBT_DIR / "dbt_packages" / "dbt_utils").exists(),
    reason="dbt atau paket dbt (dbt deps) belum tersedia",
)


def _parse(tmp_path: Path, dbt_vars: str | None) -> subprocess.CompletedProcess:
    env = {
        **os.environ,
        # Profil dirender saat parse; nilai dummy cukup karena parse tidak terhubung ke DB.
        "POSTGRES_PORT": os.environ.get("POSTGRES_PORT", "5432"),
        "POSTGRES_USER": os.environ.get("POSTGRES_USER", "dummy"),
        "POSTGRES_PASSWORD": os.environ.get("POSTGRES_PASSWORD", "dummy"),
        "POSTGRES_DB": os.environ.get("POSTGRES_DB", "dummy"),
    }
    cmd = [
        "dbt", "parse", "--no-partial-parse",
        "--project-dir", str(DBT_DIR), "--profiles-dir", str(DBT_DIR),
        "--target-path", str(tmp_path / "target"), "--log-path", str(tmp_path / "logs"),
    ]
    if dbt_vars:
        cmd += ["--vars", dbt_vars]
    return subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=180)


def test_default_config_parses(tmp_path):
    result = _parse(tmp_path, None)
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize(
    ("dbt_vars", "message"),
    [
        ("{fiscal_settings: {start_month: 13, start_day: 1}}", "start_month"),
        ("{fiscal_settings: {start_month: 4, start_day: 29}}", "start_day"),
        ("{retail_calendar: {pattern: '4-5-5'}}", "4-5-5"),
    ],
)
def test_invalid_config_rejected(tmp_path, dbt_vars, message):
    result = _parse(tmp_path, dbt_vars)
    output = result.stdout + result.stderr
    assert result.returncode != 0
    assert "Compilation Error" in output
    assert message in output
