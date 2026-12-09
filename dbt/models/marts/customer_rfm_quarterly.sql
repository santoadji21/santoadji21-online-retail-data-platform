-- Grain: 1 baris per (potret kuartal retail, pelanggan teridentifikasi) yang sudah punya order pada tanggal potret.
-- Potret = akhir tiap kuartal retail yang berakhir <= tanggal data terakhir, dan untuk kuartal berjalan tanggal data
-- terakhir. Aturan skor/segmen IDENTIK dengan customer_rfm (tanggal acuan = tanggal potret, hanya order <= potret);
-- tes recon_rfm_quarterly menjaga potret terakhir == customer_rfm.
with ref as (
    select min(date_key) as min_date, max(date_key) as max_date from {{ ref('fact_sales') }}
),

quarters as (
    select
        retail_year,
        retail_quarter,
        min(retail_week_start) as q_start,
        max(retail_week_end) as q_end
    from {{ ref('dim_retail_calendar') }}
    group by retail_year, retail_quarter
),

snaps as (
    select
        q.retail_year,
        q.retail_quarter,
        least(q.q_end, ref.max_date) as snapshot_date
    from quarters q
    cross join ref
    where q.q_start <= ref.max_date and q.q_end >= ref.min_date
),

base as (
    select
        s.snapshot_date,
        s.retail_year,
        s.retail_quarter,
        f.customer_key,
        c.customer_id,
        count(distinct f.invoice) as orders,
        sum(f.revenue)::numeric(14, 2) as revenue,
        (s.snapshot_date - max(f.date_key))::integer as recency_days
    from snaps s
    join {{ ref('fact_sales') }} f on f.date_key <= s.snapshot_date
    join {{ ref('dim_customer') }} c on c.customer_key = f.customer_key
    group by s.snapshot_date, s.retail_year, s.retail_quarter, f.customer_key, c.customer_id
),

scored as (
    select
        *,
        ntile(5) over (partition by snapshot_date order by recency_days desc, customer_id) as r_score,
        ntile(5) over (partition by snapshot_date order by orders, customer_id) as f_score,
        ntile(5) over (partition by snapshot_date order by revenue, customer_id) as m_score
    from base
)

select
    snapshot_date,
    retail_year,
    retail_quarter,
    customer_key,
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
