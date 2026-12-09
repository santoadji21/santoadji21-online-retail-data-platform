-- Rekonsiliasi tahunan (PLAN bagian 12, baris "Tahunan"). Mengembalikan baris bila gagal.
-- Untuk tiap year_type: SUM(yearly_sales) = SUM(monthly_sales) = fact_sales untuk revenue, orders, units.
-- customers non-aditif dan tidak dijumlahkan. year_type yang hilang atau kosong ikut gagal
-- karena dibandingkan terhadap daftar year_type yang diharapkan.
with fact as (
    select sum(revenue) as revenue, count(distinct invoice) as orders, sum(quantity) as units
    from {{ ref('fact_sales') }}
),

monthly as (
    select sum(revenue) as revenue, sum(orders) as orders, sum(units) as units
    from {{ ref('monthly_sales') }}
),

expected as (
    select unnest(array['calendar', 'fiscal', 'retail']) as year_type
),

yearly as (
    select e.year_type, coalesce(sum(y.revenue), 0) as revenue,
        coalesce(sum(y.orders), 0) as orders, coalesce(sum(y.units), 0) as units
    from expected e
    left join {{ ref('yearly_sales') }} y on y.year_type = e.year_type
    group by e.year_type
)

select y.year_type, y.revenue, m.revenue as monthly_revenue, f.revenue as fact_revenue,
    y.orders, m.orders as monthly_orders, f.orders as fact_orders,
    y.units, m.units as monthly_units, f.units as fact_units
from yearly y
cross join monthly m
cross join fact f
where y.revenue is distinct from m.revenue or y.revenue is distinct from f.revenue
   or y.orders is distinct from m.orders or y.orders is distinct from f.orders
   or y.units is distinct from m.units or y.units is distinct from f.units
