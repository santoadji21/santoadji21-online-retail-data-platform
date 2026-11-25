-- Rekonsiliasi customer_first_country -> fact_sales/customer_summary. Mengembalikan baris bila gagal.
-- (1) Satu baris per pelanggan: jumlah baris = jumlah pelanggan di customer_summary dan customer_key unik.
-- (2) Negara = negara transaksi pertama (tanggal, lalu invoice, lalu nama negara A-Z), dihitung ulang mandiri;
--     pelanggan lintas negara tetap tepat satu negara.
with fc as (
    select * from {{ ref('customer_first_country') }}
),

expected as (
    select distinct on (c.customer_key)
        c.customer_key,
        f.date_key as first_order,
        d.country as first_country
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_customer') }} c on c.customer_key = f.customer_key
    join {{ ref('dim_country') }} d on d.country_key = f.country_key
    order by c.customer_key, f.date_key, f.invoice, d.country
),

counts as (
    select
        (select count(*) from fc) as fc_rows,
        (select count(distinct customer_key) from fc) as fc_customers,
        (select count(*) from {{ ref('customer_summary') }}) as summary_customers
),

row_problems as (
    select 'count_mismatch' as problem, fc_rows::text as detail
    from counts
    where fc_rows <> summary_customers or fc_customers <> fc_rows
),

country_problems as (
    select 'country_mismatch' as problem, e.customer_key as detail
    from expected e
    left join fc on fc.customer_key = e.customer_key
    where fc.customer_key is null
       or fc.first_country is distinct from e.first_country
       or fc.first_order is distinct from e.first_order
)

select * from row_problems
union all
select * from country_problems
