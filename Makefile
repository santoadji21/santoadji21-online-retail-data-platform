SHELL := /bin/bash
include .env
export

# RUNTIME=docker (bawaan): Postgres, MinIO, Airflow, dan API BI di Docker Compose.
# RUNTIME=local: semuanya di host: Postgres lokal (mis. Postgres.app), MinIO lokal yang sudah jalan, API BI lewat
# `go run`, Airflow di venv airflow/.venv. Isi RUNTIME di .env (lihat .env.example) atau per perintah.
RUNTIME ?= docker
# psql lokal; bawaan Postgres.app bila terpasang, selain itu psql di PATH.
# (PG_BIN kosong di .env juga dianggap belum diisi.)
ifeq ($(strip $(PG_BIN)),)
PG_BIN := $(shell test -d /Applications/Postgres.app/Contents/Versions/latest/bin && echo /Applications/Postgres.app/Contents/Versions/latest/bin)
endif
export PG_BIN
ifeq ($(RUNTIME),local)
PSQL = PGPASSWORD="$(POSTGRES_PASSWORD)" PGOPTIONS="-c client_min_messages=warning" $(if $(PG_BIN),$(PG_BIN)/)psql -h $(POSTGRES_HOST) -p $(POSTGRES_PORT) -U $(POSTGRES_USER) -d $(POSTGRES_DB)
else ifeq ($(RUNTIME),docker)
PSQL = docker compose exec -T -e PGOPTIONS="-c client_min_messages=warning" postgres psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)
else
$(error RUNTIME harus docker atau local, bukan "$(RUNTIME)")
endif

.PHONY: data up down reset db-init db-bi-role migrate-medallion test test-integration test-discord simulate sim-up dbt-build run airflow-build airflow-up airflow-test airflow-dag-test api-test api-gen web-test bi-up bi-down web-dev mcp-run mcp-tunnel mcp-tunnel-setup web-tunnel web-tunnel-setup airflow-tunnel airflow-tunnel-setup minio-tunnel minio-tunnel-setup docs-gen catalog-gen local-api local-airflow-setup local-airflow local-airflow-test local-airflow-dag-test

# Siapkan data/online_retail_II.csv dari nol (idempotent: langkah yang keluarannya sudah ada dilewati).
data:
	@mkdir -p data/xlsx
	@test -f data/online-retail-ii.zip || curl -fL -o data/online-retail-ii.zip "https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip"
	@test -f data/xlsx/online_retail_II.xlsx || unzip -o -j data/online-retail-ii.zip online_retail_II.xlsx -d data/xlsx
	@test -f data/online_retail_II.csv || uv run --project pipeline python scripts/convert_xlsx.py

up:
ifeq ($(RUNTIME),local)
	./scripts/local_postgres_setup.sh
	./scripts/local_minio_setup.sh
else
	docker compose up -d --wait postgres
	docker compose up -d minio
	docker compose run --rm minio-init
endif
	$(MAKE) db-init
	@# Role BI hanya bila BI_DB_PASSWORD terisi: anggota yang hanya menjalankan pipeline data
	@# dengan .env lama tetap bisa `make up`. db-bi-role sendiri tetap gagal keras bila kosong.
	@if [ -n "$(BI_DB_PASSWORD)" ]; then $(MAKE) db-bi-role; \
	else echo "PERINGATAN: BI_DB_PASSWORD kosong: role bi_readonly dilewati; jalankan make db-bi-role setelah mengisinya"; fi

down:
ifeq ($(RUNTIME),local)
	@echo "RUNTIME=local: Postgres dan MinIO lokal dikelola di luar proyek ini (Postgres.app, LaunchAgent); tidak dihentikan."
else
	docker compose down
endif

# Mulai dari nol: hapus container DAN volume (data Postgres dan MinIO hilang). Berkas di data/ dan .env tidak disentuh.
# Sesudahnya: make up, lalu make run. Lewati pertanyaan dengan make reset YES=1.
reset:
ifeq ($(RUNTIME),local)
	@echo "RUNTIME=local: Postgres dan MinIO dikelola di luar proyek ini; tidak ada yang direset. Hapus isinya sendiri bila perlu."
else
	@if [ "$(YES)" != "1" ]; then \
		printf "Ini MENGHAPUS semua volume Docker proyek (database dan lake). Lanjut? [y/N] "; read a; \
		case "$$a" in y|Y|yes) ;; *) echo "Dibatalkan."; exit 1;; esac; \
	fi
	docker compose --profile bi --profile airflow down -v --remove-orphans
	@echo "Selesai. Jalankan: make up && make run"
