-- Rincian baris ditolak per alasan untuk tiap run (agregat saja, tanpa data baris). Idempotent.
CREATE TABLE IF NOT EXISTS ops.reject_reasons (
    run_id   text    NOT NULL,
    reason   text    NOT NULL,
    rows     bigint  NOT NULL,
    quantity numeric,
    revenue  numeric,
    PRIMARY KEY (run_id, reason)
);
