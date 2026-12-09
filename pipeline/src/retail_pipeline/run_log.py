"""Catatan eksekusi tahap pipeline di ops.pipeline_run_log."""

import psycopg
from psycopg.types.json import Jsonb

from retail_pipeline.config import Settings


def start(run_id: str, task: str) -> None:
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        conn.execute(
            "INSERT INTO ops.pipeline_run_log (run_id, task, status) VALUES (%s, %s, 'RUNNING')",
            (run_id, task),
        )


def finish(run_id: str, task: str, status: str, details: dict) -> None:
    """Perbarui baris RUNNING milik (run_id, task); bila tidak ada, sisipkan baris baru agar tidak hilang."""
    with psycopg.connect(Settings.from_env().postgres_dsn) as conn:
        cur = conn.execute(
            "UPDATE ops.pipeline_run_log SET status = %s, finished_at = now(), details = %s "
            "WHERE run_id = %s AND task = %s AND status = 'RUNNING'",
            (status, Jsonb(details), run_id, task),
        )
        if cur.rowcount == 0:
            conn.execute(
                "INSERT INTO ops.pipeline_run_log (run_id, task, status, finished_at, details) "
                "VALUES (%s, %s, %s, now(), %s)",
                (run_id, task, status, Jsonb(details)),
            )
