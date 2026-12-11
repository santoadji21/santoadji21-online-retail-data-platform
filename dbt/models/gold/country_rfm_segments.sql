-- Grain: (country, segment). Segmen RFM global (customer_rfm) dikelompokkan menurut negara pelanggan.
select
    fc.first_country as country,
    r.segment,
    count(*)::integer as customers,
    sum(r.revenue)::numeric(14, 2) as revenue
from {{ ref('customer_rfm') }} r
join {{ ref('customer_first_country') }} fc on fc.customer_key = r.customer_key
group by fc.first_country, r.segment
