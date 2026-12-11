#!/usr/bin/env bash
# RUNTIME=local: siapkan role dan database proyek di PostgreSQL lokal (mis. Postgres.app), tanpa Docker.
# Idempotent. Koneksi admin memakai PG_SUPERUSER (bawaan: user OS, cara Postgres.app) ke database `postgres`.
# Role proyek (POSTGRES_USER) dibuat LOGIN CREATEROLE (perlu untuk membuat role bi_readonly lewat make db-bi-role),
# bukan superuser; database POSTGRES_DB dimiliki role itu. Password tidak pernah dicetak.
set -euo pipefail

: "${POSTGRES_USER:?isi POSTGRES_USER di .env}" "${POSTGRES_PASSWORD:?isi POSTGRES_PASSWORD di .env}" "${POSTGRES_DB:?isi POSTGRES_DB di .env}"
HOST="${POSTGRES_HOST:-127.0.0.1}"
PORT="${POSTGRES_PORT:-5432}"
SUPER="${PG_SUPERUSER:-$USER}"
PSQL="${PG_BIN:+$PG_BIN/}psql"

command -v "$PSQL" >/dev/null || { echo "psql tidak ditemukan; isi PG_BIN (mis. /Applications/Postgres.app/Contents/Versions/latest/bin)" >&2; exit 1; }
"$PSQL" -h "$HOST" -p "$PORT" -U "$SUPER" -d postgres -Atqc "select 1" >/dev/null \
  || { echo "PostgreSQL lokal tidak terjangkau di $HOST:$PORT sebagai $SUPER (Postgres.app sudah jalan?)" >&2; exit 1; }

"$PSQL" -h "$HOST" -p "$PORT" -U "$SUPER" -d postgres -v ON_ERROR_STOP=1 -q \
  -v role="$POSTGRES_USER" -v pw="$POSTGRES_PASSWORD" -v db="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN CREATEROLE', :'role')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'role') \gexec
SELECT format('ALTER ROLE %I WITH LOGIN CREATEROLE PASSWORD %L', :'role', :'pw') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'role')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec
SQL
echo "postgres lokal siap: database $POSTGRES_DB milik $POSTGRES_USER di $HOST:$PORT ($("$PSQL" -h "$HOST" -p "$PORT" -U "$SUPER" -d postgres -Atqc 'show server_version'))"
