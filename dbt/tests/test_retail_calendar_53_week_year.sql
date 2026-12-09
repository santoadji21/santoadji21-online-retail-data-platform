-- Tahun retail 2012 (53 minggu) dari rentang eksplisit, tidak bergantung data di gudang.
-- Minggu ke-53 masuk periode terakhir (12), panjangnya bertambah satu minggu sesuai pola.
-- Mengembalikan baris bila ada pemeriksaan yang gagal.
{% set last_period_weeks = {'4-5-4': 5, '4-4-5': 6, '5-4-4': 5} %}
{% for pattern, last_weeks in last_period_weeks.items() %}
{% if not loop.first %}union all{% endif %}
select '{{ pattern }}' as pattern, failure from (
    with cal as (
        {{ retail_calendar("date '2012-06-01'", "date '2012-06-01'", pattern) }}
    ),
    checks as (
        select 'hanya retail year 2012' as failure,
               (select count(distinct retail_year) = 1 and min(retail_year) = 2012 from cal) as ok
        union all
        select 'mulai 2012-01-29, berakhir 2013-02-02',
               (select min(date_key) = date '2012-01-29' and max(date_key) = date '2013-02-02'
                       and bool_and(retail_year_start = date '2012-01-29' and retail_year_end = date '2013-02-02')
                from cal)
        union all
        select '371 hari, 53 minggu',
               (select count(*) = 371 and max(retail_week) = 53
                       and bool_and(weeks_in_year = 53 and is_53_week_year) from cal)
        union all
        select 'minggu 53 = 7 hari di periode 12 kuartal 4',
               (select count(*) = 7 and bool_and(retail_period = 12 and retail_quarter = 4)
                       and min(date_key) = date '2013-01-27' from cal where retail_week = 53)
        union all
        select 'periode 12 = {{ last_weeks }} minggu',
               (select count(*) = {{ last_weeks }} * 7 and max(retail_week_of_period) = {{ last_weeks }}
                       and bool_and(retail_weeks_in_period = {{ last_weeks }}) from cal where retail_period = 12)
        union all
        select 'kuartal 4 = 14 minggu, kuartal 1-3 = 13 minggu',
               (select bool_and(n = case when retail_quarter = 4 then 98 else 91 end) and count(*) = 4
                from (select retail_quarter, count(*) as n from cal group by 1) q)
    )
    select failure from checks where ok is not true
) t{{ loop.index }}
{% endfor %}
