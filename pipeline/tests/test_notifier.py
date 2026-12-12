"""Tes white-box notifier Discord: HTTP dimock (httpx.MockTransport), payload embed diperiksa langsung,
alert_log in-memory; dua tes integrasi ke Postgres. Tes black-box (webhook sungguhan) ada di
test_discord_blackbox.py dengan marker `discord`."""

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

TOKEN = "SECRET-webhook-token-value"
WEBHOOK = f"https://discord.com/api/webhooks/123456789/{TOKEN}"


def ok_message(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"id": "1111", "channel_id": "2222"})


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

        handler = staticmethod(ok_message)

    rec = Recorder()
    rec.requests = []

    def dispatch(request):
        rec.requests.append(request)
        return rec.handler(request)

    monkeypatch.setattr(notifier, "_transport", httpx.MockTransport(dispatch))
    return rec


@pytest.fixture
def discord_env(monkeypatch):
    monkeypatch.setenv("ALERT_CHANNEL", "discord")
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    monkeypatch.delenv("ALERT_TITLE_PREFIX", raising=False)
    monkeypatch.setattr(notifier, "_sleep", lambda s: None)


def embed_of(request: httpx.Request) -> dict:
    body = json.loads(request.content)
    assert body["username"] == notifier.USERNAME
    assert body["allowed_mentions"] == {"parse": []}  # pesan tidak pernah me-mention siapa pun
    (embed,) = body["embeds"]
    return embed


def fields_of(embed: dict) -> dict:
    return {f["name"]: f["value"] for f in embed["fields"]}


def test_error_alert_sent_once_per_run_and_kind(discord_env, alert_log, http):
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
    assert all(r["channel"] == "discord" for r in alert_log.rows)


def test_failed_send_does_not_block_later_error(discord_env, alert_log, http):
    http.handler = lambda req: httpx.Response(500)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    http.handler = ok_message
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert [r["status"] for r in alert_log.rows] == ["FAILED", "SENT"]


def test_timeout_does_not_raise(discord_env, alert_log, http):
    def slow(request):
        raise httpx.ReadTimeout("timed out", request=request)

    http.handler = slow
    assert notifier.send("ERROR", "run-1", "ingest_bronze", "x") is False
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_client_uses_five_second_timeout(discord_env, alert_log, http):
    seen = {}

    def handler(request):
        seen.update(request.extensions["timeout"])
        return ok_message(request)

    http.handler = handler
    notifier.send("INFO", "run-1", "run_success", "x")
    assert seen == {"connect": 5.0, "read": 5.0, "write": 5.0, "pool": 5.0}


@pytest.mark.parametrize("value", [None, "", "   "])
def test_missing_webhook_returns_false_without_raising(discord_env, alert_log, http, monkeypatch, value):
    if value is None:
        monkeypatch.delenv("DISCORD_WEBHOOK_URL")
    else:
        monkeypatch.setenv("DISCORD_WEBHOOK_URL", value)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert http.requests == []
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_db_down_still_delivers_error_once_without_raising(discord_env, http, monkeypatch, caplog):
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


def test_record_failure_after_delivery_still_returns_true(discord_env, http, monkeypatch):
    class RecordBroken(MemoryAlertLog):
        def record(self, *a):
            raise psycopg.OperationalError("connection lost")

    monkeypatch.setattr(notifier, "alert_log", RecordBroken())
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert notifier.send("INFO", "run-1", "run_success", "x") is True
    assert len(http.requests) == 2


def test_channel_none_sends_nothing(monkeypatch, alert_log, http):
    monkeypatch.setenv("ALERT_CHANNEL", "none")
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert http.requests == []
    assert [(r["channel"], r["status"]) for r in alert_log.rows] == [
        ("none", "SKIPPED"),
        ("none", "DEDUPED"),
        ("none", "SKIPPED"),
    ]


@pytest.mark.parametrize("channel", ["pigeon", "telegram", "slack"])
def test_unknown_channel_sends_nothing(monkeypatch, alert_log, http, channel):
    # Telegram dan Slack sudah dihapus: nilai lama di .env tidak boleh diam-diam mengirim ke mana pun.
    monkeypatch.setenv("ALERT_CHANNEL", channel)
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", WEBHOOK)
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert http.requests == []
    assert alert_log.rows[-1]["status"] == "SKIPPED"


def test_default_channel_is_discord(discord_env, alert_log, http, monkeypatch):
    monkeypatch.delenv("ALERT_CHANNEL")
    assert notifier.send("INFO", "run-1", "run_success", "x") is True
    assert alert_log.rows[-1]["channel"] == "discord"


