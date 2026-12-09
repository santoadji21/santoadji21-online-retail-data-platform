-- Grain: 1 baris per negara pelanggan (first_country). Repeat = orders >= 2 (customer_summary).
select
    fc.first_country as country,
    count(*)::integer as customers,
    (count(*) filter (where s.orders >= 2))::integer as repeat_customers,
    (100.0 * count(*) filter (where s.orders >= 2) / count(*))::numeric(6, 2) as repeat_rate_pct,
    (sum(s.orders)::numeric / count(*))::numeric(8, 2) as orders_per_customer
from {{ ref('customer_summary') }} s
join {{ ref('customer_first_country') }} fc on fc.customer_key = s.customer_key
group by fc.first_country
