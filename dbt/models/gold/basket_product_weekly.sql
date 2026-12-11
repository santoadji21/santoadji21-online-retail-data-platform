-- Grain: 1 baris per (tahun retail, minggu retail, produk) untuk N produk teratas (var basket_top_products,
-- default 300, peringkat = jumlah invoice distinct seluruh data; tie dipecah stock_code). orders = invoice distinct
-- yang memuat produk itu. Bersifat ADITIF terhadap minggu: rentang tanggal apa pun dihitung dengan menjumlahkan.
-- Basis analisis keranjang (BI irisan 3); pasangannya ada di basket_pair_weekly.
with lines as (
    select distinct f.invoice, f.date_key, f.product_key
    from {{ ref('fact_sales') }} f
),

ranked as (
    select
        l.product_key,
        row_number() over (order by count(*) desc, p.stock_code) as rnk
    from lines l
    join {{ ref('dim_product') }} p on p.product_key = l.product_key
    group by l.product_key, p.stock_code
)

select
    c.retail_year,
    c.retail_week,
    l.product_key,
    count(*)::bigint as orders
from lines l
join ranked r on r.product_key = l.product_key and r.rnk <= {{ var('basket_top_products', 300) }}
join {{ ref('dim_retail_calendar') }} c on c.date_key = l.date_key
group by c.retail_year, c.retail_week, l.product_key
