-- Retail calendar NRF (pola dari var retail_calendar.pattern, default 4-5-4).
-- Mencakup tahun retail utuh yang memuat rentang data; periode/tahun parsial ditandai.
{{ retail_calendar(
    "select min(invoice_ts)::date from " ~ ref('stg_sales'),
    "select max(invoice_ts)::date from " ~ ref('stg_sales')
) }}
