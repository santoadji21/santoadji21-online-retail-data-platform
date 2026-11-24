-- Konsistensi keranjang. Baris dikembalikan = pelanggaran:
-- (1) pair_orders tidak boleh melebihi orders salah satu produk pada minggu yang sama;
-- (2) orders produk tidak boleh melebihi jumlah invoice minggu itu (weekly_sales).
select 'pair_gt_product' as problem, p.retail_year, p.retail_week
from {{ ref('basket_pair_weekly') }} p
join {{ ref('basket_product_weekly') }} a on a.retail_year = p.retail_year and a.retail_week = p.retail_week and a.product_key = p.product_a
join {{ ref('basket_product_weekly') }} b on b.retail_year = p.retail_year and b.retail_week = p.retail_week and b.product_key = p.product_b
where p.pair_orders > least(a.orders, b.orders)
union all
select 'product_gt_weekly_orders', a.retail_year, a.retail_week
from {{ ref('basket_product_weekly') }} a
join {{ ref('weekly_sales') }} w on w.retail_year = a.retail_year and w.retail_week = a.retail_week
where a.orders > w.orders
