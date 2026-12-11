-- Grain: 1 baris per (tanggal potret, pelanggan teridentifikasi) yang sudah punya order pada tanggal potret.
-- Bahan pelatihan model churn (dilatih di tahap Python `score_customers`). Fitur HANYA dari order <= tanggal potret
-- (tanpa kebocoran masa depan). Label `churned` = tidak ada order dalam 90 hari sesudah potret; hanya potret dengan
-- jendela label penuh di dalam data (potret + 90 hari <= tanggal data terakhir) yang berlabel. Potret terakhir
-- (tanggal data terakhir, is_scoring = true) tidak berlabel dan menjadi potret yang diberi skor.
with ref as (
    select min(date_key) as min_date, max(date_key) as max_date from {{ ref('fact_sales') }}
),

-- Potret akhir bulan (>= 6 bulan sesudah data pertama agar fitur punya riwayat) yang jendela labelnya penuh, ditambah potret skor.
month_ends as (
    select (date_trunc('month', d)::date + interval '1 month' - interval '1 day')::date as snapshot_date
    from ref, generate_series(ref.min_date, ref.max_date, interval '1 month') d
),

snaps as (
    select m.snapshot_date, false as is_scoring
    from month_ends m
    cross join ref
    where m.snapshot_date >= ref.min_date + 180
      and m.snapshot_date + 90 <= ref.max_date
    union all
    select max_date, true from ref
),

daily as (
    select
        c.customer_id,
        f.date_key,
        count(distinct f.invoice) as orders,
        sum(f.revenue) as revenue
    from {{ ref('fact_sales') }} f
    join {{ ref('dim_customer') }} c on c.customer_key = f.customer_key
    group by c.customer_id, f.date_key
),

-- Tanggal order berikutnya per pelanggan (hanya untuk label; tidak pernah dipakai sebagai fitur).
daily_next as (
    select *, lead(date_key) over (partition by customer_id order by date_key) as next_date
    from daily
),

feat as (
    select
        s.snapshot_date,
        s.is_scoring,
        d.customer_id,
        (s.snapshot_date - max(d.date_key))::integer as recency_days,
        (s.snapshot_date - min(d.date_key))::integer as tenure_days,
        sum(d.orders)::integer as orders,
        sum(d.revenue)::numeric(14, 2) as revenue,
        coalesce(sum(d.orders) filter (where d.date_key > s.snapshot_date - 90), 0)::integer as orders_90d,
        coalesce(sum(d.revenue) filter (where d.date_key > s.snapshot_date - 90), 0)::numeric(14, 2) as revenue_90d,
        -- order tepat sesudah order terakhir <= potret; null = tidak ada order lagi
        (array_agg(d.next_date order by d.date_key desc))[1] as next_order_date
    from snaps s
    join daily_next d on d.date_key <= s.snapshot_date
    group by s.snapshot_date, s.is_scoring, d.customer_id
)

select
    f.snapshot_date,
    f.is_scoring,
    f.customer_id,
    f.recency_days,
    f.tenure_days,
    f.orders,
    f.revenue,
    f.orders_90d,
    f.revenue_90d,
    -- Jeda rata-rata antar order (hari); pelanggan dengan satu order memakai masa kenal sebagai jeda.
    (f.tenure_days::numeric / greatest(f.orders - 1, 1))::numeric(10, 2) as avg_gap_days,
    case
        when f.is_scoring then null
        else f.next_order_date is null or f.next_order_date > f.snapshot_date + 90
    end as churned
from feat f
