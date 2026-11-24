-- Rekonsiliasi customer_rfm -> customer_summary. Mengembalikan baris bila gagal.
-- Jumlah baris dan total revenue harus sama (grain sama: 1 baris per pelanggan teridentifikasi).
-- Tabel kosong menghasilkan 0 (coalesce), sehingga tidak lolos diam-diam bila summary berisi.
with rfm as (
    select count(*) as customers, coalesce(sum(revenue), 0) as revenue from {{ ref('customer_rfm') }}
),

summary as (
    select count(*) as customers, coalesce(sum(revenue), 0) as revenue from {{ ref('customer_summary') }}
)

select r.customers, s.customers as summary_customers, r.revenue, s.revenue as summary_revenue
from rfm r
cross join summary s
where r.customers is distinct from s.customers
   or r.revenue is distinct from s.revenue
