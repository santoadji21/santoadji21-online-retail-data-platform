-- Rekonsiliasi customer_acquisition_monthly -> customer_summary. Mengembalikan baris bila gagal.
-- Untuk tiap grain (month, quarter): SUM(new_customers) = jumlah pelanggan di customer_summary.
-- Grain yang hilang menghasilkan 0 (left join + coalesce), jadi tidak lolos diam-diam.
-- Returning kuartal harus COUNT DISTINCT, bukan jumlah bulan: dihitung ulang mandiri dari fact_sales.
with total as (
    select count(*) as customers from {{ ref('customer_summary') }}
),

grains as (
    select 'month' as grain union all select 'quarter'
),

new_by_grain as (
    select g.grain, coalesce(sum(a.new_customers), 0) as new_customers
    from grains g
    left join {{ ref('customer_acquisition_monthly') }} a on a.grain = g.grain
    group by g.grain
),

grain_problems as (
    select n.grain as problem, n.new_customers::text || ' <> ' || t.customers::text as detail
    from new_by_grain n
    cross join total t
    where n.new_customers <> t.customers
),

expected_returning as (
    select
        'quarter' as grain,
        date_trunc('quarter', f.date_key)::date as period_start,
        fc.first_country as country,
        count(distinct fc.customer_key) as returning_customers
    from {{ ref('fact_sales') }} f
    join {{ ref('customer_first_country') }} fc on fc.customer_key = f.customer_key
    where fc.first_order < date_trunc('quarter', f.date_key)::date
    group by 1, 2, 3
),

returning_problems as (
    select 'returning_quarter' as problem, e.period_start::text || '/' || e.country as detail
    from expected_returning e
    full join {{ ref('customer_acquisition_monthly') }} a
        on a.grain = e.grain and a.period_start = e.period_start and a.country = e.country
    where (a.grain = 'quarter' or a.grain is null)
      and coalesce(a.returning_customers, 0) <> coalesce(e.returning_customers, 0)
)

select * from grain_problems
union all
select * from returning_problems
