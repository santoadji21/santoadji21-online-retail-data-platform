-- Jenis alert (task id / nama cek) untuk dedupe ERROR per (run_id, kind). Idempotent.
ALTER TABLE ops.alert_log ADD COLUMN IF NOT EXISTS kind text;
