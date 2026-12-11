-- Migrasi ke medallion (PLAN bagian 6) untuk database yang dibuat sebelum rename raw/processed/marts.
-- Nama berkas 000 disengaja: `make db-init` menerapkan sql/*.sql berurutan, dan migrasi harus jalan
-- SEBELUM 001 membuat schema silver/gold baru (kalau tidak, RENAME bentrok dengan schema kosong).
-- Idempotent: pada database baru atau yang sudah dimigrasi, semua langkah tidak melakukan apa-apa.
--
--   raw_lake -> silver   (silver.sales; grant dan default privileges ikut karena terikat OID schema)
--   marts    -> gold     (tabel dbt + gold.customer_churn_score / customer_cluster_summary)
--   staging  -> dihapus  (hanya view dbt + seed; `dbt build` membangunnya ulang di schema silver)
--
-- Histori ops ikut diganti agar halaman Pipeline & DQ dan tool MCP tetap membaca run lama (nama task: 008).
DO $$
BEGIN
    IF to_regnamespace('raw_lake') IS NOT NULL AND to_regnamespace('silver') IS NULL THEN
        ALTER SCHEMA raw_lake RENAME TO silver;
    END IF;
    IF to_regnamespace('marts') IS NOT NULL AND to_regnamespace('gold') IS NULL THEN
        ALTER SCHEMA marts RENAME TO gold;
    END IF;
    IF to_regnamespace('staging') IS NOT NULL THEN
        DROP SCHEMA staging CASCADE;
    END IF;

    -- Nama task (extract_to_raw -> ingest_bronze, dst.) diganti oleh sql/008_rename_pipeline_tasks.sql; di sini hanya
    -- kunci ringkasan tahap clean dan failed_stage run_all, yang tidak disentuh 008.
    IF to_regclass('ops.pipeline_run_log') IS NOT NULL THEN
        -- Ringkasan baris tahap clean: {raw, processed, rejected} -> {bronze, silver, quarantine}.
        UPDATE ops.pipeline_run_log
        SET details = (details - 'raw' - 'processed' - 'rejected')
            || jsonb_build_object('bronze', details -> 'raw', 'silver', details -> 'processed',
                                  'quarantine', details -> 'rejected')
        WHERE task IN ('clean_to_processed', 'build_silver') AND details ? 'raw';
        UPDATE ops.pipeline_run_log
        SET details = jsonb_set(details, '{failed_stage}', to_jsonb(CASE details ->> 'failed_stage'
                WHEN 'extract_to_raw' THEN 'ingest_bronze'
                WHEN 'clean_to_processed' THEN 'build_silver'
                WHEN 'validate_contract_processed' THEN 'validate_silver'
                WHEN 'load_raw_lake' THEN 'load_silver_to_pg'
                WHEN 'dbt_build' THEN 'build_gold'
                WHEN 'ml_models' THEN 'score_customers'
                WHEN 'validate_contract_marts' THEN 'validate_gold'
            END))
        WHERE task = 'run_all' AND details ->> 'failed_stage' IN ('extract_to_raw', 'clean_to_processed',
              'validate_contract_processed', 'load_raw_lake', 'dbt_build', 'ml_models', 'validate_contract_marts');
    END IF;

    IF to_regclass('ops.dq_results') IS NOT NULL THEN
        UPDATE ops.dq_results SET check_name = 'silver_' || check_name WHERE check_name LIKE 'lake\_to\_db\_%';
        UPDATE ops.dq_results SET check_name = 'silver_to_fact_' || substr(check_name, length('staging_to_fact_') + 1)
        WHERE check_name LIKE 'staging\_to\_fact\_%';
        UPDATE ops.dq_results SET check_name = 'gold_' || substr(check_name, length('curated_') + 1)
        WHERE check_name LIKE 'curated\_%';
    END IF;

    IF to_regclass('ops.contract_results') IS NOT NULL THEN
        UPDATE ops.contract_results SET contract = 'silver_sales' WHERE contract = 'processed_sales';
        UPDATE ops.contract_results SET contract = 'gold_' || substr(contract, length('mart_') + 1)
        WHERE contract LIKE 'mart\_%';
    END IF;

END
$$;
