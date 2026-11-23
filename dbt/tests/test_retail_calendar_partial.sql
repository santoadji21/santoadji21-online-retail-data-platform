-- Penanda parsial untuk cakupan data 2009-12-01 s/d 2011-12-09 (diberikan eksplisit).
-- Hanya retail year 2010 yang penuh; data berakhir di periode 11 tahun 2011.
with cal as (
    {{ retail_calendar("date '2009-12-01'", "date '2011-12-09'", '4-5-4') }}
),
checks as (
    select 'rentang = retail year 2009 s/d 2011 utuh' as failure,
           (select min(date_key) = date '2009-02-01' and max(date_key) = date '2012-01-28'
                   and count(*) = 1092 from cal) as ok
    union all
    select 'hanya retail year 2010 penuh',
           (select array_agg(distinct retail_year order by retail_year) filter (where not is_partial_retail_year)
                   = array[2010] from cal)
    union all
    select '2011-12-09 ada di periode 11 retail year 2011',
           (select retail_year = 2011 and retail_period = 11 from cal where date_key = date '2011-12-09')
    union all
    select 'periode parsial: 2009 p11, 2011 p11; penuh: 2009 p12, 2011 p10',
           (select bool_and(is_partial = (retail_period = 11))
            from cal where (retail_year = 2009 and retail_period in (11, 12))
                        or (retail_year = 2011 and retail_period in (10, 11)))
    union all
    select 'periode tanpa data juga parsial (2009 p1, 2011 p12)',
           (select bool_and(is_partial) from cal
            where (retail_year = 2009 and retail_period = 1) or (retail_year = 2011 and retail_period = 12))
)
select failure from checks where ok is not true
