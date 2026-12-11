-- Medallion (PLAN bagian 6): bronze = salinan CSV sumber apa adanya (bronze.sales_raw, 009), silver = data bersih
-- (silver.sales dari Parquet silver, silver.quarantine untuk baris ditolak, view dbt stg_sales, seed), gold = model
-- analitik dbt (dimensi, fakta, tabel analitik, keluaran ML), ops = log pipeline. Sumber kebenaran tiap tier tetap
-- berkas di MinIO; bronze dan quarantine memuat Customer ID sehingga tidak dibaca API BI.
CREATE SCHEMA IF NOT EXISTS bronze;
CREATE SCHEMA IF NOT EXISTS silver;
CREATE SCHEMA IF NOT EXISTS gold;
CREATE SCHEMA IF NOT EXISTS ops;
