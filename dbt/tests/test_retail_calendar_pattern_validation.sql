-- Pola valid: 3 periode per kuartal, masing-masing 4 atau 5 minggu, total 13.
-- 4-5-5 dan 5-5-4 (14 minggu) ditolak. Mengembalikan baris bila hasil validasi salah.
{% set cases = [
    ('4-5-4', true), ('4-4-5', true), ('5-4-4', true),
    ('4-5-5', false), ('5-5-4', false), ('4-4-4', false), ('3-5-5', false),
    ('4-5', false), ('4-5-4-0', false), ('a-b-c', false), ('', false)
] %}
select pattern, should_pass, error
from (values
    {% for pattern, should_pass in cases %}
    ('{{ pattern }}', {{ should_pass }}, '{{ retail_pattern_error(pattern) | replace("'", "''") }}'){{ "," if not loop.last }}
    {% endfor %}
) v (pattern, should_pass, error)
where (should_pass and error <> '') or (not should_pass and error = '')
