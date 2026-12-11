-- Rekonsiliasi tabel analitik gold -> fact (PLAN bagian 12, baris "Gold"). Mengembalikan baris bila gagal.
-- revenue, orders, dan units yang bersifat aditif harus sama dengan fact_sales.
-- customers non-aditif (COUNT DISTINCT per grain) sengaja tidak dijumlahkan.
-- Tabel kosong menghasilkan total 0 (coalesce), sehingga tidak lolos diam-diam.
with fact as (
    select
        sum(revenue) as revenue,
        count(distinct invoice) as orders,
        sum(quantity) as units
    from {{ ref('fact_sales') }}
),

gold_tables as (
    select 'daily_sales' as model, coalesce(sum(revenue), 0) as revenue,
        coalesce(sum(orders), 0) as orders, coalesce(sum(units), 0) as units
    from {{ ref('daily_sales') }}
    union all
    select 'monthly_sales', coalesce(sum(revenue), 0), coalesce(sum(orders), 0), coalesce(sum(units), 0)
    from {{ ref('monthly_sales') }}
    union all
    -- country_summary dan customer_summary tidak punya kolom units
    select 'country_summary', coalesce(sum(revenue), 0), coalesce(sum(orders), 0), (select units from fact)
    from {{ ref('country_summary') }}
    union all
    select 'customer_summary', coalesce(sum(revenue), 0), coalesce(sum(orders), 0), (select units from fact)
    from {{ ref('customer_summary') }}
)

select c.model, c.revenue, f.revenue as fact_revenue, c.orders, f.orders as fact_orders, c.units, f.units as fact_units
from gold_tables c
cross join fact f
where c.revenue is distinct from f.revenue
   or c.orders is distinct from f.orders
   or c.units is distinct from f.units
