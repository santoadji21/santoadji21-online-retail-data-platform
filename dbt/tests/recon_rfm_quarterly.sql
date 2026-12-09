-- Potret terakhir customer_rfm_quarterly harus sama persis dengan customer_rfm (jumlah pelanggan per segmen).
-- Baris yang dikembalikan = selisih (tes gagal bila ada).
with last_snap as (
    select segment, count(*) as n
    from {{ ref('customer_rfm_quarterly') }}
    where snapshot_date = (select max(snapshot_date) from {{ ref('customer_rfm_quarterly') }})
    group by segment
),

cur as (
    select segment, count(*) as n from {{ ref('customer_rfm') }} group by segment
)

select coalesce(l.segment, c.segment) as segment, l.n as snapshot_n, c.n as rfm_n
from last_snap l
full join cur c on c.segment = l.segment
where l.n is distinct from c.n
