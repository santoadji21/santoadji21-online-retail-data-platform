-- fiscal_settings valid: start_month bilangan bulat 1-12, start_day bilangan bulat 1-28.
-- Mengembalikan baris bila hasil validasi salah.
{% set cases = [
    ({'start_month': 4, 'start_day': 1}, true),
    ({'start_month': 1, 'start_day': 1}, true),
    ({'start_month': 12, 'start_day': 28}, true),
    ({'start_month': 4, 'start_day': 6}, true),
    ({'start_month': 13, 'start_day': 1}, false),
    ({'start_month': 0, 'start_day': 1}, false),
    ({'start_month': 4, 'start_day': 29}, false),
    ({'start_month': 4, 'start_day': 31}, false),
    ({'start_month': 4, 'start_day': 0}, false),
    ({'start_month': '4', 'start_day': 1}, false),
    ({'start_month': 4}, false),
] %}
select settings, should_pass, error
from (values
    {% for settings, should_pass in cases %}
    ('{{ settings | tojson }}', {{ should_pass }}, '{{ fiscal_settings_error(settings) | replace("'", "''") }}'){{ "," if not loop.last }}
    {% endfor %}
) v (settings, should_pass, error)
where (should_pass and error <> '') or (not should_pass and error = '')
