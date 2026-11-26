SHELL := /bin/bash
include .env
export

.PHONY: data up down db-init db-bi-role test test-integration dbt-build run airflow-build airflow-up airflow-test airflow-dag-test api-test api-gen web-test bi-up bi-down web-dev mcp-run docs-gen catalog-gen

# Siapkan data/online_retail_II.csv dari nol (idempotent: langkah yang keluarannya sudah ada dilewati).
data:
	@mkdir -p data/xlsx
	@test -f data/online-retail-ii.zip || curl -fL -o data/online-retail-ii.zip "https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip"
	@test -f data/xlsx/online_retail_II.xlsx || unzip -o -j data/online-retail-ii.zip online_retail_II.xlsx -d data/xlsx
	@test -f data/online_retail_II.csv || uv run --project pipeline python scripts/convert_xlsx.py

up:
	docker compose up -d --wait postgres
	docker compose up -d minio
	docker compose run --rm minio-init
	$(MAKE) db-init
	@# Role BI hanya bila BI_DB_PASSWORD terisi: anggota yang hanya menjalankan pipeline data
	@# dengan .env lama tetap bisa `make up`. db-bi-role sendiri tetap gagal keras bila kosong.
	@if [ -n "$(BI_DB_PASSWORD)" ]; then $(MAKE) db-bi-role; \
	else echo "PERINGATAN: BI_DB_PASSWORD kosong: role bi_readonly dilewati; jalankan make db-bi-role setelah mengisinya"; fi

down:
	docker compose down

# Idempotent: terapkan semua sql/*.sql ke Postgres yang sudah berjalan.
db-init:
	@for f in $$(ls sql/*.sql | grep -v 005_bi_readonly.sql); do \
		echo "apply $$f"; \
		docker compose exec -T -e PGOPTIONS="-c client_min_messages=warning" postgres psql -v ON_ERROR_STOP=1 -q -U $(POSTGRES_USER) -d $(POSTGRES_DB) < $$f || exit 1; \
	done

# Role read-only untuk API BI (butuh BI_DB_PASSWORD di .env). Idempotent.
db-bi-role:
	@test -n "$(BI_DB_PASSWORD)" || { echo "BI_DB_PASSWORD kosong: isi di .env"; exit 1; }
	@docker compose exec -T -e PGOPTIONS="-c client_min_messages=warning" postgres psql -v ON_ERROR_STOP=1 -q -v bi_password="$(BI_DB_PASSWORD)" -U $(POSTGRES_USER) -d $(POSTGRES_DB) < sql/005_bi_readonly.sql

test:
	cd pipeline && uv run pytest -m "not integration"; test $$? -eq 0 -o $$? -eq 5

# Tes integrasi memuat bulan fiktif 2098/2099 ke raw_lake hidup dan memanjangkan marts.dim_retail_calendar: marts selalu dibangun ulang sesudahnya, exit code pytest dipertahankan, dan build ulang yang gagal juga menggagalkan target.
test-integration:
	cd pipeline && uv run pytest -m integration -v; rc=$$?; cd .. && $(MAKE) dbt-build || { [ $$rc -ne 0 ] || rc=1; }; exit $$rc

# dbt build (run + test). Tambahkan ARGS=--full-refresh bila perlu.
dbt-build:
	uv run --project pipeline dbt deps --project-dir dbt --profiles-dir dbt
	uv run --project pipeline dbt build --project-dir dbt --profiles-dir dbt $(ARGS)

# Pipeline end-to-end: extract -> clean -> kontrak -> load -> dbt -> kontrak marts -> rekonsiliasi.
# INGEST_DATE opsional (default 2011-12-09).
run:
	uv run --project pipeline python -m retail_pipeline.run $(INGEST_DATE)

# --- Airflow lokal (fase 9). Service memakai profile "airflow" agar `make up` tetap ringan. ---
AIRFLOW := docker compose --profile airflow

airflow-build:
	$(AIRFLOW) build airflow

# UI di http://localhost:$${AIRFLOW_PORT:-28088}; password admin ada di airflow/standalone_admin_password.txt di container.
airflow-up: up
	$(AIRFLOW) up -d airflow

airflow-test:
	$(AIRFLOW) run --rm --no-deps --entrypoint bash airflow -c "airflow db migrate >/dev/null && pytest -q -p no:cacheprovider /opt/airflow/tests"

# Satu DAG run penuh di dalam container (tanpa scheduler). Contoh tanpa alert: make airflow-dag-test ALERT_CHANNEL=none
airflow-dag-test:
	$(AIRFLOW) run --rm --no-deps -e ALERT_CHANNEL=$(ALERT_CHANNEL) --entrypoint bash airflow -c "airflow db migrate >/dev/null && airflow dags test online_retail $(or $(INGEST_DATE),2011-12-09)"

# Tes API Go (fase 10). Memakai Postgres proyek lewat role bi_readonly; variabel dari .env diekspor oleh make.
api-test:
	cd api && go test -count=1 -p 1 $(GOFLAGS) ./...

# Regenerasi kode GraphQL dari api/graph/schema.graphqls (struct Resolver di deps.go tidak ditimpa).
api-gen:
	cd api && go tool gqlgen generate

web-test:
	cd web && npm test

# API BI di container (profile "bi"). Web dev server jalan di host: make web-dev (http://localhost:$(BI_WEB_PORT)).
bi-up: up
	docker compose --profile bi up -d --build --wait bi-api

bi-down:
	docker compose --profile bi stop bi-api
	docker compose --profile bi rm -f bi-api

web-dev:
	cd web && npm run dev

# Konektor MCP (HTTP, butuh MCP_TOKEN di .env).
mcp-run:
	cd api && go run ./cmd/mcp --transport http

# Bangkitkan katalog tool halaman /docs dari server MCP sungguhan (tools/list lewat stdio).
docs-gen:
	node web/scripts/gen-mcp-catalog.mjs

# Bangkitkan katalog data halaman /catalog dari kontrak ODCS dan schema.yml dbt.
catalog-gen:
	node web/scripts/gen-catalog.mjs
