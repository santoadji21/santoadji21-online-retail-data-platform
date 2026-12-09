-- Total revenue weekly_sales harus sama dengan fact_sales. Baris dikembalikan = selisih.
select w.total, f.total
from (select sum(revenue) as total from {{ ref('weekly_sales') }}) w
cross join (select sum(revenue) as total from {{ ref('fact_sales') }}) f
where w.total is distinct from f.total
