"""Fase 9: alert Discord lewat incoming webhook (PLAN bagian 14.1).

`send` tidak pernah melempar: kegagalan kirim, timeout, atau konfigurasi kosong hanya dicatat di
log dan mengembalikan False. Setiap percobaan ditulis ke ops.alert_log (best-effort). Alert ERROR
dikirim sekali per (run_id, kind); bila ops.alert_log tak terbaca, alert tetap dikirim (fail-open).
Pesan hanya memuat angka agregat dan nama task/cek/kontrak.

Pesan dikirim sebagai satu embed Discord: warna per level (INFO hijau, WARN kuning, ERROR merah),
judul, deskripsi, dan field `run_id` + angka agregat.

Modul ini sengaja hanya bergantung pada httpx + psycopg (tanpa polars/datacontract) supaya bisa
diimpor langsung oleh callback Airflow di interpreter Airflow.
"""

import logging
import os
import time
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal, NamedTuple, Protocol

import httpx
import psycopg

log = logging.getLogger(__name__)
# httpx mencatat URL request di level INFO; URL webhook Discord memuat token.
for _name in ("httpx", "httpcore"):
    logging.getLogger(_name).setLevel(logging.WARNING)

Level = Literal["INFO", "WARN", "ERROR"]
TIMEOUT_S = 5.0
CHANNELS = ("discord", "none")
# Status yang menandai alert ERROR sudah "terkirim" untuk run+kind ini. FAILED tidak termasuk,
# supaya kegagalan kirim sementara tidak membungkam alert berikutnya.
DEDUPE_STATUSES = ("SENT", "SKIPPED")
COLORS = {"INFO": 0x2ECC71, "WARN": 0xF1C40F, "ERROR": 0xE74C3C}
USERNAME = "Retail Pipeline"
# Batas embed Discord (https://discord.com/developers/docs/resources/message#embed-object-embed-limits).
MAX_TITLE, MAX_DESCRIPTION, MAX_FIELD_NAME, MAX_FIELD_VALUE, MAX_FIELDS, MAX_EMBED_TOTAL = 256, 4096, 256, 1024, 25, 6000
MAX_RETRY_AFTER_S = 2.0  # 429 hanya dicoba ulang sekali, dan hanya bila jedanya pendek
_transport: httpx.BaseTransport | None = None  # diganti MockTransport di tes
_sleep = time.sleep  # diganti di tes agar 429 tidak benar-benar menunggu
# id pesan Discord terakhir yang terkirim (respons ?wait=true); dipakai tes black-box untuk membaca balik pesannya.
last_message_id: str | None = None


class NotifierError(Exception):
    """Pengiriman gagal. Pesan tidak boleh memuat token atau URL webhook."""


@dataclass
class Alert:
    """Isi alert terstruktur; dirender menjadi embed Discord, `str()` memberi versi teks polos."""

    title: str
    fields: list[tuple[str, str]] = field(default_factory=list)
    description: str = ""

    def __str__(self) -> str:
        lines = [self.title, *(f"{name}: {value}" for name, value in self.fields)]
        if self.description:
            lines.append(self.description)
        return "\n".join(lines)


def _clip(text: str, limit: int) -> str:
    if limit <= 0:
        return ""
    return text if len(text) <= limit else text[: limit - 1] + "…"


def build_payload(level: Level, run_id: str, alert: "Alert | str") -> dict:
    """Payload webhook Discord: satu embed, semua teks dipotong sesuai batas Discord."""
    if isinstance(alert, str):
        title, _, rest = alert.partition("\n")
        alert = Alert(title=title, description=rest)
    prefix = os.environ.get("ALERT_TITLE_PREFIX", "")
    title = _clip(f"{prefix}[{level}] {alert.title}", MAX_TITLE)
    fields = [{"name": "run_id", "value": _clip(run_id or "-", MAX_FIELD_VALUE), "inline": False}]
    for name, value in alert.fields[: MAX_FIELDS - 1]:
        fields.append({"name": _clip(name, MAX_FIELD_NAME), "value": _clip(str(value) or "-", MAX_FIELD_VALUE), "inline": True})
    footer = "online_retail"
    # Total seluruh teks embed dibatasi Discord: field terakhir dibuang dulu (run_id selalu dipertahankan).
    def used() -> int:
        return len(title) + len(footer) + sum(len(f["name"]) + len(f["value"]) for f in fields)

    while used() > MAX_EMBED_TOTAL and len(fields) > 1:
        fields.pop()
    description = _clip(alert.description, min(MAX_DESCRIPTION, MAX_EMBED_TOTAL - used()))
    embed = {
        "title": title,
        "color": COLORS[level],
        "fields": fields,
        "footer": {"text": footer},
        "timestamp": datetime.now(UTC).isoformat(),
    }
    if description:
        embed["description"] = description
    return {"username": USERNAME, "embeds": [embed], "allowed_mentions": {"parse": []}}


