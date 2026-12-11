-- Grain: 1 baris per pelanggan (basis RFM).
select
    c.customer_key,
    c.customer_id,
    min(f.date_key) as first_order,
    max(f.date_key) as last_order,
    count(distinct f.invoice) as orders,
    sum(f.revenue)::numeric(14, 2) as revenue,
    (sum(f.revenue) / count(distinct f.invoice))::numeric(14, 2) as avg_order_value
from {{ ref('fact_sales') }} f
join {{ ref('dim_customer') }} c on c.customer_key = f.customer_key
group by c.customer_key, c.customer_id
