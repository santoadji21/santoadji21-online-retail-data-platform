-- Grain: 1 baris per bulan kalender. customers = COUNT(DISTINCT customer_key) langsung dari fact_sales per bulan.
-- is_partial_month: bulan tidak tercakup penuh oleh rentang data (min/max tanggal fact_sales, tidak di-hardcode).
with coverage as (
    select min(date_key) as data_start, max(date_key) as data_end from {{ ref('fact_sales') }}
),

monthly as (
    select
        date_trunc('month', date_key)::date as month_start,
        count(distinct invoice) as orders,
        sum(quantity)::bigint as units,
        sum(revenue)::numeric(14, 2) as revenue,
        count(distinct customer_key) as customers
    from {{ ref('fact_sales') }}
    group by 1
)

select
    extract(year from m.month_start)::int as year,
    extract(month from m.month_start)::int as month,
    m.month_start,
    d.fiscal_year,
    d.fiscal_month,
    m.orders,
    m.units,
    m.revenue,
    m.customers,
    (m.month_start < c.data_start
        or (m.month_start + interval '1 month - 1 day')::date > c.data_end) as is_partial_month
from monthly m
cross join coverage c
join {{ ref('dim_date') }} d on d.date_key = m.month_start
