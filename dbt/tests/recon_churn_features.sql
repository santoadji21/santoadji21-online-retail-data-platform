-- Rekonsiliasi customer_churn_features: potret skor memuat tepat semua pelanggan di customer_summary (satu baris tiap pelanggan),
-- dan potret berlabel tidak pernah memuat label null (is_scoring = false => churned not null; true => null).
with scoring as (
    select count(*) as customers from {{ ref('customer_churn_features') }} where is_scoring
),

summary as (
    select count(*) as customers from {{ ref('customer_summary') }}
),

bad_labels as (
    select count(*) as n from {{ ref('customer_churn_features') }} where (is_scoring) is distinct from (churned is null)
)

select s.customers as scoring_customers, m.customers as summary_customers, b.n as bad_labels
from scoring s
cross join summary m
cross join bad_labels b
where s.customers is distinct from m.customers or b.n > 0
