-- Fiscal year dari rentang eksplisit (cakupan 2009-12-01 s/d 2011-12-09), berbagai fiscal_settings.
-- Nama FY = tahun saat berakhir. Mengembalikan baris bila ada pemeriksaan yang gagal.
with default_fy as (
    {{ fiscal_calendar("date '2009-12-01'", "date '2011-12-09'", {'start_month': 4, 'start_day': 1}) }}
),
calendar_fy as (
    {{ fiscal_calendar("date '2009-12-01'", "date '2011-12-09'", {'start_month': 1, 'start_day': 1}) }}
),
uk_tax_fy as (
    {{ fiscal_calendar("date '2009-12-01'", "date '2011-12-09'", {'start_month': 4, 'start_day': 6}) }}
),
july_fy as (
    {{ fiscal_calendar("date '2009-12-01'", "date '2011-12-09'", {'start_month': 7, 'start_day': 1}) }}
),
checks as (
    select '{4,1}: FY2011 = 2010-04-01 s/d 2011-03-31' as failure,
           (select min(date_key) = date '2010-04-01' and max(date_key) = date '2011-03-31' and count(*) = 365
                   and bool_and(fiscal_year_start = date '2010-04-01' and fiscal_year_end = date '2011-03-31')
            from default_fy where fiscal_year = 2011) as ok
    union all
    select '{4,1}: rentang FY2010 s/d FY2012 utuh',
           (select min(date_key) = date '2009-04-01' and max(date_key) = date '2012-03-31'
                   and array_agg(distinct fiscal_year order by fiscal_year) = array[2010, 2011, 2012]
            from default_fy)
    union all
    select '{4,1}: FY2010 dan FY2012 parsial, FY2011 penuh',
           (select bool_and(is_partial_fiscal_year = (fiscal_year <> 2011)) from default_fy)
    union all
    select '{4,1}: kuartal dan bulan fiskal dari 1 April',
           (select bool_and(case date_key
                    when date '2010-04-01' then fiscal_month = 1 and fiscal_quarter = 1
                    when date '2010-06-30' then fiscal_month = 3 and fiscal_quarter = 1
                    when date '2010-07-01' then fiscal_month = 4 and fiscal_quarter = 2
                    when date '2011-01-15' then fiscal_month = 10 and fiscal_quarter = 4
                    when date '2011-03-31' then fiscal_month = 12 and fiscal_quarter = 4 end)
            from default_fy where date_key in ('2010-04-01', '2010-06-30', '2010-07-01', '2011-01-15', '2011-03-31'))
    union all
    select '{4,1}: satu baris per tanggal, tanpa celah, batas FY kontinu',
           (select count(*) = count(distinct date_key) and count(*) = max(date_key) - min(date_key) + 1
            from default_fy)
    union all
    select '{4,1}: FY berikutnya mulai sehari setelah FY sebelumnya berakhir',
           (select bool_and(next_start = fiscal_year_end + 1)
            from (select fiscal_year_end,
                         lead(fiscal_year_start) over (order by fiscal_year) as next_start
                  from (select distinct fiscal_year, fiscal_year_start, fiscal_year_end from default_fy) y) b
            where next_start is not null)
    union all
    select '{1,1}: FY = tahun kalender',
           (select bool_and(fiscal_year = extract(year from date_key) and fiscal_month = extract(month from date_key))
                   and min(date_key) = date '2009-01-01' and max(date_key) = date '2011-12-31'
            from calendar_fy)
    union all
    select '{4,6}: batas bergeser ke 6 April',
           (select bool_and(case date_key
                    when date '2010-04-05' then fiscal_year = 2010 and fiscal_month = 12
                    when date '2010-04-06' then fiscal_year = 2011 and fiscal_month = 1
                    when date '2010-05-05' then fiscal_month = 1
                    when date '2010-05-06' then fiscal_month = 2 end)
            from uk_tax_fy where date_key in ('2010-04-05', '2010-04-06', '2010-05-05', '2010-05-06'))
    union all
    select '{7,1}: FY berubah mengikuti start_month 7',
           (select bool_and(case date_key
                    when date '2010-06-30' then fiscal_year = 2010 and fiscal_month = 12 and fiscal_quarter = 4
                    when date '2010-07-01' then fiscal_year = 2011 and fiscal_month = 1 and fiscal_quarter = 1
                        and fiscal_year_start = date '2010-07-01' and fiscal_year_end = date '2011-06-30' end)
            from july_fy where date_key in ('2010-06-30', '2010-07-01'))
    union all
    select '{7,1}: FY2010 dan FY2012 parsial, FY2011 penuh',
           (select bool_and(is_partial_fiscal_year = (fiscal_year <> 2011))
                   and array_agg(distinct fiscal_year order by fiscal_year) = array[2010, 2011, 2012]
            from july_fy)
)
select failure from checks where ok is not true