def test_discord_request_format(discord_env, alert_log, http):
    assert notifier.send("ERROR", "run-1", "build_gold", "judul\nisi pesan") is True
    (req,) = http.requests
    assert req.method == "POST"
    assert req.url.host == "discord.com"
    assert req.url.path == f"/api/webhooks/123456789/{TOKEN}"
    assert req.url.params["wait"] == "true"
    embed = embed_of(req)
    assert embed["title"] == "[ERROR] judul"
    assert embed["description"] == "isi pesan"
    assert embed["fields"][0] == {"name": "run_id", "value": "run-1", "inline": False}
    assert embed["footer"] == {"text": "online_retail"}
    assert embed["timestamp"]
    assert notifier.last_message_id == "1111"


@pytest.mark.parametrize(("level", "color"), [("INFO", 0x2ECC71), ("WARN", 0xF1C40F), ("ERROR", 0xE74C3C)])
def test_embed_color_per_level(discord_env, alert_log, http, level, color):
    notifier.send(level, "run-1", "k", "x")
    assert embed_of(http.requests[0])["color"] == color


def test_204_without_body_counts_as_sent(discord_env, alert_log, http):
    http.handler = lambda req: httpx.Response(204)
    assert notifier.send("INFO", "run-1", "run_success", "x") is True
    assert alert_log.rows[-1]["status"] == "SENT"


@pytest.mark.parametrize("code", [400, 401, 403, 404, 500, 502])
def test_http_error_counts_as_failed(discord_env, alert_log, http, code):
    http.handler = lambda req: httpx.Response(code, json={"message": "Unknown Webhook", "code": 10015})
    assert notifier.send("INFO", "run-1", "run_success", "x") is False
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_rate_limit_retried_once(discord_env, alert_log, http, monkeypatch):
    waits = []
    monkeypatch.setattr(notifier, "_sleep", waits.append)
    responses = iter([httpx.Response(429, json={"retry_after": 0.4, "global": False}), ok_message(None)])
    http.handler = lambda req: next(responses)
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is True
    assert len(http.requests) == 2 and waits == [0.4]
    assert alert_log.rows[-1]["status"] == "SENT"


def test_rate_limit_uses_retry_after_header(discord_env, alert_log, http, monkeypatch):
    waits = []
    monkeypatch.setattr(notifier, "_sleep", waits.append)
    responses = iter([httpx.Response(429, headers={"Retry-After": "1"}), httpx.Response(204)])
    http.handler = lambda req: next(responses)
    assert notifier.send("INFO", "run-1", "k", "x") is True
    assert waits == [1.0]


def test_rate_limit_twice_fails_without_raising(discord_env, alert_log, http):
    http.handler = lambda req: httpx.Response(429, json={"retry_after": 0.1})
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert len(http.requests) == 2  # satu percobaan ulang saja
    assert alert_log.rows[-1]["status"] == "FAILED"


def test_long_rate_limit_not_waited(discord_env, alert_log, http, monkeypatch):
    waits = []
    monkeypatch.setattr(notifier, "_sleep", waits.append)
    http.handler = lambda req: httpx.Response(429, json={"retry_after": 30})
    assert notifier.send("ERROR", "run-1", "build_gold", "x") is False
    assert len(http.requests) == 1 and waits == []


def test_payload_respects_discord_limits():
    alert = notifier.Alert(
        title="T" * 400,
        fields=[(f"f{i}" * 200, "v" * 2000) for i in range(40)],
        description="d" * 10_000,
    )
    embed = notifier.build_payload("ERROR", "r" * 2000, alert)["embeds"][0]
    assert len(embed["title"]) <= notifier.MAX_TITLE
    assert len(embed["fields"]) <= notifier.MAX_FIELDS
    assert all(len(f["name"]) <= notifier.MAX_FIELD_NAME and len(f["value"]) <= notifier.MAX_FIELD_VALUE for f in embed["fields"])
    assert len(embed.get("description", "")) <= notifier.MAX_DESCRIPTION
    total = len(embed["title"]) + len(embed.get("description", "")) + len(embed["footer"]["text"])
    total += sum(len(f["name"]) + len(f["value"]) for f in embed["fields"])
    assert total <= notifier.MAX_EMBED_TOTAL


def test_title_prefix_from_env(discord_env, alert_log, http, monkeypatch):
    monkeypatch.setenv("ALERT_TITLE_PREFIX", "[TEST] ")
    notifier.send("WARN", "run-1", "sla_miss", notifier.format_warn("build_gold", "lambat"))
    assert embed_of(http.requests[0])["title"] == "[TEST] [WARN] Task lambat: build_gold"


