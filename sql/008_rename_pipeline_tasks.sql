-- Penamaan ulang task pipeline (extract_to_raw -> ingest_bronze, dst.). Idempotent: setelah dijalankan sekali,
-- tidak ada baris bernama lama yang tersisa, jadi menjalankannya lagi tidak mengubah apa pun.
UPDATE ops.pipeline_run_log
SET task = CASE task
    WHEN 'extract_to_raw'              THEN 'ingest_bronze'
    WHEN 'clean_to_processed'          THEN 'build_silver'
    WHEN 'validate_contract_processed' THEN 'validate_silver'
    WHEN 'load_raw_lake'               THEN 'load_silver_to_pg'
    WHEN 'dbt_build'                   THEN 'build_gold'
    WHEN 'ml_models'                   THEN 'score_customers'
    WHEN 'validate_contract_marts'     THEN 'validate_gold'
    WHEN 'notify'                      THEN 'notify_run'
END
WHERE task IN ('extract_to_raw', 'clean_to_processed', 'validate_contract_processed', 'load_raw_lake',
               'dbt_build', 'ml_models', 'validate_contract_marts', 'notify');

UPDATE ops.alert_log
SET kind = CASE kind
    WHEN 'extract_to_raw'              THEN 'ingest_bronze'
    WHEN 'clean_to_processed'          THEN 'build_silver'
    WHEN 'validate_contract_processed' THEN 'validate_silver'
    WHEN 'load_raw_lake'               THEN 'load_silver_to_pg'
    WHEN 'dbt_build'                   THEN 'build_gold'
    WHEN 'ml_models'                   THEN 'score_customers'
    WHEN 'validate_contract_marts'     THEN 'validate_gold'
    WHEN 'notify'                      THEN 'notify_run'
END
WHERE kind IN ('extract_to_raw', 'clean_to_processed', 'validate_contract_processed', 'load_raw_lake',
               'dbt_build', 'ml_models', 'validate_contract_marts', 'notify');
