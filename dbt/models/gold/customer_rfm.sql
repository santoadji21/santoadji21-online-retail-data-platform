-- Grain: 1 baris per pelanggan teridentifikasi. Segmentasi RFM (spec BI Overview v4, keputusan 2).
-- Tanggal acuan = hari terakhir di fact_sales (bukan hari ini). Skor ntile(5): 5 = terbaik.
-- Tie dipecah deterministik oleh customer_id. Satu CASE berurutan: aturan pertama yang cocok menang.
with ref as (
    select max(date_key) as ref_date from {{ ref('fact_sales') }}
),

base as (
    select
        s.customer_key,
        s.customer_id,
        s.last_order,
        s.orders,
        s.revenue,
        (ref.ref_date - s.last_order)::integer as recency_days
    from {{ ref('customer_summary') }} s
    cross join ref
),

scored as (
    select
        *,
        ntile(5) over (order by recency_days desc, customer_id) as r_score,
        ntile(5) over (order by orders, customer_id) as f_score,
        ntile(5) over (order by revenue, customer_id) as m_score
    from base
)

select
    customer_key,
    customer_id,
    last_order,
    orders,
    revenue,
    recency_days,
    r_score,
    f_score,
    m_score,
    case
        when r_score >= 4 and f_score >= 4 then 'Champions'
        when r_score >= 4 and orders = 1 then 'New Customers'
        when f_score >= 4 then 'Loyal Customers'
        when r_score <= 2 and f_score >= 3 then 'At Risk'
        when r_score <= 2 and f_score <= 2 then 'Lost'
        else 'Needs Attention'
    end as segment
from scored