def test_secrets_never_logged(discord_env, alert_log, http, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)

    def boom(request):
        raise httpx.ConnectError(f"cannot connect to {request.url}", request=request)

    http.handler = boom
    notifier.send("ERROR", "run-1", "a", "x")
    http.handler = lambda req: httpx.Response(500)
    notifier.send("ERROR", "run-1", "b", "x")
    http.handler = lambda req: httpx.Response(429, json={"retry_after": 60})
    notifier.send("ERROR", "run-1", "c", "x")
    http.handler = ok_message
    notifier.send("ERROR", "run-1", "d", "x")
    assert caplog.records, "kegagalan kirim harus dicatat di log"
    assert TOKEN not in caplog.text and "SECRET" not in caplog.text and "webhooks/" not in caplog.text


# --- format pesan: hanya angka agregat dan nama cek/task ---
def test_message_has_no_customer_id():
    checks = [
        CheckResult("lake_to_db_revenue", "FAIL", Decimal("9747747.93"), Decimal("9747700.00")),
        CheckResult("rows", "FAIL", Decimal(1067371), Decimal(1067300)),
    ]
    msg = str(notifier.format_error(
        task="reconcile",
        ds="2011-12-09",
        error=ValueError("customer 13085 invoice 489434 price 6.95 bad row"),
        log_url="http://localhost:8080/log?task_id=reconcile",
        checks=checks,
    ))
    for leaked in ("13085", "489434", "6.95", "bad row"):
        assert leaked not in msg
    assert "lake_to_db_revenue" in msg and "rows" in msg and "ValueError" in msg
    assert "9747747.93" in msg and "-47.93" in msg  # expected, selisih
    assert "reconcile" in msg and "http://localhost:8080/log" in msg and "2011-12-09" in msg


def test_error_message_keeps_stagefailed_summary():
    from retail_pipeline.run import StageFailed

    msg = str(notifier.format_error("build_gold", "2011-12-09", StageFailed("tes rekonsiliasi dbt tidak lulus: recon_gold")))
    assert "recon_gold" in msg and "StageFailed" in msg


def test_success_message_has_aggregates(discord_env, alert_log, http):
    msg = notifier.format_success(
        bronze=1067371, silver=1040000, quarantine=27371, revenue=Decimal("19287250.57"), duration_s=754.2
    )
    notifier.send("INFO", "run-1", "run_success", msg)
    embed = embed_of(http.requests[0])
    assert embed["title"] == "[INFO] Run sukses" and embed["color"] == notifier.COLORS["INFO"]
    assert fields_of(embed) == {
        "run_id": "run-1",
        "Baris bronze": "1,067,371",
        "Baris silver": "1,040,000",
        "Baris quarantine": "27,371",
        "Total revenue (gold)": "19,287,250.57",
        "Durasi": "12m 34s",
    }


def test_error_embed_lists_failed_checks(discord_env, alert_log, http):
    checks = [CheckResult("silver_lake_to_db_revenue", "FAIL", Decimal("100.00"), Decimal("101.00"))]
    msg = notifier.format_error("reconcile", "2011-12-09", "StageFailed: rekonsiliasi gagal", "http://log", checks)
    notifier.send("ERROR", "run-1", "reconcile", msg)
    embed = embed_of(http.requests[0])
    assert embed["title"] == "[ERROR] Task gagal: reconcile" and embed["color"] == notifier.COLORS["ERROR"]
    f = fields_of(embed)
    assert f["Task"] == "reconcile" and f["ds"] == "2011-12-09" and f["Log"] == "http://log"
    assert f["Penyebab"] == "StageFailed: rekonsiliasi gagal"
    assert "- silver_lake_to_db_revenue: 100.00 / 101.00 / 1.00" in embed["description"]


def test_warn_message(discord_env, alert_log, http):
    msg = notifier.format_warn("build_gold", "melewati SLA 1 jam")
    assert "build_gold" in str(msg) and "SLA" in str(msg)
    notifier.send("WARN", "run-1", "sla_miss", msg)
    embed = embed_of(http.requests[0])
    assert embed["color"] == notifier.COLORS["WARN"] and embed["description"] == "melewati SLA 1 jam"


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
    msg = str(notifier.format_error("build_gold", "2011-12-09", "StageFailed: dbt build gagal (exit 1)"))
    assert "Penyebab: StageFailed: dbt build gagal (exit 1)" in msg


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


