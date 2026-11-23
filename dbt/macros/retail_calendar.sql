{#
  Retail calendar NRF (PLAN bagian 11.2). Minggu mulai hari Minggu; tahun retail berakhir pada
  Sabtu terdekat 31 Januari dan diberi nama tahun saat dimulai (retail year 2010 = 2010-01-31
  s/d 2011-01-29). Pola periode per kuartal: 4-5-4 (default), 4-4-5, atau 5-4-4.
  Pada tahun 53 minggu, minggu ke-53 masuk periode terakhir (12).
#}

{# Pesan galat untuk pola, atau string kosong bila valid: 3 periode, masing-masing 4/5 minggu, total 13. #}
{% macro retail_pattern_error(pattern) -%}
    {%- set parts = (pattern ~ '').split('-') -%}
    {%- set ns = namespace(valid=(parts | length == 3), total=0) -%}
    {%- for part in parts -%}
        {%- if part in ['4', '5'] -%}
            {%- set ns.total = ns.total + (part | int) -%}
        {%- else -%}
            {%- set ns.valid = false -%}
        {%- endif -%}
    {%- endfor -%}
    {%- if not ns.valid or ns.total != 13 -%}
        pola retail calendar '{{ pattern }}' tidak valid: harus 3 periode per kuartal (4 atau 5 minggu) berjumlah 13 minggu; pilihan: 4-5-4, 4-4-5, 5-4-4
    {%- endif -%}
{%- endmacro %}

{# Jumlah minggu per periode untuk 12 periode setahun; menghentikan dbt bila pola tidak valid. #}
{% macro retail_period_weeks(pattern) %}
    {%- set error = retail_pattern_error(pattern) | trim -%}
    {%- if error -%}
        {{ exceptions.raise_compiler_error(error) }}
    {%- endif -%}
    {%- set quarter = [] -%}
    {%- for part in pattern.split('-') -%}
        {%- do quarter.append(part | int) -%}
    {%- endfor -%}
    {{ return(quarter * 4) }}
{% endmacro %}

{# Sabtu terdekat dengan tanggal (ekspresi SQL date); dow Postgres: Minggu = 0, Sabtu = 6. #}
{% macro nearest_saturday(date_expr) -%}
    ({{ date_expr }} + ((6 - extract(dow from {{ date_expr }})::int + 3) % 7) - 3)
{%- endmacro %}

{#
  Satu baris per tanggal, mencakup tahun retail utuh dari tahun yang memuat coverage_start s/d
  tahun yang memuat coverage_end. coverage_start/coverage_end adalah ekspresi SQL bertipe date
  (rentang data); periode/tahun yang tidak tercakup penuh ditandai parsial.
#}
{% macro retail_calendar(coverage_start, coverage_end, pattern=none) %}
    {%- set pattern = var('retail_calendar')['pattern'] if pattern is none else pattern -%}
    {%- set weeks = retail_period_weeks(pattern) -%}
    {%- set ns = namespace(end_week=0) -%}
    {%- set periods = [] -%}
    {%- for w in weeks -%}
        {%- do periods.append({'period': loop.index, 'first_week': ns.end_week + 1, 'weeks': w}) -%}
        {%- set ns.end_week = ns.end_week + w -%}
    {%- endfor %}
    with bounds as (
        select ({{ coverage_start }})::date as coverage_start, ({{ coverage_end }})::date as coverage_end
    ),
    years as (
        select
            y as retail_year,
            {{ nearest_saturday('make_date(y, 1, 31)') }} + 1 as retail_year_start,
            {{ nearest_saturday('make_date(y + 1, 1, 31)') }} as retail_year_end,
            b.coverage_start,
            b.coverage_end
        from bounds b
        cross join generate_series(
            extract(year from b.coverage_start)::int - 1, extract(year from b.coverage_end)::int
        ) as y
    ),
    days as (
        select
            y.*,
            day::date as date_key,
            (day::date - y.retail_year_start) / 7 + 1 as retail_week,
            (y.retail_year_end - y.retail_year_start + 1) / 7 as weeks_in_year
        from years y
        cross join lateral generate_series(y.retail_year_start, y.retail_year_end, interval '1 day') as day
        where y.retail_year_end >= y.coverage_start and y.retail_year_start <= y.coverage_end
    ),
    periods as (
        select
            *,
            case
                {%- for p in periods %}
                when retail_week < {{ p.first_week + p.weeks }} then {{ p.period }}
                {%- endfor %}
                else 12
            end as retail_period
        from days
    ),
    positioned as (
        select
            *,
            case retail_period
                {%- for p in periods %}
                when {{ p.period }} then {{ p.first_week }}
                {%- endfor %}
            end as period_first_week,
            case retail_period
                {%- for p in periods %}
                when {{ p.period }} then {{ p.weeks }}
                {%- endfor %}
            end + case when retail_period = 12 and weeks_in_year = 53 then 1 else 0 end as retail_weeks_in_period
        from periods
    )
    select
        date_key,
        retail_year,
        (retail_period - 1) / 3 + 1 as retail_quarter,
        retail_period,
        retail_week,
        retail_week - period_first_week + 1 as retail_week_of_period,
        retail_weeks_in_period,
        weeks_in_year,
        weeks_in_year = 53 as is_53_week_year,
        retail_year_start,
        retail_year_end,
        retail_year_start + (retail_week - 1) * 7 as retail_week_start,
        retail_year_start + (retail_week - 1) * 7 + 6 as retail_week_end,
        date_key - 364 as ly_date,
        (retail_year_start + (period_first_week - 1) * 7 < coverage_start
            or retail_year_start + (period_first_week - 1 + retail_weeks_in_period) * 7 - 1 > coverage_end
        ) as is_partial,
        (retail_year_start < coverage_start or retail_year_end > coverage_end) as is_partial_retail_year
    from positioned
{% endmacro %}
