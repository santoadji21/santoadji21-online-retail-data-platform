-- Role read-only untuk API BI. Dijalankan lewat `make db-bi-role` (butuh variabel psql :bi_password),
-- bukan lewat `make db-init`. Idempotent.
SELECT 'CREATE ROLE bi_readonly LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bi_readonly') \gexec

SELECT format('ALTER ROLE bi_readonly WITH LOGIN PASSWORD %L', :'bi_password') \gexec

ALTER ROLE bi_readonly SET default_transaction_read_only = on;

-- Hanya gold (model analitik) dan ops (log pipeline); silver (data baris bersih) tidak terbaca oleh API BI.
GRANT USAGE ON SCHEMA gold, ops TO bi_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA gold, ops TO bi_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA gold, ops GRANT SELECT ON TABLES TO bi_readonly;
