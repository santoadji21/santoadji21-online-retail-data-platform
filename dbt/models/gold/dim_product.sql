-- Deskripsi terbaru per stock_code; seri dipecah deterministik lewat description.
select
    {{ dbt_utils.generate_surrogate_key(['stock_code']) }} as product_key,
    stock_code,
    description
from (
    select
        stock_code,
        description,
        row_number() over (
            partition by stock_code
            order by invoice_ts desc, description
        ) as rn
    from {{ ref('stg_sales') }}
) ranked
where rn = 1
