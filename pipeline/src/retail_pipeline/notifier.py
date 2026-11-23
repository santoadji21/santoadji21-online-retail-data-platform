"""Fase 9: alert Telegram / Slack (PLAN bagian 14.1).

`send` tidak pernah melempar: kegagalan kirim, timeout, atau konfigurasi kosong hanya dicatat di
log dan mengembalikan False. Setiap percobaan ditulis ke ops.alert_log (best-effort). Alert ERROR
dikirim sekali per (run_id, kind); bila ops.alert_log tak terbaca, alert tetap dikirim (fail-open). Pesan hanya memuat angka agregat dan nama task/cek/kontrak.

Modul ini sengaja hanya bergantung pada httpx + psycopg (tanpa polars/datacontract) supaya bisa
diimpor langsung oleh callback Airflow di interpreter Airflow.
"""

import logging
import os
from collections.abc import Iterable
from decimal import Decimal
from typing import Literal, NamedTuple, Protocol

import httpx
import psycopg

log = logging.getLogger(__name__)
# httpx mencatat URL request di level INFO; URL Telegram memuat token bot.
for _name in ("httpx", "httpcore"):
    logging.getLogger(_name).setLevel(logging.WARNING)

Level = Literal["INFO", "WARN", "ERROR"]
TIMEOUT_S = 5.0
CHANNELS = ("telegram", "slack", "none")
# Status yang menandai alert ERROR sudah "terkirim" untuk run+kind ini. FAILED tidak termasuk,
# supaya kegagalan kirim sementara tidak membungkam alert berikutnya.
DEDUPE_STATUSES = ("SENT", "SKIPPED")
_transport: httpx.BaseTransport | None = None  # diganti MockTransport di tes


class NotifierError(Exception):
    """Pengiriman gagal. Pesan tidak boleh memuat token atau URL webhook."""


class TelegramNotifier:
    def __init__(self, token: str, chat_id: str):
        self.token, self.chat_id = token, chat_id

    @classmethod
    def from_env(cls) -> "TelegramNotifier":
        token, chat_id = os.environ.get("TELEGRAM_BOT_TOKEN", ""), os.environ.get("TELEGRAM_CHAT_ID", "")
        if not token or not chat_id:
            raise NotifierError("TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID kosong")
        return cls(token, chat_id)

    def deliver(self, text: str) -> None:
        url = f"https://api.telegram.org/bot{self.token}/sendMessage"
        resp = _post(url, {"chat_id": self.chat_id, "text": text})
        if resp.status_code >= 300 or not _json_ok(resp):
            raise NotifierError(f"Telegram HTTP {resp.status_code}")


class SlackNotifier:
    def __init__(self, webhook_url: str):
        self.webhook_url = webhook_url

    @classmethod
    def from_env(cls) -> "SlackNotifier":
        url = os.environ.get("SLACK_WEBHOOK_URL", "")
        if not url:
            raise NotifierError("SLACK_WEBHOOK_URL kosong")
        return cls(url)

    def deliver(self, text: str) -> None:
        resp = _post(self.webhook_url, {"text": text})
        if resp.status_code >= 300:
            raise NotifierError(f"Slack HTTP {resp.status_code}")


def _post(url: str, payload: dict) -> httpx.Response:
    try:
        with httpx.Client(timeout=TIMEOUT_S, transport=_transport) as client:
            return client.post(url, json=payload)
    except httpx.HTTPError as exc:
        # Pesan exception httpx bisa memuat URL (dan token); hanya nama kelas yang diteruskan.
        raise NotifierError(type(exc).__name__) from None


def _json_ok(resp: httpx.Response) -> bool:
    try:
        return resp.json().get("ok") is True
    except ValueError:
        return False


class AlertLog(Protocol):
    def seen(self, run_id: str, kind: str) -> bool: ...
    def record(self, level: str, run_id: str, kind: str, channel: str, status: str) -> None: ...


class PostgresAlertLog:
    """ops.alert_log; DSN dibaca saat dipakai agar impor modul tidak butuh env."""

    def seen(self, run_id: str, kind: str) -> bool:
        with psycopg.connect(os.environ["POSTGRES_DSN"], connect_timeout=5) as conn:
            row = conn.execute(
                "SELECT 1 FROM ops.alert_log WHERE level = 'ERROR' AND run_id = %s AND kind = %s "
                "AND status = ANY(%s) LIMIT 1",
                (run_id, kind, list(DEDUPE_STATUSES)),
            ).fetchone()
        return row is not None

    def record(self, level: str, run_id: str, kind: str, channel: str, status: str) -> None:
        with psycopg.connect(os.environ["POSTGRES_DSN"], connect_timeout=5) as conn:
            conn.execute(
                "INSERT INTO ops.alert_log (level, run_id, kind, channel, status) VALUES (%s, %s, %s, %s, %s)",
                (level, run_id, kind, channel, status),
            )


alert_log: AlertLog = PostgresAlertLog()


