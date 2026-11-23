-- Setiap tanggal transaksi di fact_sales harus ada di dim_date dan dim_retail_calendar.
select f.date_key,
       d.date_key is null as missing_in_dim_date,
       r.date_key is null as missing_in_dim_retail_calendar
from (select distinct date_key from {{ ref('fact_sales') }}) f
left join {{ ref('dim_date') }} d on d.date_key = f.date_key
left join {{ ref('dim_retail_calendar') }} r on r.date_key = f.date_key
where d.date_key is null or r.date_key is null
