-- Tahun retail 2010 (52 minggu) dari rentang eksplisit: 2010-01-31 s/d 2011-01-29.
-- Panjang tiap periode mengikuti pola persis. Mengembalikan baris bila gagal.
{% set period_weeks = {'4-5-4': [4, 5, 4], '4-4-5': [4, 4, 5], '5-4-4': [5, 4, 4]} %}
{% for pattern, weeks in period_weeks.items() %}
{% if not loop.first %}union all{% endif %}
select '{{ pattern }}' as pattern, failure from (
    with cal as (
        {{ retail_calendar("date '2010-01-31'", "date '2011-01-29'", pattern) }}
    ),
    expected_periods as (
        select p as retail_period, (array{{ weeks * 4 }})[p] as weeks
        from generate_series(1, 12) p
    ),
    checks as (
        select 'hanya retail year 2010, 2010-01-31 s/d 2011-01-29' as failure,
               (select count(distinct retail_year) = 1 and min(retail_year) = 2010
                       and min(date_key) = date '2010-01-31' and max(date_key) = date '2011-01-29'
                from cal) as ok
        union all
        select '364 hari, 52 minggu, bukan tahun 53 minggu',
               (select count(*) = 364 and max(retail_week) = 52
                       and bool_and(weeks_in_year = 52 and not is_53_week_year) from cal)
        union all
        select 'panjang periode sesuai pola',
               (select bool_and(c.n = e.weeks * 7 and c.wip = e.weeks) and count(*) = 12
                from (select retail_period, count(*) as n, max(retail_weeks_in_period) as wip
                      from cal group by 1) c
                join expected_periods e using (retail_period))
        union all
        select 'tiap kuartal 13 minggu',
               (select bool_and(n = 91) and count(*) = 4
                from (select retail_quarter, count(*) as n from cal group by 1) q)
        union all
        select 'cakupan penuh: tidak ada yang parsial',
               (select bool_and(not is_partial and not is_partial_retail_year) from cal)
    )
    select failure from checks where ok is not true
) t{{ loop.index }}
{% endfor %}
