-- Grain: 1 baris per tanggal transaksi. customers = COUNT(DISTINCT customer_key) langsung dari fact_sales
-- (non-aditif, tidak pernah dijumlahkan antar hari). Kolom fiscal_* dari dim_date, retail_* dari dim_retail_calendar.
select
    f.date_key as sales_date,
    d.fiscal_year,
    d.fiscal_quarter,
    r.retail_year,
    r.retail_period,
    r.retail_week,
    count(distinct f.invoice) as orders,
    sum(f.quantity)::bigint as units,
    sum(f.revenue)::numeric(14, 2) as revenue,
    count(distinct f.customer_key) as customers
from {{ ref('fact_sales') }} f
join {{ ref('dim_date') }} d on d.date_key = f.date_key
join {{ ref('dim_retail_calendar') }} r on r.date_key = f.date_key
group by f.date_key, d.fiscal_year, d.fiscal_quarter, r.retail_year, r.retail_period, r.retail_week
