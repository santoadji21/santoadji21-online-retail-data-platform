-- Grain: (grain, period_start, country). Periode kalender (bulan, kuartal); negara = first_country.
-- new = first_order jatuh di periode. returning = COUNT DISTINCT pelanggan yang punya pesanan di periode
-- dan first_order < period_start (kuartal dihitung ulang dari pesanan, bukan jumlah bulan).
with grains as (
    select 'month' as grain, 'month' as unit
    union all
    select 'quarter', 'quarter'
),

activity as (
    select distinct
        g.grain,
        date_trunc(g.unit, f.date_key)::date as period_start,
        fc.customer_key,
        fc.first_country as country,
        fc.first_order
    from {{ ref('fact_sales') }} f
    join {{ ref('customer_first_country') }} fc on fc.customer_key = f.customer_key
    cross join grains g
),

new_c as (
    select
        g.grain,
        date_trunc(g.unit, fc.first_order)::date as period_start,
        fc.first_country as country,
        count(*) as new_customers
    from {{ ref('customer_first_country') }} fc
    cross join grains g
    group by 1, 2, 3
),

ret_c as (
    select grain, period_start, country, count(distinct customer_key) as returning_customers
    from activity
    where first_order < period_start
    group by 1, 2, 3
)

select
    coalesce(n.grain, r.grain) as grain,
    coalesce(n.period_start, r.period_start) as period_start,
    coalesce(n.country, r.country) as country,
    coalesce(n.new_customers, 0)::integer as new_customers,
    coalesce(r.returning_customers, 0)::integer as returning_customers
from new_c n
full join ret_c r
    on r.grain = n.grain and r.period_start = n.period_start and r.country = n.country
