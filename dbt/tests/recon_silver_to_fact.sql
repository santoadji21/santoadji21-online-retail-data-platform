-- Rekonsiliasi silver (stg_sales) -> fact (PLAN bagian 12). Mengembalikan baris bila gagal.
select s.stg_revenue, f.fact_revenue, s.stg_rows, f.fact_rows
from (select sum(line_revenue) as stg_revenue, count(*) as stg_rows from {{ ref('stg_sales') }}) s
cross join (select sum(revenue) as fact_revenue, count(*) as fact_rows from {{ ref('fact_sales') }}) f
where s.stg_revenue is distinct from f.fact_revenue
   or s.stg_rows is distinct from f.fact_rows