def _seen(run_id: str, kind: str) -> bool:
    """Fail-open: bila ops.alert_log tak terbaca (mis. Postgres mati), anggap belum pernah dikirim.

    Duplikat saat DB mati lebih ringan daripada tidak ada alert sama sekali.
    """
    try:
        return alert_log.seen(run_id, kind)
    except Exception as exc:  # noqa: BLE001
        log.warning("cek dedupe alert gagal (%s); alert tetap dikirim", type(exc).__name__)
        return False


def _record(level: str, run_id: str, kind: str, channel: str, status: str) -> None:
    """Best-effort: gagal menulis ops.alert_log hanya dicatat di log."""
    try:
        alert_log.record(level, run_id, kind, channel, status)
    except Exception as exc:  # noqa: BLE001
        log.warning("alert %s %s (%s) tidak tercatat di ops.alert_log: %s", level, kind, status, type(exc).__name__)


def send(level: Level, run_id: str, kind: str, message: str) -> bool:
    """Kirim alert ke kanal ALERT_CHANNEL. True hanya bila pesan benar-benar terkirim."""
    try:
        channel = os.environ.get("ALERT_CHANNEL", "telegram").strip().lower()
        if level == "ERROR" and _seen(run_id, kind):
            _record(level, run_id, kind, channel, "DEDUPED")
            log.info("alert ERROR %s untuk run %s sudah pernah dikirim, dilewati", kind, run_id)
            return False
        if channel not in ("telegram", "slack"):
            if channel != "none":
                log.warning("ALERT_CHANNEL tidak dikenal (%s), alert tidak dikirim", channel)
            _record(level, run_id, kind, channel, "SKIPPED")
            return False
        status = "SENT"
        try:
            notifier = TelegramNotifier.from_env() if channel == "telegram" else SlackNotifier.from_env()
            notifier.deliver(f"[{level}] online_retail run_id={run_id}\n{message}")
        except NotifierError as exc:
            log.warning("alert %s %s via %s gagal: %s", level, kind, channel, exc)
            status = "FAILED"
        _record(level, run_id, kind, channel, status)
        return status == "SENT"
    except Exception as exc:  # noqa: BLE001 - alert tidak boleh menjatuhkan pipeline
        log.warning("notifier gagal (%s); alert %s %s", type(exc).__name__, level, kind)
        return False


# --- format pesan: hanya angka agregat dan nama task / cek / kontrak ---
# run_id tidak ada di sini karena `send` selalu menaruhnya di baris pertama pesan.
class FailedCheck(NamedTuple):
    check_name: str
    expected: Decimal
    actual: Decimal


def load_failed_checks(run_id: str) -> list[FailedCheck]:
    """Cek rekonsiliasi FAIL milik run_id dari ops.dq_results (angka agregat saja)."""
    with psycopg.connect(os.environ["POSTGRES_DSN"], connect_timeout=5) as conn:
        rows = conn.execute(
            "SELECT check_name, expected, actual FROM ops.dq_results "
            "WHERE run_id = %s AND status = 'FAIL' ORDER BY check_name",
            (run_id,),
        ).fetchall()
    return [FailedCheck(*r) for r in rows]


def load_stage_error(run_id: str, task: str) -> str | None:
    """Error terakhir tahap ini dari ops.pipeline_run_log; teksnya sudah disaring oleh run.run_stage."""
    with psycopg.connect(os.environ["POSTGRES_DSN"], connect_timeout=5) as conn:
        row = conn.execute(
            "SELECT details->>'error' FROM ops.pipeline_run_log WHERE run_id = %s AND task = %s "
            "AND status = 'FAILED' ORDER BY finished_at DESC NULLS LAST LIMIT 1",
            (run_id, task),
        ).fetchone()
    return row[0] if row else None


def safe_error(exc: BaseException | str | None) -> str:
    """StageFailed berisi agregat by construction; exception lain hanya nama kelasnya (bisa memuat data baris).

    String dianggap sudah aman (berasal dari load_stage_error).
    """
    if exc is None:
        return "tidak diketahui"
    if isinstance(exc, str):
        return exc[:300]
    if type(exc).__name__ == "StageFailed":
        return f"StageFailed: {str(exc)[:200]}"
    return type(exc).__name__


def format_error(
    task: str,
    ds: str,
    error: BaseException | str | None,
    log_url: str | None = None,
    checks: Iterable = (),
) -> str:
    lines = [f"Task gagal: {task}", f"ds: {ds}", f"Error: {safe_error(error)}"]
    checks = list(checks)
    if checks:
        lines.append("Cek gagal (expected / actual / selisih):")
        for c in checks:
            lines.append(f"- {c.check_name}: {c.expected} / {c.actual} / {Decimal(c.actual) - Decimal(c.expected)}")
    if log_url:
        lines.append(f"Log: {log_url}")
    return "\n".join(lines)


def format_success(raw: int, processed: int, rejected: int, revenue: Decimal, duration_s: float) -> str:
    minutes, seconds = divmod(int(duration_s), 60)
    return "\n".join(
        [
            "Run sukses",
            f"Baris raw / processed / rejected: {raw:,} / {processed:,} / {rejected:,}",
            f"Total revenue: {Decimal(revenue):,.2f}",
            f"Durasi: {minutes}m {seconds:02d}s",
        ]
    )


def format_warn(task: str, detail: str) -> str:
    return f"Task lambat: {task}\n{detail}"
