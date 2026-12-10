"""Tes notifier: HTTP dimock (httpx.MockTransport), alert_log in-memory; satu tes integrasi ke Postgres."""

import json
import logging
import uuid
from decimal import Decimal

import httpx
import psycopg
import pytest

from retail_pipeline import notifier
from retail_pipeline.config import Settings
from retail_pipeline.quality import CheckResult

TOKEN = "123456:SECRET-token-value"
CHAT_ID = "-100987"
WEBHOOK = "https://hooks.slack.test/services/T000/B000/SECRETHOOK"


class MemoryAlertLog:
    def __init__(self):
        self.rows: list[dict] = []

    def seen(self, run_id: str, kind: str) -> bool:
        return any(
            r["level"] == "ERROR" and r["run_id"] == run_id and r["kind"] == kind and r["status"] in notifier.DEDUPE_STATUSES
            for r in self.rows
        )

    def record(self, level, run_id, kind, channel, status) -> None:
        self.rows.append({"level": level, "run_id": run_id, "kind": kind, "channel": channel, "status": status})


@pytest.fixture
def alert_log(monkeypatch):
    log = MemoryAlertLog()
    monkeypatch.setattr(notifier, "alert_log", log)
    return log


@pytest.fixture
def http(monkeypatch):
    """Tangkap request; handler bisa diganti lewat http.handler."""

    class Recorder:
        requests: list[httpx.Request] = []

        @staticmethod
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"ok": True})

    rec = Recorder()
    rec.requests = []

    def dispatch(request):
        rec.requests.append(request)
        return rec.handler(request)

    monkeypatch.setattr(notifier, "_transport", httpx.MockTransport(dispatch))
    return rec


@pytest.fixture
def telegram_env(monkeypatch):
    monkeypatch.setenv("ALERT_CHANNEL", "telegram")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", TOKEN)
    monkeypatch.setenv("TELEGRAM_CHAT_ID", CHAT_ID)


def test_error_alert_sent_once_per_run_and_kind(telegram_env, alert_log, http):
    assert notifier.send("ERROR", "run-1", "build_gold", "gagal") is True
    assert notifier.send("ERROR", "run-1", "build_gold", "gagal lagi") is False
    assert len(http.requests) == 1
    # kind lain atau run lain tetap dikirim; INFO tidak di-dedupe
    assert notifier.send("ERROR", "run-1", "reconcile", "gagal") is True
    assert notifier.send("ERROR", "run-2", "build_gold", "gagal") is True
    assert notifier.send("INFO", "run-1", "run_success", "ok") is True
    assert notifier.send("INFO", "run-1", "run_success", "ok") is True
    assert len(http.requests) == 5
    assert [r["status"] for r in alert_log.rows] == ["SENT", "DEDUPED", "SENT", "SENT", "SENT", "SENT"]
    assert all(r["channel"] == "telegram" for r in alert_log.rows)


def test_failed_send_does_not_block_later_error(telegram_env, alert_log, http):
    http.handler = lambda req: httpx.Response(500)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    http.handler = lambda req: httpx.Response(200, json={"ok": True})
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert [r["status"] for r in alert_log.rows] == ["FAILED", "SENT"]


def test_timeout_does_not_raise(telegram_env, alert_log, http):
    def slow(request):
        raise httpx.ReadTimeout("timed out", request=request)

    http.handler = slow
    assert notifier.send("ERROR", "run-1", "ingest_bronze", "x") is False
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_client_uses_five_second_timeout(telegram_env, alert_log, http):
    seen = {}

    def handler(request):
        seen.update(request.extensions["timeout"])
        return httpx.Response(200, json={"ok": True})

    http.handler = handler
    notifier.send("INFO", "run-1", "run_success", "x")
    assert seen == {"connect": 5.0, "read": 5.0, "write": 5.0, "pool": 5.0}


