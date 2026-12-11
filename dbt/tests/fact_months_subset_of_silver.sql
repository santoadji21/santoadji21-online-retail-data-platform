-- fact_sales harus mencerminkan lake: bulan yang hilang dari stg_sales tidak boleh tersisa di fact.
select f.invoice_month
from (select distinct invoice_month from {{ ref('fact_sales') }}) f
where not exists (
    select 1 from (select distinct invoice_month from {{ ref('stg_sales') }}) s
    where s.invoice_month = f.invoice_month
)
