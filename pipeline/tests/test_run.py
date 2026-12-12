"""Unit: run_all menghentikan run di tahap gagal dan melewati tahap berikutnya."""

import json
import subprocess

import pytest

from retail_pipeline import run

REAL_RUN_SUMMARY = run.run_summary  # fixture autouse menstub run_summary; tes integrasi memakai aslinya

@pytest.fixture(autouse=True)
def sent(monkeypatch):
    """Notifier dan ringkasan DB distub: tes unit tidak boleh menyentuh HTTP atau Postgres."""
    calls = []
    monkeypatch.setattr(run.notifier, "send", lambda *a: calls.append(a) or True)
    monkeypatch.setattr(run.notifier, "failure_context", lambda rid, task, err: {"error": err, "checks": [], "contracts": []})
    monkeypatch.setattr(
        run, "run_summary", lambda rid: {"bronze": 3, "silver": 2, "quarantine": 1, "revenue": 0, "duration_s": 1.0}
    )
    return calls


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


ALL_PASS = {"recon_gold": "pass", "recon_yearly": "pass", "recon_silver_to_fact": "pass", "recon_rfm": "pass", "recon_churn_features": "pass"}


def test_dbt_stage_fails_when_recon_test_missing(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {k: v for k, v in ALL_PASS.items() if k != "recon_yearly"})
    with pytest.raises(run.StageFailed, match="recon_yearly"):
        run.stage_dbt_build("d", "r")


def test_dbt_stage_fails_when_recon_test_failed(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {**ALL_PASS, "recon_gold": "fail"}, returncode=1)
    with pytest.raises(run.StageFailed, match="recon_gold"):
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
    assert details == {"nodes": 6, "tests": 5, "statuses": {"pass": 5, "success": 1}}


# --- run_stage (dipakai run_all dan task Airflow) dan stage_notify ---
def test_run_stage_logs_success_and_reraises_failure(monkeypatch):
    logs = []
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: logs.append((task, "RUNNING")))
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: logs.append((task, status, details)))
    from decimal import Decimal

    assert run.run_stage("a", lambda d, r: {"rev": Decimal("1.50")}, "2011-12-09", "rid") == {"rev": "1.50"}
    with pytest.raises(ValueError):
        run.run_stage("b", lambda d, r: (_ for _ in ()).throw(ValueError("customer 12345")), "2011-12-09", "rid")
    assert logs == [
        ("a", "RUNNING"),
        ("a", "SUCCESS", {"rev": "1.50"}),
        ("b", "RUNNING"),
        ("b", "FAILED", {"error": "ValueError"}),
    ]


def test_stage_notify_sends_info_summary(monkeypatch):
    from decimal import Decimal

    sent = []
    monkeypatch.setattr(
        run,
        "run_summary",
        lambda rid: {"bronze": 10, "silver": 8, "quarantine": 2, "revenue": Decimal("5.00"), "duration_s": 61.0},
    )
    monkeypatch.setattr(run.notifier, "send", lambda *a: sent.append(a) or False)
    assert run.stage_notify("2011-12-09", "rid") == {"sent": False}
    ((level, rid, kind, msg),) = sent
    assert (level, rid, kind) == ("INFO", "rid", "run_success")
    fields = dict(msg.fields)
    assert (fields["Baris bronze"], fields["Baris silver"], fields["Baris quarantine"]) == ("10", "8", "2")
    assert fields["Total revenue (gold)"] == "5.00" and fields["Durasi"] == "1m 01s"


@pytest.mark.integration
def test_run_summary_reads_ops_tables():
    import uuid

    import psycopg
    from psycopg.types.json import Jsonb

    from retail_pipeline.config import Settings

    rid = f"test-summary-{uuid.uuid4().hex[:8]}"
    dsn = Settings.from_env().postgres_dsn
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "INSERT INTO ops.pipeline_run_log (run_id, task, status, started_at, finished_at, details) VALUES "
            "(%s, 'ingest_bronze', 'SUCCESS', now() - interval '90 seconds', now(), '{}'), "
            "(%s, 'build_silver', 'SUCCESS', now() - interval '60 seconds', now(), %s)",
            (rid, rid, Jsonb({"bronze": 10, "silver": 8, "quarantine": 2})),
        )
    try:
        s = REAL_RUN_SUMMARY(rid)
        with psycopg.connect(dsn) as conn:
            (fact_rev,) = conn.execute("SELECT coalesce(sum(revenue), 0) FROM gold.fact_sales").fetchone()
    finally:
        with psycopg.connect(dsn) as conn:
            conn.execute("DELETE FROM ops.pipeline_run_log WHERE run_id = %s", (rid,))
    assert (s["bronze"], s["silver"], s["quarantine"]) == (10, 8, 2)
    assert s["revenue"] == fact_rev
    assert 89 <= s["duration_s"] < 120
    assert s["contracts"] is None and s["dq_checks"] is None and s["dbt_tests"] is None and s["reasons"] is None


def test_stage_notify_falls_back_when_summary_fails(monkeypatch, sent):
    def broken(rid):
        raise run.psycopg.OperationalError("connection refused")

    monkeypatch.setattr(run, "run_summary", broken)
    assert run.stage_notify("2011-12-09", "rid") == {"sent": True}
    ((level, rid, kind, msg),) = sent
    assert (level, rid, kind) == ("INFO", "rid", "run_success")
    assert "Run sukses" in msg and "OperationalError" in msg and "connection refused" not in msg


