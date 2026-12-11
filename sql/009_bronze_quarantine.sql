-- Tier bronze dan quarantine di Postgres (PLAN bagian 6). Idempotent.
-- Berkas di MinIO tetap sumber kebenaran; tabel ini salinan agar seluruh alur bisa ditelusuri dengan SQL.
-- Kontrak: contracts/bronze_sales_raw.odcs.yaml dan contracts/silver_quarantine.odcs.yaml.
-- Keduanya memuat Customer ID dan data baris: TIDAK diberi grant ke bi_readonly (lihat 005_bi_readonly.sql).
CREATE SCHEMA IF NOT EXISTS bronze;

-- Satu baris = satu baris data CSV bronze apa adanya (semua kolom sumber teks). Dimuat sekali per ingest_date.
CREATE TABLE IF NOT EXISTS bronze.sales_raw (
    invoice           text,
    stock_code        text,
    description       text,
    quantity          text,
    invoice_date      text,
    price             text,
    customer_id       text,
    country           text,
    ingest_date       date        NOT NULL,
    source_row_number integer     NOT NULL,
    source_sha256     text        NOT NULL,
    loaded_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (ingest_date, source_row_number)
);

-- Baris yang ditolak tahap clean (nilai sumber apa adanya) + satu alasan. Diganti per partition_month.
CREATE TABLE IF NOT EXISTS silver.quarantine (
    invoice         text,
    stock_code      text,
    description     text,
    quantity        text,
    invoice_date    text,
    price           text,
    customer_id     text,
    country         text,
    reject_reason   text        NOT NULL,
    partition_month text        NOT NULL,
    run_id          text        NOT NULL,
    loaded_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quarantine_partition_month_idx ON silver.quarantine (partition_month);
CREATE INDEX IF NOT EXISTS quarantine_reject_reason_idx ON silver.quarantine (reject_reason);
