{{
    config(
        materialized='incremental',
        incremental_strategy='delete+insert',
        unique_key='invoice_month',
        on_schema_change='fail',
        post_hook="delete from {{ this }} f where not exists (select 1 from {{ ref('stg_sales') }} s where s.invoice_month = f.invoice_month)"
    )
}}

-- Grain: 1 baris per invoice line. Tiap run membangun ulang semua bulan dari staging;
-- delete+insert pada invoice_month mengganti bulan tersebut dalam satu transaksi.
with src as (
    select
        *,
        row_number() over (
            partition by invoice, stock_code, description, quantity, invoice_ts, price, customer_id, country
            order by invoice
        ) as dup_seq
    from {{ ref('stg_sales') }}
)

select
    md5(concat_ws('|', invoice, stock_code, coalesce(description, ''), quantity::text,
        invoice_ts::text, price::text, coalesce(customer_id::text, ''), coalesce(country, ''),
        dup_seq::text)) as sales_key,
    invoice_ts::date as date_key,
    {{ dbt_utils.generate_surrogate_key(['stock_code']) }} as product_key,
    {{ dbt_utils.generate_surrogate_key(['customer_id']) }} as customer_key,
    {{ dbt_utils.generate_surrogate_key(['country']) }} as country_key,
    quantity,
    line_revenue::numeric(14, 2) as revenue,
    invoice,
    invoice_ts,
    invoice_month
from src
