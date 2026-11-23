select
    invoice,
    upper(trim(stock_code)) as stock_code,
    description,
    quantity,
    invoice_ts,
    price,
    customer_id,
    country,
    invoice_month::text as invoice_month,
    (quantity * price)::numeric(14, 2) as line_revenue
from {{ source('raw_lake', 'sales') }}
