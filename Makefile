SHELL := /bin/bash
include .env
export

.PHONY: up down db-init test test-integration dbt-build run

up:
	docker compose up -d --wait postgres
	docker compose up -d minio
	docker compose run --rm minio-init
	$(MAKE) db-init

down:
	docker compose down

# Idempotent: terapkan semua sql/*.sql ke Postgres yang sudah berjalan.
db-init:
	@for f in sql/*.sql; do \
		echo "apply $$f"; \
		docker compose exec -T -e PGOPTIONS="-c client_min_messages=warning" postgres psql -v ON_ERROR_STOP=1 -q -U $(POSTGRES_USER) -d $(POSTGRES_DB) < $$f || exit 1; \
	done

test:
	cd pipeline && uv run pytest -m "not integration"; test $$? -eq 0 -o $$? -eq 5

test-integration:
	cd pipeline && uv run pytest -m integration -v

# dbt build (run + test). Tambahkan ARGS=--full-refresh bila perlu.
dbt-build:
	uv run --project pipeline dbt deps --project-dir dbt --profiles-dir dbt
	uv run --project pipeline dbt build --project-dir dbt --profiles-dir dbt $(ARGS)

# Pipeline end-to-end: extract -> clean -> kontrak -> load -> dbt -> kontrak marts -> rekonsiliasi.
# INGEST_DATE opsional (default 2011-12-09).
run:
	uv run --project pipeline python -m retail_pipeline.run $(INGEST_DATE)
