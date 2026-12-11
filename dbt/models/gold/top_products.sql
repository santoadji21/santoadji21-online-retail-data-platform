-- Grain: produk x periode retail. rank 1 = revenue tertinggi dalam (retail_year, retail_period);
-- seri dipecah deterministik oleh stock_code. Semua produk yang terjual disimpan; BI memfilter rank <= N.
with period_bounds as (
    select retail_year, retail_period, max(retail_week_end) as period_end
    from {{ ref('dim_retail_calendar') }}
    group by 1, 2
),

sold as (
    select
        r.retail_year,
        r.retail_period,
        f.product_key,
        sum(f.quantity)::bigint as units_sold,
        sum(f.revenue)::numeric(14, 2) as revenue
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_retail_calendar') }} r on r.date_key = f.date_key
    group by 1, 2, 3
)

select
    s.retail_year,
    s.retail_period,
    b.period_end,
    p.stock_code,
    p.description,
    s.units_sold,
    s.revenue,
    row_number() over (
        partition by s.retail_year, s.retail_period
        order by s.revenue desc, p.stock_code
    ) as "rank"
from sold s
join {{ ref('dim_product') }} p on p.product_key = s.product_key
join period_bounds b on b.retail_year = s.retail_year and b.retail_period = s.retail_period
