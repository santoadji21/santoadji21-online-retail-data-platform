"""Tes black-box alert Discord: webhook SUNGGUHAN, pesan sukses dan gagal benar-benar terkirim.

Opt-in: hanya jalan lewat `make test-discord` (marker `discord`) dan dilewati bila DISCORD_WEBHOOK_URL
kosong. Tes hanya memakai antarmuka publik (`run.run_all`, `notifier.send` + formatter) lalu membaca
balik pesan dari Discord (GET webhook/messages/<id>) untuk memastikan judul, warna, dan field-nya.
Postgres tidak dipakai: run_log, run_summary, dan alert_log distub; yang nyata hanya jalur HTTP ke Discord.

Setiap judul diberi prefiks "[TEST] " (ALERT_TITLE_PREFIX) agar mudah dibedakan dari alert sungguhan.
"""

import os
import uuid
from decimal import Decimal

import httpx
import pytest

from retail_pipeline import contracts, notifier, run
from retail_pipeline.quality import CheckResult

pytestmark = pytest.mark.discord

WEBHOOK = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
SESSION = uuid.uuid4().hex[:6]

if not WEBHOOK:
    pytest.skip("DISCORD_WEBHOOK_URL kosong: tes black-box Discord dilewati", allow_module_level=True)


class MemoryAlertLog:
    def __init__(self):
        self.rows: list[dict] = []

    def seen(self, run_id, kind):
        return any(
            r["level"] == "ERROR" and r["run_id"] == run_id and r["kind"] == kind and r["status"] in notifier.DEDUPE_STATUSES
            for r in self.rows
        )

    def record(self, level, run_id, kind, channel, status):
        self.rows.append({"level": level, "run_id": run_id, "kind": kind, "channel": channel, "status": status})


@pytest.fixture
def alert_log(monkeypatch):
    log = MemoryAlertLog()
    monkeypatch.setattr(notifier, "alert_log", log)
    monkeypatch.setattr(notifier, "_transport", None)  # HTTP sungguhan
    monkeypatch.setattr(notifier, "last_message_id", None)
    # conftest memaksa ALERT_CHANNEL=none; tes ini sengaja mengirim.
    monkeypatch.setenv("ALERT_CHANNEL", "discord")
    monkeypatch.setenv("ALERT_TITLE_PREFIX", "[TEST] ")
    return log


@pytest.fixture
def offline_run(monkeypatch):
    """run_all tanpa Postgres: pencatatan run_log dan ringkasan angka distub (angka contoh, agregat)."""
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: None)
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: None)
    monkeypatch.setattr(
        run,
        "run_summary",
        lambda rid: {
            "bronze": 1067371,
            "silver": 776579,
            "quarantine": 290792,
            "revenue": Decimal("17068582.72"),
            "duration_s": 154.0,
        },
    )


def run_id(case: str) -> str:
    return f"test-discord-{SESSION}-{case}"


def fetch_message(message_id: str) -> dict:
    """Baca balik pesan yang dikirim webhook ini (Discord: GET /webhooks/{id}/{token}/messages/{message_id})."""
    resp = httpx.get(f"{WEBHOOK}/messages/{message_id}", timeout=10)
    assert resp.status_code == 200, f"pesan tidak terbaca dari Discord (HTTP {resp.status_code})"
    (embed,) = resp.json()["embeds"]
    return embed


def assert_delivered(alert_log, rid: str, level: str, title: str) -> dict:
    assert alert_log.rows[-1] == {"level": level, "run_id": rid, "kind": alert_log.rows[-1]["kind"], "channel": "discord", "status": "SENT"}
    assert notifier.last_message_id, "Discord tidak mengembalikan id pesan"
    embed = fetch_message(notifier.last_message_id)
    assert embed["title"] == f"[TEST] [{level}] {title}"
    assert embed["color"] == notifier.COLORS[level]
    fields = {f["name"]: f["value"] for f in embed["fields"]}
    assert fields["run_id"] == rid
    return embed


# --- 1. sukses: run_all lengkap mengirim ringkasan INFO (hijau) ---
def test_success_run_sends_green_summary(alert_log, offline_run, monkeypatch):
    rid = run_id("success")
    monkeypatch.setattr(run, "STAGES", (("extract_to_bronze", lambda d, r: {}), ("clean_to_silver", lambda d, r: {})))
    assert run.run_all("2011-12-09", rid) == "SUCCESS"
    embed = assert_delivered(alert_log, rid, "INFO", "Run sukses")
    fields = {f["name"]: f["value"] for f in embed["fields"]}
    assert fields["Baris bronze"] == "1,067,371"
    assert fields["Baris silver"] == "776,579"
    assert fields["Baris quarantine"] == "290,792"
    assert fields["Total revenue (gold)"] == "17,068,582.72"


