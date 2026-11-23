select distinct
    {{ dbt_utils.generate_surrogate_key(['country']) }} as country_key,
    country
from {{ ref('stg_sales') }}
where country is not null
