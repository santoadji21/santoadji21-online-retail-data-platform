{#
  Fiscal year berbasis bulan kalender (PLAN bagian 11.1).
  fiscal_settings: {start_month: 1-12, start_day: 1-28}. FY diberi nama tahun saat berakhir:
  dengan {4, 1}, FY2011 = 2010-04-01 s/d 2011-03-31.
#}

{# Pesan galat untuk fiscal_settings, atau string kosong bila valid. #}
{% macro fiscal_settings_error(settings) -%}
    {%- if settings is not mapping -%}
        fiscal_settings harus berupa objek {start_month, start_day}, diterima: {{ settings }}
    {%- elif settings.get('start_month') is not integer or not (1 <= settings['start_month'] <= 12) -%}
        fiscal_settings.start_month harus bilangan bulat 1-12, diterima: {{ settings.get('start_month') }}
    {%- elif settings.get('start_day') is not integer or not (1 <= settings['start_day'] <= 28) -%}
        fiscal_settings.start_day harus bilangan bulat 1-28 (29-31 ditolak agar awal FY selalu valid), diterima: {{ settings.get('start_day') }}
    {%- endif -%}
{%- endmacro %}

{# Hentikan dbt dengan pesan jelas bila fiscal_settings tidak valid. #}
{% macro validate_fiscal_settings(settings=none) %}
    {%- set settings = var('fiscal_settings') if settings is none else settings -%}
    {%- set error = fiscal_settings_error(settings) | trim -%}
    {%- if error -%}
        {{ exceptions.raise_compiler_error(error) }}
    {%- endif -%}
{% endmacro %}

{#
  Satu baris per tanggal, mencakup FY utuh dari FY yang memuat coverage_start s/d FY yang
  memuat coverage_end. coverage_start/coverage_end adalah ekspresi SQL bertipe date (rentang data);
  FY yang tidak tercakup penuh oleh rentang itu ditandai is_partial_fiscal_year.
#}
{% macro fiscal_calendar(coverage_start, coverage_end, settings=none) %}
    {%- set settings = var('fiscal_settings') if settings is none else settings -%}
    {{- validate_fiscal_settings(settings) -}}
    {%- set m = settings['start_month'] -%}
    {%- set d = settings['start_day'] -%}
    {%- set fy_start -%}
        make_date(extract(year from {date})::int
            - case when (extract(month from {date}), extract(day from {date})) < ({{ m }}, {{ d }}) then 1 else 0 end,
            {{ m }}, {{ d }})
    {%- endset %}
    with bounds as (
        select ({{ coverage_start }})::date as coverage_start, ({{ coverage_end }})::date as coverage_end
    ),
    days as (
        select
            day::date as date_key,
            {{ fy_start | replace('{date}', 'day') }} as fiscal_year_start,
            b.coverage_start,
            b.coverage_end
        from bounds b
        cross join lateral generate_series(
            {{ fy_start | replace('{date}', 'b.coverage_start') }},
            ({{ fy_start | replace('{date}', 'b.coverage_end') }} + interval '1 year')::date - 1,
            interval '1 day'
        ) as day
    ),
    fiscal as (
        select
            *,
            (fiscal_year_start + interval '1 year')::date - 1 as fiscal_year_end,
            (extract(year from age(date_key, fiscal_year_start)) * 12
                + extract(month from age(date_key, fiscal_year_start)))::int + 1 as fiscal_month
        from days
    )
    select
        date_key,
        extract(year from date_key)::int as calendar_year,
        extract(quarter from date_key)::int as calendar_quarter,
        extract(month from date_key)::int as calendar_month,
        trim(to_char(date_key, 'Month')) as calendar_month_name,
        extract(day from date_key)::int as day_of_month,
        extract(isodow from date_key)::int as day_of_week,
        trim(to_char(date_key, 'Day')) as day_name,
        extract(isodow from date_key) in (6, 7) as is_weekend,
        extract(year from fiscal_year_end)::int as fiscal_year,
        (fiscal_month - 1) / 3 + 1 as fiscal_quarter,
        fiscal_month,
        fiscal_year_start,
        fiscal_year_end,
        (fiscal_year_start < coverage_start or fiscal_year_end > coverage_end) as is_partial_fiscal_year
    from fiscal
{% endmacro %}
