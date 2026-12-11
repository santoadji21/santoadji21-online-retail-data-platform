-- Fase 4: tabel silver.sales (salinan Parquet silver di Postgres), bertipe kuat (cek tipe Parquet oleh datacontract-cli hanya warning,
-- jadi tipe kolom di sini yang menggagalkan load bila tidak cocok). invoice_ts tanpa zona waktu.
CREATE TABLE IF NOT EXISTS silver.sales (
    invoice       text          NOT NULL,
    stock_code    text          NOT NULL,
    description   text,
    quantity      integer       NOT NULL,
    invoice_ts    timestamp     NOT NULL,
    price         numeric(10,2) NOT NULL,
    customer_id   integer,
    country       text,
    invoice_month char(7)       NOT NULL,
    run_id        text          NOT NULL,
    loaded_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sales_invoice_month_idx ON silver.sales (invoice_month);
