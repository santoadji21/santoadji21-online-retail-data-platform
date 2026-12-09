select distinct
    {{ dbt_utils.generate_surrogate_key(['customer_id']) }} as customer_key,
    customer_id
from {{ ref('stg_sales') }}
where customer_id is not null