endif

# Idempotent: terapkan semua sql/*.sql ke Postgres yang sudah berjalan.
db-init:
	@for f in $$(ls sql/*.sql | grep -v 005_bi_readonly.sql); do \
		echo "apply $$f"; \
		$(PSQL) -v ON_ERROR_STOP=1 -q < $$f || exit 1; \
	done

# Role read-only untuk API BI (butuh BI_DB_PASSWORD di .env). Idempotent.
db-bi-role:
	@test -n "$(BI_DB_PASSWORD)" || { echo "BI_DB_PASSWORD kosong: isi di .env"; exit 1; }
	@$(PSQL) -v ON_ERROR_STOP=1 -q -v bi_password="$(BI_DB_PASSWORD)" < sql/005_bi_readonly.sql

# Migrasi sekali dari tata letak lama (raw/processed/rejected, schema raw_lake/staging/marts) ke medallion.
# Idempotent. Postgres: sql/000_medallion_migration.sql (ikut di db-init). MinIO: salin + verifikasi SHA-256.
# Jalankan SEBELUM `make run` pada data lama. Objek lama baru dihapus bila DELETE_OLD=1.
migrate-medallion:
	$(MAKE) db-init
	uv run --project pipeline python scripts/migrate_medallion.py $(if $(filter 1,$(DELETE_OLD)),--delete-old)

# Unit + white-box (HTTP Discord dimock). Tidak pernah mengirim pesan sungguhan.
test:
	cd pipeline && uv run pytest -m "not integration and not discord"; test $$? -eq 0 -o $$? -eq 5

# Black-box Discord: mengirim pesan SUNGGUHAN (sukses, gagal, peringatan) ke DISCORD_WEBHOOK_URL dari .env.
test-discord:
	@test -n "$$DISCORD_WEBHOOK_URL" || { echo "DISCORD_WEBHOOK_URL kosong: isi di .env"; exit 1; }
	cd pipeline && ALERT_CHANNEL=discord uv run pytest -m discord -v

# Simulasi kegagalan (PLAN 14.4): lima skenario di SANDBOX (database $(SIM_DB), bucket $(SIM_BUCKET)) dengan alert Discord
# SUNGGUHAN berawalan [SIM]. Data hidup, CSV asli, dan bronze asli tidak disentuh; sandbox direset tiap kali.
SIM_DB ?= retail_sim
SIM_BUCKET ?= retail-lake-sim
SIM_DSN = $(patsubst %/$(POSTGRES_DB),%/$(SIM_DB),$(POSTGRES_DSN))
SIM_ENV = POSTGRES_DB=$(SIM_DB) POSTGRES_DSN=$(SIM_DSN) MINIO_BUCKET=$(SIM_BUCKET)

simulate: sim-up
	@test -n "$$DISCORD_WEBHOOK_URL" || { echo "DISCORD_WEBHOOK_URL kosong: isi di .env"; exit 1; }
	@test "$(SIM_DSN)" != "$(POSTGRES_DSN)" || { echo "POSTGRES_DSN harus berakhiran /$(POSTGRES_DB)"; exit 1; }
	@echo "sandbox: database $(SIM_DB), bucket $(SIM_BUCKET)"
	@$(SIM_ENV) uv run --project pipeline python -m retail_pipeline.simulate reset
	@$(MAKE) --no-print-directory db-init POSTGRES_DB=$(SIM_DB) >/dev/null
	@$(SIM_ENV) ALERT_CHANNEL=discord ALERT_TITLE_PREFIX="[SIM] " uv run --project pipeline python -m retail_pipeline.simulate run

# Buat database dan bucket sandbox (idempotent).
sim-up:
ifeq ($(RUNTIME),local)
	@POSTGRES_DB=$(SIM_DB) ./scripts/local_postgres_setup.sh
	@MINIO_BUCKET=$(SIM_BUCKET) ./scripts/local_minio_setup.sh
else
	docker compose up -d --wait postgres
	docker compose up -d minio
	@docker compose exec -T postgres psql -U $(POSTGRES_USER) -d postgres -Atqc "select 1 from pg_database where datname = '$(SIM_DB)'" | grep -q 1 \
		|| docker compose exec -T postgres createdb -U $(POSTGRES_USER) $(SIM_DB)
	MINIO_BUCKET=$(SIM_BUCKET) docker compose run --rm minio-init
endif

# Tes integrasi memuat bulan fiktif 2098/2099 ke silver.sales hidup dan memanjangkan gold.dim_retail_calendar: gold selalu dibangun ulang sesudahnya, exit code pytest dipertahankan, dan build ulang yang gagal juga menggagalkan target.
test-integration:
	cd pipeline && uv run pytest -m integration -v; rc=$$?; cd .. && $(MAKE) dbt-build || { [ $$rc -ne 0 ] || rc=1; }; exit $$rc

# dbt build (run + test). Tambahkan ARGS=--full-refresh bila perlu.
dbt-build:
	uv run --project pipeline dbt deps --project-dir dbt --profiles-dir dbt
	uv run --project pipeline dbt build --project-dir dbt --profiles-dir dbt $(ARGS)

# Pipeline end-to-end: bronze -> silver (+ quarantine) -> kontrak silver -> load silver -> dbt gold -> kontrak gold -> rekonsiliasi -> alert Discord.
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

# Satu DAG run penuh di dalam container (tanpa scheduler). Kanal alert dari .env; tanpa alert: make airflow-dag-test ALERT_CHANNEL=none
airflow-dag-test:
	$(AIRFLOW) run --rm --no-deps -e ALERT_CHANNEL=$(ALERT_CHANNEL) --entrypoint bash airflow -c "airflow db migrate >/dev/null && airflow dags test online_retail $(or $(INGEST_DATE),2011-12-09)"

# Tes API Go (fase 10). Memakai Postgres proyek lewat role bi_readonly; variabel dari .env diekspor oleh make.
api-test:
	cd api && go test -count=1 -p 1 $(GOFLAGS) ./...

# Regenerasi kode GraphQL dari api/graph/schema.graphqls (struct Resolver di deps.go tidak ditimpa).
# Toolchain dikunci ke Go 1.25: gqlgen v0.17.81 gagal TANPA pesan di Go 1.27 (berkas generated terhapus, exit 1).
api-gen:
	cd api && GOTOOLCHAIN=go1.25.5 go tool gqlgen generate

web-test:
	cd web && npm test

# API BI di container (profile "bi"). Web dev server jalan di host: make web-dev (http://localhost:$(BI_WEB_PORT)).
# RUNTIME=local: pakai make local-api (jalan di depan, Ctrl-C untuk berhenti).
bi-up:
ifeq ($(RUNTIME),local)
	@echo "RUNTIME=local: jalankan API BI dengan make local-api"; exit 1
else
	$(MAKE) up
	docker compose --profile bi up -d --build --wait bi-api
endif

bi-down:
	docker compose --profile bi stop bi-api
	docker compose --profile bi rm -f bi-api

# API BI di host (tanpa Docker): http://127.0.0.1:$(BI_API_PORT), role bi_readonly ke Postgres dari .env.
local-api:
	cd api && go run ./cmd/server

# --- Airflow di host (RUNTIME=local; lihat scripts/local_airflow.sh). ---
# Sekali: venv airflow/.venv (Airflow 2.10.5, Python 3.12) dan venv pipeline.
local-airflow-setup:
	./scripts/local_airflow.sh setup

# UI di http://localhost:$(AIRFLOW_PORT), login AIRFLOW_ADMIN_USER/AIRFLOW_ADMIN_PASSWORD (bawaan airflow/airflow).
local-airflow:
	./scripts/local_airflow.sh standalone

local-airflow-test:
	./scripts/local_airflow.sh test

# Satu DAG run penuh tanpa scheduler; tanpa alert: make local-airflow-dag-test ALERT_CHANNEL=none
local-airflow-dag-test:
	./scripts/local_airflow.sh dag-test $(or $(INGEST_DATE),2011-12-09)

web-dev:
	cd web && npm run dev

# Konektor MCP (HTTP, butuh MCP_TOKEN di .env).
mcp-run:
	cd api && go run ./cmd/mcp --transport http

# Konektor MCP untuk ChatGPT (developer mode): tunnel cloudflared publik + MCP TANPA auth di path rahasia.
# Khusus demo; butuh `make bi-up` dan cloudflared. URL lengkap dicetak sekali di terminal, Ctrl-C menghentikan.
# URL tetap (opsional): isi MCP_TUNNEL_HOSTNAME di .env lalu sekali `make mcp-tunnel-setup` (butuh `cloudflared tunnel login`).
mcp-tunnel:
	@./scripts/mcp_tunnel.sh

mcp-tunnel-setup:
	@./scripts/mcp_tunnel_setup.sh

# Dashboard React lewat Cloudflare named tunnel dengan URL tetap (WEB_TUNNEL_HOSTNAME di .env, mis. retail.catetin.ai).
# Sekali: make web-tunnel-setup (butuh `cloudflared tunnel login`). Tiap demo: make local-api (atau bi-up), lalu make web-tunnel.
web-tunnel:
	@./scripts/web_tunnel.sh

web-tunnel-setup:
	@test -n "$(WEB_TUNNEL_HOSTNAME)" || { echo "isi WEB_TUNNEL_HOSTNAME di .env, mis. retail.catetin.ai"; exit 1; }
	@./scripts/cf_tunnel_setup.sh $(or $(WEB_TUNNEL_NAME),retail-web) $(WEB_TUNNEL_HOSTNAME)

# UI Airflow dan konsol MinIO lewat named tunnel (KHUSUS DEMO, tanpa Cloudflare Access: login UI-nya terbuka untuk publik).
# Sekali: make airflow-tunnel-setup / make minio-tunnel-setup. Tiap demo: layanannya jalan dulu, lalu make airflow-tunnel / minio-tunnel.
# Port konsol MinIO: MINIO_TUNNEL_PORT; bawaan RUNTIME=local = --console-address di LaunchAgent MinIO (9002 bila tak terbaca),
# RUNTIME=docker = MINIO_CONSOLE_PORT.
MINIO_PLIST_PATH = $(or $(MINIO_PLIST),$(HOME)/Library/LaunchAgents/com.local.minio.plist)
ifeq ($(RUNTIME),local)
MINIO_TUNNEL_PORT ?= $(or $(shell /usr/libexec/PlistBuddy -c 'Print :ProgramArguments' "$(MINIO_PLIST_PATH)" 2>/dev/null | awk '/--console-address/{getline; sub(/.*:/,""); print; exit}'),9002)
else
MINIO_TUNNEL_PORT ?= $(or $(MINIO_CONSOLE_PORT),19001)
endif

airflow-tunnel-setup:
	@test -n "$(AIRFLOW_TUNNEL_HOSTNAME)" || { echo "isi AIRFLOW_TUNNEL_HOSTNAME di .env, mis. airflow-retail.catetin.ai"; exit 1; }
	@./scripts/cf_tunnel_setup.sh $(or $(AIRFLOW_TUNNEL_NAME),retail-airflow) $(AIRFLOW_TUNNEL_HOSTNAME)

airflow-tunnel:
	@test -n "$(AIRFLOW_TUNNEL_HOSTNAME)" || { echo "isi AIRFLOW_TUNNEL_HOSTNAME di .env"; exit 1; }
	@KEEP_HOST=1 ./scripts/ui_tunnel.sh $(or $(AIRFLOW_TUNNEL_NAME),retail-airflow) $(AIRFLOW_TUNNEL_HOSTNAME) $(or $(AIRFLOW_PORT),28088) "Airflow UI"

minio-tunnel-setup:
	@test -n "$(MINIO_TUNNEL_HOSTNAME)" || { echo "isi MINIO_TUNNEL_HOSTNAME di .env, mis. minio-retail.catetin.ai"; exit 1; }
	@./scripts/cf_tunnel_setup.sh $(or $(MINIO_TUNNEL_NAME),retail-minio) $(MINIO_TUNNEL_HOSTNAME)

minio-tunnel:
	@test -n "$(MINIO_TUNNEL_HOSTNAME)" || { echo "isi MINIO_TUNNEL_HOSTNAME di .env"; exit 1; }
	@KEEP_HOST=1 ./scripts/ui_tunnel.sh $(or $(MINIO_TUNNEL_NAME),retail-minio) $(MINIO_TUNNEL_HOSTNAME) $(MINIO_TUNNEL_PORT) "Konsol MinIO"

# Bangkitkan katalog tool halaman /docs dari server MCP sungguhan (tools/list lewat stdio).
docs-gen:
	node web/scripts/gen-mcp-catalog.mjs

# Bangkitkan katalog data halaman /catalog dari kontrak ODCS dan schema.yml dbt.
catalog-gen:
	node web/scripts/gen-catalog.mjs