def _quiet_run_log(monkeypatch):
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: None)
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: None)


def test_run_all_sends_error_alert_with_failed_stage(monkeypatch, sent):
    _quiet_run_log(monkeypatch)

    def leak(d, r):
        raise ValueError("customer 12345 price 9.99")

    monkeypatch.setattr(run, "STAGES", (("a", lambda d, r: {}), ("load_silver_to_pg", leak)))
    assert run.run_all("2011-12-09", "rid") == "FAILED"
    ((level, rid, kind, msg),) = sent
    assert (level, rid, kind) == ("ERROR", "rid", "load_silver_to_pg")
    assert "load_silver_to_pg" in str(msg) and "ValueError" in str(msg)
    assert "12345" not in str(msg) and "9.99" not in str(msg)


def test_run_all_sends_info_summary_on_success(monkeypatch, sent):
    _quiet_run_log(monkeypatch)
    monkeypatch.setattr(run, "STAGES", (("a", lambda d, r: {}),))
    assert run.run_all("2011-12-09", "rid") == "SUCCESS"
    ((level, rid, kind, msg),) = sent
    assert (level, rid, kind) == ("INFO", "rid", "run_success")
    assert dict(msg.fields)["Baris bronze"] == "3" and dict(msg.fields)["Baris quarantine"] == "1"


def test_run_all_alert_failure_does_not_change_status(monkeypatch):
    _quiet_run_log(monkeypatch)

    def boom(*a):
        raise RuntimeError("notifier rusak")

    monkeypatch.setattr(run.notifier, "send", boom)
    monkeypatch.setattr(run, "STAGES", (("a", lambda d, r: {}),))
    assert run.run_all("2011-12-09", "rid") == "SUCCESS"


def test_stage_clean_writes_reject_detail_and_keeps_details_shape(monkeypatch):
    from contextlib import contextmanager
    from decimal import Decimal

    detail = {"duplicate_row": {"rows": 2, "quantity": 4, "revenue": Decimal("10.20")}}
    result = {"bronze": 5, "silver": 3, "quarantine": 2, "reject_detail": detail, "reconciled": True}
    monkeypatch.setattr(run.clean, "run_clean", lambda d: result)
    seen = []

    @contextmanager
    def fake_connect(dsn):
        yield "CONN"

    monkeypatch.setattr(run.psycopg, "connect", fake_connect)
    monkeypatch.setattr(run.clean, "write_reject_reasons", lambda conn, rid, d: seen.append((conn, rid, d)))
    assert run.stage_clean("2011-12-09", "rid-1") == {"bronze": 5, "silver": 3, "quarantine": 2}
    assert seen == [("CONN", "rid-1", detail)]


def test_dbt_timeout_becomes_stage_failed(monkeypatch):
    # PLAN 14.3: dbt yang menggantung tidak boleh menahan `make run` selamanya.
    def hang(*a, **kw):
        assert kw["timeout"] == run.DBT_TIMEOUT_S
        raise subprocess.TimeoutExpired(cmd="dbt", timeout=kw["timeout"])

    monkeypatch.setattr(run.subprocess, "run", hang)
    with pytest.raises(run.StageFailed, match="melewati batas waktu"):
        run._dbt("build")


def test_run_all_error_alert_carries_failed_contracts(monkeypatch, sent):
    _quiet_run_log(monkeypatch)
    failed = [run.notifier.FailedContract("silver_sales", ["invoice_ts harus dalam cakupan data"])]
    monkeypatch.setattr(
        run.notifier, "failure_context", lambda rid, task, err: {"error": "StageFailed: kontrak silver_sales gagal", "checks": [], "contracts": failed}
    )

    def gate(d, r):
        raise run.StageFailed("kontrak silver_sales gagal")

    monkeypatch.setattr(run, "STAGES", (("validate_silver", gate),))
    assert run.run_all("2011-12-11", "rid") == "FAILED"
    ((_, _, kind, msg),) = sent
    assert kind == "validate_silver"
    assert dict(msg.fields)["Penyebab"] == "StageFailed: kontrak silver_sales gagal"
    assert "- silver_sales: invoice_ts harus dalam cakupan data" in msg.description


def test_changed_bronze_file_reports_the_cause(monkeypatch):
    def immutable(csv, zip_, d):
        raise ValueError("bronze/ immutable: ingest_date 2011-12-09 sudah ada dengan isi berbeda")

    monkeypatch.setattr(run.extract, "extract_to_bronze", immutable)
    with pytest.raises(run.StageFailed, match="bronze/ immutable: ingest_date 2011-12-09"):
        run.stage_extract("2011-12-09", "r")


def test_dbt_failure_names_the_broken_nodes(monkeypatch, tmp_path):
    _fake_dbt(monkeypatch, tmp_path, {**ALL_PASS, "not_null_fact_sales_revenue": "fail"}, returncode=1)
    with pytest.raises(run.StageFailed, match="gagal: not_null_fact_sales_revenue"):
        run.stage_dbt_build("d", "r")