@pytest.mark.parametrize("missing", ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"])
def test_missing_token_returns_false_without_raising(telegram_env, alert_log, http, monkeypatch, missing):
    monkeypatch.delenv(missing)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert http.requests == []
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_missing_slack_webhook_returns_false(monkeypatch, alert_log, http):
    monkeypatch.setenv("ALERT_CHANNEL", "slack")
    monkeypatch.delenv("SLACK_WEBHOOK_URL", raising=False)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert http.requests == []


def test_db_down_still_delivers_error_once_without_raising(telegram_env, http, monkeypatch, caplog):
    # Fail-open: Postgres mati adalah kegagalan yang paling perlu dikabari; duplikat lebih ringan daripada senyap.
    class BrokenLog:
        def seen(self, *a):
            raise psycopg.OperationalError("connection refused")

        def record(self, *a):
            raise psycopg.OperationalError("connection refused")

    monkeypatch.setattr(notifier, "alert_log", BrokenLog())
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert len(http.requests) == 1
    assert "OperationalError" in caplog.text


def test_record_failure_after_delivery_still_returns_true(telegram_env, http, monkeypatch):
    class RecordBroken(MemoryAlertLog):
        def record(self, *a):
            raise psycopg.OperationalError("connection lost")

    monkeypatch.setattr(notifier, "alert_log", RecordBroken())
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert notifier.send("INFO", "run-1", "run_success", "x") is True
    assert len(http.requests) == 2


def test_channel_none_sends_nothing(monkeypatch, alert_log, http):
    monkeypatch.setenv("ALERT_CHANNEL", "none")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", TOKEN)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert http.requests == []
    assert [(r["channel"], r["status"]) for r in alert_log.rows] == [
        ("none", "SKIPPED"),
        ("none", "DEDUPED"),
        ("none", "SKIPPED"),
    ]


def test_unknown_channel_sends_nothing(monkeypatch, alert_log, http):
    monkeypatch.setenv("ALERT_CHANNEL", "pigeon")
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert http.requests == []
    assert alert_log.rows[-1]["status"] == "SKIPPED"


def test_telegram_request_format(telegram_env, alert_log, http):
    notifier.send("ERROR", "run-1", "build_gold", "isi pesan")
    (req,) = http.requests
    assert req.method == "POST"
    assert req.url.host == "api.telegram.org"
    assert req.url.path == f"/bot{TOKEN}/sendMessage"
    body = json.loads(req.content)
    assert body["chat_id"] == CHAT_ID
    assert "isi pesan" in body["text"] and "ERROR" in body["text"] and "run-1" in body["text"]


def test_telegram_ok_false_counts_as_failed(telegram_env, alert_log, http):
    http.handler = lambda req: httpx.Response(200, json={"ok": False, "description": "chat not found"})
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_slack_payload_format(monkeypatch, alert_log, http):
    monkeypatch.setenv("ALERT_CHANNEL", "slack")
    monkeypatch.setenv("SLACK_WEBHOOK_URL", WEBHOOK)
    http.handler = lambda req: httpx.Response(200, text="ok")
    assert notifier.send("WARN", "run-1", "sla_miss", "lambat") is True
    (req,) = http.requests
    assert str(req.url) == WEBHOOK
    body = json.loads(req.content)
    assert set(body) == {"text"} and "lambat" in body["text"] and "WARN" in body["text"]
    assert alert_log.rows[-1]["channel"] == "slack"


def test_secrets_never_logged(telegram_env, alert_log, http, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)

    def boom(request):
        raise httpx.ConnectError(f"cannot connect to {request.url}", request=request)

    http.handler = boom
    notifier.send("ERROR", "run-1", "a", "x")
    http.handler = lambda req: httpx.Response(500)
    notifier.send("ERROR", "run-1", "b", "x")
    http.handler = lambda req: httpx.Response(200, json={"ok": True})
    notifier.send("ERROR", "run-1", "c", "x")
    monkeypatch.setenv("ALERT_CHANNEL", "slack")
    monkeypatch.setenv("SLACK_WEBHOOK_URL", WEBHOOK)
    http.handler = boom
    notifier.send("ERROR", "run-1", "d", "x")
    assert caplog.records, "kegagalan kirim harus dicatat di log"
    assert TOKEN not in caplog.text and "SECRET" not in caplog.text and "SECRETHOOK" not in caplog.text


# --- format pesan: hanya angka agregat dan nama cek/task ---
def test_message_has_no_customer_id():
    checks = [
        CheckResult("lake_to_db_revenue", "FAIL", Decimal("9747747.93"), Decimal("9747700.00")),
        CheckResult("rows", "FAIL", Decimal(1067371), Decimal(1067300)),
    ]
    msg = notifier.format_error(
        task="reconcile",
        ds="2011-12-09",
        error=ValueError("customer 13085 invoice 489434 price 6.95 bad row"),
        log_url="http://localhost:8080/log?task_id=reconcile",
        checks=checks,
    )
    for leaked in ("13085", "489434", "6.95", "bad row"):
        assert leaked not in msg
    assert "lake_to_db_revenue" in msg and "rows" in msg and "ValueError" in msg
    assert "9747747.93" in msg and "-47.93" in msg  # expected, selisih
    assert "reconcile" in msg and "http://localhost:8080/log" in msg and "2011-12-09" in msg


def test_error_message_keeps_stagefailed_summary():
    from retail_pipeline.run import StageFailed

    msg = notifier.format_error("build_gold", "2011-12-09", StageFailed("tes rekonsiliasi dbt tidak lulus: recon_curated"))
    assert "recon_curated" in msg and "StageFailed" in msg


def test_success_message_has_aggregates(telegram_env, alert_log, http):
    msg = notifier.format_success(
        raw=1067371, processed=1040000, rejected=27371, revenue=Decimal("19287250.57"), duration_s=754.2
    )
    notifier.send("INFO", "run-1", "run_success", msg)
    sent = json.loads(http.requests[0].content)["text"]
    for part in ("run-1", "1,067,371", "1,040,000", "27,371", "19,287,250.57", "12m 34s"):
        assert part in sent


def test_warn_message():
    msg = notifier.format_warn("build_gold", "melewati SLA 1 jam")
    assert "build_gold" in msg and "SLA" in msg


# --- integrasi: dedupe nyata lewat ops.alert_log ---
@pytest.mark.integration
def test_error_dedupe_against_postgres_alert_log(monkeypatch, http):
    monkeypatch.setenv("ALERT_CHANNEL", "none")
    run_id = f"test-alert-{uuid.uuid4().hex[:8]}"
    try:
        assert notifier.send("ERROR", run_id, "build_gold", "x") is False
        assert notifier.send("ERROR", run_id, "build_gold", "x") is False
        assert notifier.send("ERROR", run_id, "reconcile", "x") is False
        with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
            rows = conn.execute(
                "SELECT kind, level, channel, status FROM ops.alert_log WHERE run_id = %s ORDER BY sent_at",
                (run_id,),
            ).fetchall()
    finally:
        with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
            conn.execute("DELETE FROM ops.alert_log WHERE run_id = %s", (run_id,))
    assert rows == [
        ("build_gold", "ERROR", "none", "SKIPPED"),
        ("build_gold", "ERROR", "none", "DEDUPED"),
        ("reconcile", "ERROR", "none", "SKIPPED"),
    ]
    assert http.requests == []


def test_error_text_from_run_log_is_used_verbatim():
    # Teks dari ops.pipeline_run_log sudah disaring run_stage (StageFailed agregat atau nama kelas).
    msg = notifier.format_error("build_gold", "2011-12-09", "StageFailed: dbt build gagal (exit 1)")
    assert "Error: StageFailed: dbt build gagal (exit 1)" in msg


@pytest.mark.integration
def test_load_stage_error_reads_latest_failed_row():
    from psycopg.types.json import Jsonb

    rid = f"test-stage-err-{uuid.uuid4().hex[:8]}"
    dsn = Settings.from_env().postgres_dsn
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "INSERT INTO ops.pipeline_run_log (run_id, task, status, finished_at, details) VALUES "
            "(%s, 'build_gold', 'FAILED', now() - interval '1 minute', %s), (%s, 'build_gold', 'FAILED', now(), %s)",
            (rid, Jsonb({"error": "ValueError"}), rid, Jsonb({"error": "StageFailed: dbt build gagal (exit 1)"})),
        )
    try:
        assert notifier.load_stage_error(rid, "build_gold") == "StageFailed: dbt build gagal (exit 1)"
        assert notifier.load_stage_error(rid, "reconcile") is None
    finally:
        with psycopg.connect(dsn) as conn:
            conn.execute("DELETE FROM ops.pipeline_run_log WHERE run_id = %s", (rid,))
