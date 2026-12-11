-- Grain: 1 baris per (tahun retail, minggu retail) yang beririsan dengan rentang data.
-- Minggu tanpa penjualan tetap muncul dengan revenue 0 (jeda libur nyata); minggu yang melewati batas
-- data (awal atau akhir) ditandai is_partial_week. Basis insight Prakiraan (BI irisan 3).
with ref as (
    select min(date_key) as min_date, max(date_key) as max_date from {{ ref('fact_sales') }}
),

weeks as (
    select
        retail_year,
        retail_week,
        min(retail_week_start) as week_start,
        max(retail_week_end) as week_end
    from {{ ref('dim_retail_calendar') }}
    group by retail_year, retail_week
),

sales as (
    select
        c.retail_year,
        c.retail_week,
        sum(f.revenue) as revenue,
        count(distinct f.invoice) as orders
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_retail_calendar') }} c on c.date_key = f.date_key
    group by c.retail_year, c.retail_week
)

select
    w.retail_year,
    w.retail_week,
    w.week_start,
    w.week_end,
    coalesce(s.revenue, 0)::numeric(14, 2) as revenue,
    coalesce(s.orders, 0)::bigint as orders,
    (w.week_start < ref.min_date or w.week_end > ref.max_date) as is_partial_week
from weeks w
cross join ref
left join sales s on s.retail_year = w.retail_year and s.retail_week = w.retail_week
where w.week_end >= ref.min_date and w.week_start <= ref.max_date
