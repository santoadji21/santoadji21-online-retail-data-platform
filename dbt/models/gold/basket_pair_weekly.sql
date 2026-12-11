-- Grain: 1 baris per (tahun retail, minggu retail, product_a, product_b) dengan product_a < product_b (urutan
-- leksikografis product_key; tiap pasangan tepat satu arah). pair_orders = invoice distinct yang memuat KEDUANYA.
-- Hanya N produk teratas (lihat basket_product_weekly). Aditif terhadap minggu: support/confidence/lift dihitung
-- saat dibaca dari jumlah rentang, tidak disimpan.
with lines as (
    select distinct f.invoice, f.date_key, f.product_key
    from {{ ref('fact_sales') }} f
    where f.product_key in (select distinct product_key from {{ ref('basket_product_weekly') }})
)

select
    c.retail_year,
    c.retail_week,
    a.product_key as product_a,
    b.product_key as product_b,
    count(*)::bigint as pair_orders
from lines a
join lines b on b.invoice = a.invoice and b.product_key > a.product_key
join {{ ref('dim_retail_calendar') }} c on c.date_key = a.date_key
group by c.retail_year, c.retail_week, a.product_key, b.product_key
