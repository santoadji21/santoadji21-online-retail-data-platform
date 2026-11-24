-- Penjaga aturan segmen dan arah skor customer_rfm (spec BI Overview v4, keputusan 2).
-- Mengembalikan baris hanya bila ada pelanggaran. accepted_values dan recon_rfm tetap lolos bila urutan
-- CASE atau arah ntile terbalik, jadi aturan ditulis ulang di sini secara independen (predikat saling
-- lepas, bukan CASE berurutan):
--   Champions: R>=4 dan F>=4 | New Customers: R>=4, orders=1, F<=3 | Loyal Customers: F>=4 dan R<=3
--   At Risk: R<=2 dan F=3 | Lost: R<=2 dan F<=2 | Needs Attention: sisanya (R=3 dan F<=3, bukan new)
with rfm as (
    select * from {{ ref('customer_rfm') }}
),

expected as (
    select
        *,
        case
            when r_score >= 4 and f_score >= 4 then 'Champions'
            when r_score >= 4 and f_score <= 3 and orders = 1 then 'New Customers'
            when r_score <= 3 and f_score >= 4 then 'Loyal Customers'
            when r_score <= 2 and f_score = 3 then 'At Risk'
            when r_score <= 2 and f_score <= 2 then 'Lost'
            else 'Needs Attention'
        end as expected_segment
    from rfm
),

segment_mismatch as (
    select
        'segment_mismatch' as violation,
        customer_id::text as detail,
        segment || ' <> ' || expected_segment as info
    from expected
    where segment is distinct from expected_segment
),

-- Arah skor: recency skor 5 = terbaru (recency_days kecil); frequency dan monetary skor 5 = terbesar.
direction as (
    select
        (select max(recency_days) from rfm where r_score = 5) as r5_max_days,
        (select min(recency_days) from rfm where r_score = 1) as r1_min_days,
        (select max(orders) from rfm where f_score = 1) as f1_max,
        (select min(orders) from rfm where f_score = 5) as f5_min,
        (select max(revenue) from rfm where m_score = 1) as m1_max,
        (select min(revenue) from rfm where m_score = 5) as m5_min
),

direction_violation as (
    select 'recency_direction' as violation, null::text as detail,
        r5_max_days::text || ' vs ' || r1_min_days::text as info
    from direction
    where not coalesce(r5_max_days < r1_min_days, false)
    union all
    select 'frequency_direction', null, f1_max::text || ' vs ' || f5_min::text
    from direction
    where not coalesce(f1_max <= f5_min, false)
    union all
    select 'monetary_direction', null, m1_max::text || ' vs ' || m5_min::text
    from direction
    where not coalesce(m1_max <= m5_min, false)
)

select * from segment_mismatch
union all
select * from direction_violation
