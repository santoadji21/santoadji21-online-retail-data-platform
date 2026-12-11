-- Rekonsiliasi bronze -> silver di dalam database (PLAN bagian 12): baris bronze.sales_raw untuk ingest_date
-- terbaru = baris silver.sales + baris silver.quarantine. Mengembalikan baris bila gagal.
-- Satu baris sumber berakhir tepat di salah satu tabel silver (satu reject_reason per baris ditolak).
with bronze as (
    select count(*) as bronze_rows
    from {{ source('bronze', 'sales_raw') }}
    where ingest_date = (select max(ingest_date) from {{ source('bronze', 'sales_raw') }})
),
silver as (
    select
        (select count(*) from {{ source('silver', 'sales') }}) as silver_rows,
        (select count(*) from {{ source('silver', 'quarantine') }}) as quarantine_rows
)
select b.bronze_rows, s.silver_rows, s.quarantine_rows
from bronze b
cross join silver s
where b.bronze_rows <> s.silver_rows + s.quarantine_rows
