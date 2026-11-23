"""Unit: run_all menghentikan run di tahap gagal dan melewati tahap berikutnya."""

import json
import subprocess

import pytest

from retail_pipeline import run


def test_run_all_stops_at_first_failed_stage(monkeypatch):
    calls, logs = [], []
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: None)
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: logs.append((task, status, details)))

    def ok(d, r):
        calls.append("ok")
        return {"n": 1}

    def boom(d, r):
        calls.append("boom")
        raise run.StageFailed("rekonsiliasi gagal: rows")

    def never(d, r):
        calls.append("never")
        return {}

    monkeypatch.setattr(run, "STAGES", (("a", ok), ("b", boom), ("c", never)))
    assert run.run_all("2011-12-09", "rid") == "FAILED"
    assert calls == ["ok", "boom"]
    assert logs[-1] == ("run_all", "FAILED", {"failed_stage": "b"})
    assert ("b", "FAILED", {"error": "StageFailed: rekonsiliasi gagal: rows"}) in logs


def test_non_stagefailed_error_text_not_written_to_run_log(monkeypatch):
    logs = []
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: None)
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: logs.append((task, status, details)))

    def leak(d, r):
        raise ValueError("customer 12345 price 9.99")

    monkeypatch.setattr(run, "STAGES", (("a", leak),))
    assert run.run_all("2011-12-09", "rid") == "FAILED"
    assert "12345" not in str(logs) and "9.99" not in str(logs)
    assert ("a", "FAILED", {"error": "ValueError"}) in logs


# --- guard run_results.json pada stage_dbt_build (tanpa dbt sungguhan) ---
def _fake_dbt(monkeypatch, tmp_path, statuses: dict, returncode: int = 0):
    (tmp_path / "dbt" / "target").mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(run, "REPO_ROOT", tmp_path)

    def fake(*args):
        if "build" in args:
            results = [{"unique_id": f"test.retail.{n}", "status": s} for n, s in statuses.items()]
            results.append({"unique_id": "model.retail.fact_sales", "status": "success"})
            (tmp_path / "dbt" / "target" / "run_results.json").write_text(json.dumps({"results": results}))
        return subprocess.CompletedProcess(args, 0 if "deps" in args else returncode, "", "")

    monkeypatch.setattr(run, "_dbt", fake)


ALL_PASS = {"recon_curated": "pass", "recon_yearly": "pass", "recon_staging_to_fact": "pass"}


def test_dbt_stage_fails_when_recon_test_missing(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {k: v for k, v in ALL_PASS.items() if k != "recon_yearly"})
    with pytest.raises(run.StageFailed, match="recon_yearly"):
        run.stage_dbt_build("d", "r")


def test_dbt_stage_fails_when_recon_test_failed(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {**ALL_PASS, "recon_curated": "fail"}, returncode=1)
    with pytest.raises(run.StageFailed, match="recon_curated"):
        run.stage_dbt_build("d", "r")


def test_dbt_stage_fails_on_nonzero_exit_and_reports_exit_first(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {}, returncode=2)  # mis. compile error: tidak ada tes dijalankan
    with pytest.raises(run.StageFailed, match="exit 2"):
        run.stage_dbt_build("d", "r")
    _fake_dbt(monkeypatch, tmp_path, ALL_PASS, returncode=1)
    with pytest.raises(run.StageFailed, match="exit 1"):
        run.stage_dbt_build("d", "r")


def test_dbt_stage_success_returns_aggregate_summary(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, ALL_PASS)
    details = run.stage_dbt_build("d", "r")
    assert details == {"nodes": 4, "tests": 3, "statuses": {"pass": 3, "success": 1}}
