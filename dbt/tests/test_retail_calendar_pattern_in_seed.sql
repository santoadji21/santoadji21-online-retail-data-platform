-- Pola aktif (var retail_calendar.pattern) harus terdaftar di seed calendar_config.
select '{{ var("retail_calendar")["pattern"] }}' as pattern
where not exists (
    select 1 from {{ ref('calendar_config') }} where pattern = '{{ var("retail_calendar")["pattern"] }}'
)
