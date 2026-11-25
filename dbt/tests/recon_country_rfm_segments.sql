-- Rekonsiliasi country_rfm_segments -> customer_rfm. Mengembalikan baris bila gagal.
-- SUM(customers) = jumlah baris customer_rfm dan SUM(revenue) = total revenue customer_rfm. Tabel kosong -> 0 != n.
with r as (
    select coalesce(sum(customers), 0) as customers, coalesce(sum(revenue), 0) as revenue
    from {{ ref('country_rfm_segments') }}
),

s as (
    select count(*) as customers, coalesce(sum(revenue), 0) as revenue from {{ ref('customer_rfm') }}
)

select r.customers, s.customers as summary_customers, r.revenue, s.revenue as summary_revenue
from r
cross join s
where r.customers <> s.customers or r.revenue <> s.revenue
