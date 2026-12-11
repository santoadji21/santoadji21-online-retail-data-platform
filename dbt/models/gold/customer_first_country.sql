-- Grain: 1 baris per pelanggan teridentifikasi. Negara pelanggan = negara transaksi pertama:
-- tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z (deterministik). Pelanggan lintas negara
-- tetap tepat satu negara, jadi agregat per negara tidak menghitung ganda.
select distinct on (c.customer_key)
    c.customer_key,
    c.customer_id,
    f.date_key as first_order,
    d.country as first_country
from {{ ref('fact_sales') }} f
join {{ ref('dim_customer') }} c on c.customer_key = f.customer_key
join {{ ref('dim_country') }} d on d.country_key = f.country_key
order by c.customer_key, f.date_key, f.invoice, d.country
