-- Grain: 1 baris per negara. customers = COUNT(DISTINCT customer_key) per negara (non-aditif).
select
    c.country_key,
    c.country,
    count(distinct f.invoice) as orders,
    count(distinct f.customer_key) as customers,
    sum(f.revenue)::numeric(14, 2) as revenue,
    max(f.date_key) as last_order,
    (sum(f.revenue) / count(distinct f.invoice))::numeric(14, 2) as avg_order_value
from {{ ref('fact_sales') }} f
join {{ ref('dim_country') }} c on c.country_key = f.country_key
group by c.country_key, c.country
