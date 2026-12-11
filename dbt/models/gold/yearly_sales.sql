-- Grain: 1 baris per (year_type, year). customers = COUNT(DISTINCT customer_key) langsung dari fact_sales per tahun,
-- tidak dijumlahkan dari bulan. Kolom fiscal_* dan retail_* tidak dicampur; year_type memilih sumbernya.
-- is_partial: calendar dihitung dari min/max data; fiscal dan retail dari flag dimensinya.
with coverage as (
    select min(date_key) as data_start, max(date_key) as data_end from {{ ref('fact_sales') }}
),

calendar_year as (
    select
        'calendar'::text as year_type,
        extract(year from f.date_key)::int as year,
        make_date(extract(year from f.date_key)::int, 1, 1) as period_start,
        make_date(extract(year from f.date_key)::int, 12, 31) as period_end,
        count(distinct f.invoice) as orders,
        sum(f.quantity)::bigint as units,
        sum(f.revenue)::numeric(14, 2) as revenue,
        count(distinct f.customer_key) as customers
    from {{ ref('fact_sales') }} f
    group by 1, 2, 3, 4
),

fiscal_year as (
    select
        'fiscal'::text as year_type,
        d.fiscal_year as year,
        d.fiscal_year_start as period_start,
        d.fiscal_year_end as period_end,
        count(distinct f.invoice) as orders,
        sum(f.quantity)::bigint as units,
        sum(f.revenue)::numeric(14, 2) as revenue,
        count(distinct f.customer_key) as customers,
        bool_or(d.is_partial_fiscal_year) as is_partial
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_date') }} d on d.date_key = f.date_key
    group by 1, 2, 3, 4
),

retail_year as (
    select
        'retail'::text as year_type,
        r.retail_year as year,
        r.retail_year_start as period_start,
        r.retail_year_end as period_end,
        count(distinct f.invoice) as orders,
        sum(f.quantity)::bigint as units,
        sum(f.revenue)::numeric(14, 2) as revenue,
        count(distinct f.customer_key) as customers,
        bool_or(r.is_partial_retail_year) as is_partial
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_retail_calendar') }} r on r.date_key = f.date_key
    group by 1, 2, 3, 4
)

select
    y.year_type, y.year, y.period_start, y.period_end, y.orders, y.units, y.revenue, y.customers,
    (y.period_start < c.data_start or y.period_end > c.data_end) as is_partial
from calendar_year y
cross join coverage c
union all
select year_type, year, period_start, period_end, orders, units, revenue, customers, is_partial from fiscal_year
union all
select year_type, year, period_start, period_end, orders, units, revenue, customers, is_partial from retail_year
