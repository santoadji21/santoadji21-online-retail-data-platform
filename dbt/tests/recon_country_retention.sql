-- Rekonsiliasi country_retention -> customer_summary. Mengembalikan baris bila gagal.
-- SUM(customers) = jumlah pelanggan; SUM(repeat_customers) = pelanggan dengan orders >= 2. Tabel kosong -> 0 != n.
with r as (
    select coalesce(sum(customers), 0) as customers, coalesce(sum(repeat_customers), 0) as repeat_customers
    from {{ ref('country_retention') }}
),

s as (
    select count(*) as customers, count(*) filter (where orders >= 2) as repeat_customers
    from {{ ref('customer_summary') }}
)

select r.customers, s.customers as summary_customers, r.repeat_customers, s.repeat_customers as summary_repeat
from r
cross join s
where r.customers <> s.customers or r.repeat_customers <> s.repeat_customers