class DiscordNotifier:
    def __init__(self, webhook_url: str):
        self.webhook_url = webhook_url

    @classmethod
    def from_env(cls) -> "DiscordNotifier":
        url = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
        if not url:
            raise NotifierError("DISCORD_WEBHOOK_URL kosong")
        return cls(url)

    def deliver(self, payload: dict) -> str | None:
        """Kirim payload; mengembalikan id pesan. 429 dicoba ulang sekali bila retry_after pendek."""
        resp = _post(self.webhook_url, payload)
        if resp.status_code == 429:
            wait = _retry_after(resp)
            if wait is None or wait > MAX_RETRY_AFTER_S:
                raise NotifierError("Discord HTTP 429 (rate limit)")
            _sleep(wait)
            resp = _post(self.webhook_url, payload)
        if resp.status_code not in (200, 204):
            raise NotifierError(f"Discord HTTP {resp.status_code}")
        if resp.status_code == 200:
            try:
                return str(resp.json().get("id")) or None
            except ValueError:
                return None
        return None


def _retry_after(resp: httpx.Response) -> float | None:
    try:
        return float(resp.json().get("retry_after"))
    except (ValueError, TypeError, AttributeError):
        pass
    try:
        return float(resp.headers.get("retry-after", ""))
    except ValueError:
        return None


def _post(url: str, payload: dict) -> httpx.Response:
    try:
        with httpx.Client(timeout=TIMEOUT_S, transport=_transport) as client:
            # wait=true: Discord membalas 200 + objek pesan (berisi id), bukan 204 kosong.
            return client.post(url, params={"wait": "true"}, json=payload)
    except httpx.HTTPError as exc:
        # Pesan exception httpx bisa memuat URL (dan token); hanya nama kelas yang diteruskan.
        raise NotifierError(type(exc).__name__) from None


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


def send(level: Level, run_id: str, kind: str, message: "Alert | str") -> bool:
    """Kirim alert ke kanal ALERT_CHANNEL (discord | none). True hanya bila pesan benar-benar terkirim."""
    global last_message_id
    try:
        channel = os.environ.get("ALERT_CHANNEL", "discord").strip().lower()
        if level == "ERROR" and _seen(run_id, kind):
            _record(level, run_id, kind, channel, "DEDUPED")
            log.info("alert ERROR %s untuk run %s sudah pernah dikirim, dilewati", kind, run_id)
            return False
        if channel != "discord":
            if channel != "none":
                log.warning("ALERT_CHANNEL tidak dikenal (%s), alert tidak dikirim", channel)
            _record(level, run_id, kind, channel, "SKIPPED")
            return False
        status = "SENT"
        try:
            message_id = DiscordNotifier.from_env().deliver(build_payload(level, run_id, message))
            last_message_id = message_id
        except NotifierError as exc:
            log.warning("alert %s %s via %s gagal: %s", level, kind, channel, exc)
            status = "FAILED"
        _record(level, run_id, kind, channel, status)
        return status == "SENT"
    except Exception as exc:  # noqa: BLE001 - alert tidak boleh menjatuhkan pipeline
        log.warning("notifier gagal (%s); alert %s %s", type(exc).__name__, level, kind)
        return False


# --- format pesan: hanya angka agregat dan nama task / cek / kontrak ---
# run_id tidak ada di sini karena `send` selalu menaruhnya sebagai field pertama embed.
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
) -> Alert:
    fields = [("Task", task), ("ds", ds), ("Error", safe_error(error))]
    lines = []
    checks = list(checks)
    if checks:
        lines.append("Cek gagal (expected / actual / selisih):")
        for c in checks:
            lines.append(f"- {c.check_name}: {c.expected} / {c.actual} / {Decimal(c.actual) - Decimal(c.expected)}")
    if log_url:
        fields.append(("Log", log_url))
    return Alert(title=f"Task gagal: {task}", fields=fields, description="\n".join(lines))


def format_success(bronze: int, silver: int, quarantine: int, revenue: Decimal, duration_s: float) -> Alert:
    minutes, seconds = divmod(int(duration_s), 60)
    return Alert(
        title="Run sukses",
        fields=[
            ("Baris bronze", f"{bronze:,}"),
            ("Baris silver", f"{silver:,}"),
            ("Baris quarantine", f"{quarantine:,}"),
            ("Total revenue (gold)", f"{Decimal(revenue):,.2f}"),
            ("Durasi", f"{minutes}m {seconds:02d}s"),
        ],
    )


def format_warn(task: str, detail: str) -> Alert:
    return Alert(title=f"Task lambat: {task}", fields=[("Task", task)], description=detail)
