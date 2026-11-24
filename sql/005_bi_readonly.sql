-- Role read-only untuk API BI. Dijalankan lewat `make db-bi-role` (butuh variabel psql :bi_password),
-- bukan lewat `make db-init`. Idempotent.
SELECT 'CREATE ROLE bi_readonly LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bi_readonly') \gexec

SELECT format('ALTER ROLE bi_readonly WITH LOGIN PASSWORD %L', :'bi_password') \gexec

ALTER ROLE bi_readonly SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA marts, ops TO bi_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA marts, ops TO bi_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA marts, ops GRANT SELECT ON TABLES TO bi_readonly;
