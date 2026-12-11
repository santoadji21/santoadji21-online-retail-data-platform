-- Grain: 1 baris per negara. continent dari seed country_continent; negara tanpa pemetaan = 'Unspecified'.
select distinct
    {{ dbt_utils.generate_surrogate_key(['s.country']) }} as country_key,
    s.country,
    coalesce(cc.continent, 'Unspecified') as continent
from {{ ref('stg_sales') }} s
left join {{ ref('country_continent') }} cc on cc.country = s.country
where s.country is not null
