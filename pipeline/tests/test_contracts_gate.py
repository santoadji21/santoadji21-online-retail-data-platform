"""Unit test gerbang validate() tanpa docker: DataContract dan penulisan DB diganti."""

import time
from pathlib import Path
from types import SimpleNamespace

import pytest

from retail_pipeline import contracts

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "processed_sales.odcs.yaml"


def _check(result: str, name: str = "c", field: str | None = "f", reason: str | None = None):
    return SimpleNamespace(name=name, field=field, result=SimpleNamespace(value=result), reason=reason)


def _run(result: str, checks):
    return SimpleNamespace(result=SimpleNamespace(value=result), checks=checks)


@pytest.fixture
def rows(monkeypatch):
    for k, v in {
        "MINIO_ENDPOINT": "http://x:1",
        "MINIO_ACCESS_KEY": "k",
        "MINIO_SECRET_KEY": "s",
        "POSTGRES_DSN": "postgresql://u:p@h/d",
    }.items():
        monkeypatch.setenv(k, v)
    captured = []
    monkeypatch.setattr(contracts, "_record", lambda dsn, run_id, meta, passed, details: captured.append((passed, details)))

    def fake(run=None, exc=None, delay=0.0):
        class FakeDC:
            def __init__(self, **_):
                pass

            def test(self):
                time.sleep(delay)
                if exc:
                    raise exc
                return run

        monkeypatch.setattr(contracts, "DataContract", FakeDC)

    return captured, fake


def test_unknown_result_is_failed(rows):
    captured, fake = rows
    fake(run=_run("unknown", []))
    assert contracts.validate(CONTRACT, "r") is False
    assert captured[0][0] is False


def test_only_skipped_checks_is_failed(rows):
    captured, fake = rows
    fake(run=_run("skipped", [_check("skipped")]))
    assert contracts.validate(CONTRACT, "r") is False
    assert captured[0][0] is False


def test_only_warnings_without_a_passed_check_is_failed(rows):
    captured, fake = rows
    fake(run=_run("warning", [_check("warning")]))
    assert contracts.validate(CONTRACT, "r") is False


def test_passed_and_warning_is_ok_and_reason_not_recorded(rows):
    captured, fake = rows
    fake(run=_run("warning", [_check("passed"), _check("warning", reason="row 7 invoice 536365")]))
    assert contracts.validate(CONTRACT, "r") is True
    assert captured[0][0] is True
    assert "536365" not in str(captured[0][1])


def test_failed_check_details_have_no_reason(rows):
    captured, fake = rows
    fake(run=_run("failed", [_check("passed"), _check("failed", name="q", reason="value -1 invoice 536365")]))
    assert contracts.validate(CONTRACT, "r") is False
    assert captured[0][1]["failed"] == [{"name": "q", "field": "f", "result": "failed"}]


def test_crash_writes_failed_row_with_error(rows):
    captured, fake = rows
    fake(exc=RuntimeError("boom"))
    assert contracts.validate(CONTRACT, "r") is False
    passed, details = captured[0]
    assert passed is False and details["error"] == "RuntimeError"


def test_exception_text_never_reaches_details(rows):
    captured, fake = rows
    fake(exc=RuntimeError("customer 12345 price 9.99"))
    assert contracts.validate(CONTRACT, "r") is False
    text = str(captured[0][1])
    assert "12345" not in text and "9.99" not in text and "customer" not in text
    assert captured[0][1]["error"] == "RuntimeError"


def test_timeout_writes_failed_row(rows, monkeypatch):
    captured, fake = rows
    monkeypatch.setenv("CONTRACT_TEST_TIMEOUT_S", "0.2")
    fake(run=_run("passed", [_check("passed")]), delay=2)
    assert contracts.validate(CONTRACT, "r") is False
    assert "Timeout" in captured[0][1]["error"]


def test_global_env_is_restored(rows, monkeypatch):
    captured, fake = rows
    monkeypatch.delenv("DATACONTRACT_S3_ACCESS_KEY_ID", raising=False)
    import os

    fake(run=_run("passed", [_check("passed")]))
    contracts.validate(CONTRACT, "r")
    assert "DATACONTRACT_S3_ACCESS_KEY_ID" not in os.environ