# --- alasan sukses/gagal: alert harus bisa dipahami tanpa membuka log ---
def test_error_explains_cause_meaning_impact_and_action(discord_env, alert_log, http):
    contracts = [notifier.FailedContract("silver_sales", ["invoice_ts harus dalam cakupan data 2009-12-01 s/d 2011-12-09."])]
    msg = notifier.format_error("validate_silver", "2011-12-11", "StageFailed: kontrak silver_sales gagal", contracts=contracts)
    notifier.send("ERROR", "run-1", "validate_silver", msg)
    embed = embed_of(http.requests[0])
    f = fields_of(embed)
    assert f["Penyebab"] == "StageFailed: kontrak silver_sales gagal"
    assert "kontrak silver_sales" in f["Arti"]
    assert "tidak berubah" in f["Dampak"] or "tetap" in f["Dampak"]
    assert "Retry tidak membantu" in f["Tindakan"]
    assert "**Kontrak gagal:**" in embed["description"]
    assert "- silver_sales: invoice_ts harus dalam cakupan data" in embed["description"]


@pytest.mark.parametrize("task", ["ingest_bronze", "build_silver", "validate_silver", "publish_silver", "load_silver_to_pg",
                                  "build_gold", "score_customers", "validate_gold", "reconcile", "publish_gold"])
def test_every_pipeline_task_has_a_failure_guide(task):
    from retail_pipeline import run

    assert task in dict(run.STAGES)
    meaning, impact, action = notifier.FAILURE_GUIDE[task]
    assert meaning and impact and action


def test_failure_guide_covers_exactly_the_pipeline_stages():
    from retail_pipeline import run

    assert set(notifier.FAILURE_GUIDE) == {name for name, _ in run.STAGES}


def test_unknown_task_still_gets_generic_guide():
    f = dict(notifier.format_error("mystery", "2011-12-09", None).fields)
    assert f["Penyebab"] == "tidak diketahui" and f["Arti"] and f["Tindakan"]


def test_long_failure_lists_are_capped():
    checks = [CheckResult(f"c{i}", "FAIL", Decimal(1), Decimal(2)) for i in range(20)]
    contracts = [notifier.FailedContract(f"gold_{i}", ["x"]) for i in range(20)]
    msg = notifier.format_error("reconcile", "2011-12-09", "StageFailed: x", checks=checks, contracts=contracts)
    assert f"+{20 - notifier.MAX_LISTED} cek lagi" in msg.description
    assert f"+{20 - notifier.MAX_LISTED} kontrak lagi" in msg.description


def test_success_explains_why(discord_env, alert_log, http):
    msg = notifier.format_success(
        bronze=1067371, silver=776579, quarantine=290792, revenue=Decimal("17068582.72"), duration_s=150,
        contracts=(27, 27), dq_checks=(18, 18), dbt_tests=190,
        reasons={"missing_customer_id": 243007, "cancelled_invoice": 19494},
    )
    notifier.send("INFO", "run-1", "run_success", msg)
    desc = embed_of(http.requests[0])["description"]
    assert "**Kenapa sukses:**" in desc
    assert "kontrak ODCS 27/27 lulus" in desc and "cek rekonsiliasi 18/18 PASS" in desc and "190 tes dbt lulus" in desc
    assert "1,067,371 = 776,579 + 290,792" in desc
    assert desc.index("missing_customer_id 243,007") < desc.index("cancelled_invoice 19,494")  # terbanyak dulu


def test_failure_context_is_fail_open(monkeypatch):
    def down(*a, **k):
        raise psycopg.OperationalError("db down")

    monkeypatch.setattr(notifier, "load_stage_error", down)
    ctx = notifier.failure_context("run-1", "reconcile", "fallback")
    assert ctx == {"error": "fallback", "checks": [], "contracts": []}


@pytest.mark.integration
def test_load_failed_contracts_reads_rule_names_only():
    from psycopg.types.json import Jsonb

    rid = f"test-contract-{uuid.uuid4().hex[:8]}"
    dsn = Settings.from_env().postgres_dsn
    details = {"failed": [{"name": "invoice_ts_in_coverage", "field": None, "result": "failed"},
                          {"name": "required", "field": "price", "result": "failed"}]}
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "INSERT INTO ops.contract_results (run_id, contract, version, status, details) VALUES "
            "(%s, 'silver_sales', '2.0.0', 'FAILED', %s), (%s, 'gold_x', '2.0.0', 'PASSED', '{}')",
            (rid, Jsonb(details), rid),
        )
    try:
        assert notifier.load_failed_contracts(rid) == [
            notifier.FailedContract("silver_sales", ["invoice_ts_in_coverage", "price / required"])
        ]
    finally:
        with psycopg.connect(dsn) as conn:
            conn.execute("DELETE FROM ops.contract_results WHERE run_id = %s", (rid,))