# --- 2. gagal: tahap melempar StageFailed, run_all mengirim ERROR (merah) ---
def test_stage_failure_sends_red_error(alert_log, offline_run, monkeypatch):
    rid = run_id("stage-failed")

    def boom(d, r):
        raise run.StageFailed("dbt build gagal (exit 1)")

    monkeypatch.setattr(run, "STAGES", (("extract_to_bronze", lambda d, r: {}), ("dbt_build", boom)))
    assert run.run_all("2011-12-09", rid) == "FAILED"
    embed = assert_delivered(alert_log, rid, "ERROR", "Task gagal: dbt_build")
    fields = {f["name"]: f["value"] for f in embed["fields"]}
    assert fields["Penyebab"] == "StageFailed: dbt build gagal (exit 1)"
    assert fields["ds"] == "2011-12-09"


# --- 3. gagal: kontrak ODCS silver dilanggar ---
def test_contract_violation_sends_red_error(alert_log, offline_run, monkeypatch):
    rid = run_id("contract")
    monkeypatch.setattr(contracts, "validate", lambda path, run_id: False)
    monkeypatch.setattr(run, "STAGES", (("validate_contract_silver", run.stage_validate_silver),))
    assert run.run_all("2011-12-09", rid) == "FAILED"
    embed = assert_delivered(alert_log, rid, "ERROR", "Task gagal: validate_contract_silver")
    assert "kontrak silver_sales gagal" in {f["name"]: f["value"] for f in embed["fields"]}["Penyebab"]


# --- 4. gagal: rekonsiliasi tidak cocok, cek expected/actual/selisih ikut terkirim ---
def test_reconcile_mismatch_lists_failed_checks(alert_log):
    rid = run_id("reconcile")
    checks = [
        CheckResult("silver_lake_to_db_revenue", "FAIL", Decimal("17068582.72"), Decimal("17068583.72")),
        CheckResult("gold_daily_sales_revenue", "FAIL", Decimal("17068582.72"), Decimal("17068500.00")),
    ]
    msg = notifier.format_error("reconcile", "2011-12-09", "StageFailed: rekonsiliasi gagal", checks=checks)
    assert notifier.send("ERROR", rid, "reconcile", msg) is True
    embed = assert_delivered(alert_log, rid, "ERROR", "Task gagal: reconcile")
    assert "- silver_lake_to_db_revenue: 17068582.72 / 17068583.72 / 1.00" in embed["description"]
    assert "- gold_daily_sales_revenue: 17068582.72 / 17068500.00 / -82.72" in embed["description"]


# --- 5. peringatan: SLA terlewati (kuning), format yang sama dengan callback Airflow ---
def test_sla_miss_sends_yellow_warning(alert_log):
    rid = run_id("sla")
    msg = notifier.format_warn("dbt_build, load_silver", "melewati SLA 30 menit")
    assert notifier.send("WARN", rid, "sla_miss", msg) is True
    embed = assert_delivered(alert_log, rid, "WARN", "Task lambat: dbt_build, load_silver")
    assert embed["description"] == "melewati SLA 30 menit"


# --- 6. gagal kirim: webhook dengan token salah ditolak Discord, send() tidak melempar ---
def test_invalid_webhook_fails_without_raising(alert_log, monkeypatch):
    base, _, _token = WEBHOOK.rpartition("/")
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", f"{base}/token-salah-{SESSION}")
    assert notifier.send("ERROR", run_id("invalid"), "dbt_build", "tidak boleh terkirim") is False
    assert alert_log.rows[-1]["status"] == "FAILED"
    assert notifier.last_message_id is None


# --- 7. dedupe: ERROR kedua untuk run+kind yang sama tidak dikirim ulang ---
def test_error_is_sent_once_per_run_and_kind(alert_log):
    rid = run_id("dedupe")
    msg = notifier.format_error("reconcile", "2011-12-09", "StageFailed: rekonsiliasi gagal")
    assert notifier.send("ERROR", rid, "reconcile", msg) is True
    first_id = notifier.last_message_id
    assert notifier.send("ERROR", rid, "reconcile", msg) is False
    assert [r["status"] for r in alert_log.rows] == ["SENT", "DEDUPED"]
    assert notifier.last_message_id == first_id  # tidak ada pesan kedua
