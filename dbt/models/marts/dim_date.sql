-- Dimensi tanggal kalender + fiscal year (fiscal_settings di dbt_project.yml).
-- Mencakup FY utuh yang memuat rentang data; FY di luar cakupan penuh ditandai is_partial_fiscal_year.
-- fiscal_calendar memanggil validate_fiscal_settings(): konfigurasi tidak valid menghentikan dbt.
{{ fiscal_calendar(
    "select min(invoice_ts)::date from " ~ ref('stg_sales'),
    "select max(invoice_ts)::date from " ~ ref('stg_sales')
) }}
