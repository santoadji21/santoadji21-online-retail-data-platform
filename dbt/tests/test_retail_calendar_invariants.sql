-- Invarian kalender retail pada rentang panjang (2005-2035) untuk semua pola, tanpa data gudang.
-- Tahun 53 minggu NRF di rentang ini: 2006, 2012, 2017, 2023, 2028, 2034.
{% for pattern in ['4-5-4', '4-4-5', '5-4-4'] %}
{% if not loop.first %}union all{% endif %}
select '{{ pattern }}' as pattern, failure from (
    with cal as (
        {{ retail_calendar("date '2005-06-01'", "date '2035-06-01'", pattern) }}
    ),
    checks as (
        select 'satu baris per tanggal, tanpa celah' as failure,
               (select count(*) = count(distinct date_key) and count(*) = max(date_key) - min(date_key) + 1
                from cal) as ok
        union all
        select 'ly_date = date_key - 364, hari sama dalam minggu',
               (select bool_and(ly_date = date_key - 364
                                and extract(dow from ly_date) = extract(dow from date_key)) from cal)
        union all
        select 'minggu mulai Minggu, 7 hari',
               (select bool_and(extract(dow from retail_week_start) = 0
                                and retail_week_end = retail_week_start + 6
                                and date_key between retail_week_start and retail_week_end) from cal)
        union all
        select 'tiap minggu tepat 7 tanggal',
               (select bool_and(n = 7) from (select retail_year, retail_week, count(*) as n from cal group by 1, 2) w)
        union all
        select 'akhir tahun = Sabtu terdekat 31 Januari',
               (select bool_and(extract(dow from retail_year_end) = 6
                                and abs(retail_year_end - make_date(retail_year + 1, 1, 31)) <= 3) from cal)
        union all
        select 'kuartal 13 minggu, kuartal 4 tahun 53 minggu 14 minggu',
               (select bool_and(n = case when retail_quarter = 4 and is_53 then 98 else 91 end)
                from (select retail_year, retail_quarter, bool_and(is_53_week_year) as is_53, count(*) as n
                      from cal group by 1, 2) q)
        union all
        select 'tahun 53 minggu = 2006, 2012, 2017, 2023, 2028, 2034',
               (select array_agg(distinct retail_year order by retail_year) filter (where is_53_week_year)
                       = array[2006, 2012, 2017, 2023, 2028, 2034] from cal)
    )
    select failure from checks where ok is not true
) t{{ loop.index }}
{% endfor %}
