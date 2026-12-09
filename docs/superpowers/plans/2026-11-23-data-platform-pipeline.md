# Data Platform Pipeline (Fase 0–9) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun pipeline data lake ritel online end-to-end (CSV → MinIO → Parquet → PostgreSQL → dbt → kontrak ODCS → DQ → Airflow + alert) yang idempotent dan terekonsiliasi.

**Architecture:** Python (extract, clean, load, quality, notifier) menulis zona `raw/`, `processed/`, `rejected/` di MinIO dan memuat `raw_lake` di PostgreSQL. dbt membangun star schema, fiscal year, retail calendar, dan 6 tabel curated. Kontrak ODCS menjaga dua batas (Parquet, marts). Airflow merangkai semuanya, `notifier.py` mengirim alert Telegram.

**Tech Stack:** Python 3.12 + `uv`, polars, pyarrow, boto3, psycopg 3, httpx, pytest · MinIO · PostgreSQL 16 · dbt-postgres + dbt-utils · datacontract-cli (ODCS) · Airflow 2.x · Docker Compose.

**Spec:** `PLAN.md` (bagian 4–12, 14, 15, 18). Fase 10–13 (API Go, React, dokumentasi) sengaja **tidak** ada di plan ini; lihat "Setelah plan ini".

## Global Constraints

- Pipeline **tidak membaca xlsx**; xlsx dikonversi sekali ke CSV, semua kolom teks.
- `raw/` immutable; simpan SHA-256 CSV dan zip asli. Path: `raw/online_retail_ii/ingest_date=YYYY-MM-DD/`.
- Satu baris ditolak dengan **satu** `reject_reason`, urutan: `cancelled_invoice`, `non_positive_quantity`, `missing_customer_id`, `duplicate_row`, `non_positive_price`, `non_product_code`.
- Normalisasi `UPPER(TRIM(stock_code))`, `TRIM(description)` **sebelum** dedup dan agregasi.
- Revenue `NUMERIC(14,2)`, bukan float. Kolom `snake_case`; kode dan identifier bahasa Inggris, dokumen Indonesia.
- Idempotent: path deterministik, `DELETE` + `INSERT` per `invoice_month` dalam satu transaksi, dua kali run = data identik.
- Rekonsiliasi: `raw = processed + rejected` (baris, quantity, revenue).
- Kontrak ODCS ditulis **lebih dulu**; breaking change menaikkan versi mayor.
- `fiscal_*` (di `dim_date`, var dbt `fiscal_settings: {start_month: 4, start_day: 1}`, validasi bulan 1–12, hari 1–28, tahun bernama tahun akhir) dan `retail_*` (`dim_retail_calendar`, NRF 4-5-4, minggu mulai Minggu, tahun berakhir Sabtu terdekat 31 Januari, bernama tahun awal, `ly_date = date - 364`) tidak boleh dicampur.
- Pola retail valid: 4-5-4, 4-4-5, 5-4-4; 4-5-5 ditolak. Tahun 53 minggu wajib unit test.
- Rahasia hanya di `.env`; `.env.example` hanya nama variabel. Pesan alert tanpa Customer ID atau data baris.
- Asumsi keputusan terbuka (PLAN.md bagian 17) memakai rekomendasi: buang Customer ID kosong, buang invoice `C`, buang StockCode non-produk, NRF 4-5-4, fiscal mulai 1 April, Telegram.
- Commit: trailer `Co-Authored-By: Group 1 DE Advanced <kelompok-1>`; jangan commit `data/` atau `.env`.

## Review Focus

1. CSV dengan koma/kutip/newline di `Description`: harus utuh setelah konversi dan clean (Task 1, 2).
2. `Customer ID` berbentuk `"12345.0"` atau kosong dari konversi xlsx: harus jadi integer / ditolak, bukan error (Task 2).
3. Transaksi `2010-12-31 23:59` dan `2011-01-01 00:00`: partisi bulan benar, tidak bergeser zona waktu (Task 2, 4).
4. Menjalankan ulang bulan yang sudah ada, atau bulan tanpa baris lolos: tidak menduplikasi dan tidak meninggalkan data basi (Task 4, 8).
5. Tahun retail 53 minggu dan `fiscal_settings.start_day = 29`: minggu ke-53 masuk periode terakhir; nilai tidak valid ditolak jelas (Task 6).
6. Token alert hilang atau Telegram timeout: pipeline tidak boleh gagal karena itu (Task 9).

## File Structure

```
docker-compose.yml  Makefile  .env.example
sql/001_schemas.sql  sql/002_ops.sql          # schema raw_lake, staging, marts, ops + tabel ops
scripts/convert_xlsx.py                        # sekali jalan
pipeline/pyproject.toml
pipeline/src/retail_pipeline/{config,storage,extract,clean,load,run_log,quality,notifier}.py
pipeline/tests/{test_clean,test_extract,test_load,test_quality,test_notifier,test_idempotency}.py
contracts/{processed_sales,mart_*}.odcs.yaml
dbt/{dbt_project.yml,profiles.yml,packages.yml}  dbt/models/{staging,intermediate,marts}/  dbt/macros/retail_calendar.sql  dbt/tests/
airflow/dags/online_retail_dag.py
```

---

### Task 0: Scaffold dan infrastruktur lokal (fase 0)

**Files:**
- Create: `docker-compose.yml`, `Makefile`, `.env.example`, `sql/001_schemas.sql`, `sql/002_ops.sql`, `pipeline/pyproject.toml`, `pipeline/src/retail_pipeline/{__init__,config,storage}.py`, `pipeline/tests/test_storage.py`

**Interfaces:**
- Produces: `config.Settings` (dataclass, dari env: `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`, `POSTGRES_DSN`, `ALERT_CHANNEL`); `storage.get_s3() -> boto3 client`; `storage.put_bytes(key: str, data: bytes) -> None`; `storage.get_bytes(key: str) -> bytes`; `storage.exists(key: str) -> bool`.
- Tabel `ops`: `pipeline_run_log(run_id, task, status, started_at, finished_at, details jsonb)`, `dq_results(run_id, check_name, status, expected, actual)`, `contract_results(run_id, contract, version, status, details jsonb)`, `alert_log(sent_at, level, run_id, channel, status)`.

- [ ] **Step 1:** Tulis `test_storage.py::test_put_get_exists_roundtrip` (put `b"x"` ke key `test/a.txt`, `exists` True, `get_bytes == b"x"`, `exists("test/none")` False). Butuh MinIO hidup; tandai `@pytest.mark.integration`.
- [ ] **Step 2:** Buat `docker-compose.yml` (service `minio`, `postgres:16`, healthcheck, volume bernama, bucket `retail-lake` dibuat lewat `minio-init` memakai `mc`), `.env.example` (hanya nama variabel), `sql/001_schemas.sql` + `sql/002_ops.sql` dimuat otomatis lewat `docker-entrypoint-initdb.d`. Target Makefile: `up`, `down`, `test`, `test-integration`.
- [ ] **Step 3:** Implementasi `config.py` dan `storage.py` (boto3, `endpoint_url` dari config).
- [ ] **Step 4:** Run `make up && cd pipeline && uv run pytest -m integration -v`. Expected: PASS; `docker compose exec postgres psql -U $USER -c '\dn'` menampilkan `raw_lake, staging, marts, ops`.
- [ ] **Step 5:** Commit `feat: scaffold infra lokal dan storage`.

### Task 1: Konversi xlsx → CSV dan extract ke raw (fase 1)

**Files:**
- Create: `scripts/convert_xlsx.py`, `pipeline/src/retail_pipeline/extract.py`, `pipeline/tests/test_extract.py`

**Interfaces:**
- Consumes: `storage.put_bytes/exists`.
- Produces: `extract.sha256_file(path: Path) -> str`; `extract.extract_to_raw(csv_path: Path, zip_path: Path, ingest_date: str) -> dict` mengembalikan `{"key": str, "csv_sha256": str, "zip_sha256": str, "rows": int, "skipped": bool}`; key `raw/online_retail_ii/ingest_date=<d>/online_retail_ii.csv` plus `_meta.json`.

- [ ] **Step 1:** Tes `test_extract_is_idempotent`: dua kali `extract_to_raw` dengan CSV sama → panggilan kedua `skipped=True`, objek tidak berubah. Tes `test_rows_match_csv`: `rows` sama dengan jumlah baris data CSV (header tidak dihitung). Tes `test_description_with_comma_and_quote_survives` memakai CSV fixture berkutip.
- [ ] **Step 2:** Run tes → FAIL (fungsi belum ada).
- [ ] **Step 3:** Implementasi `extract.py` (hash sama pada meta → skip). Tulis `scripts/convert_xlsx.py` (openpyxl read-only, semua sel string, gabung 2 sheet, header sekali, output `data/online_retail_II.csv`; mencetak jumlah baris per sheet dan total; asersi total = jumlah baris CSV).
- [ ] **Step 4:** Jalankan konversi nyata: `unzip -d data/xlsx data/online-retail-ii.zip && uv run python scripts/convert_xlsx.py`. Expected: total baris cetak = baris CSV (kriteria fase 1).
- [ ] **Step 5:** Run tes → PASS. Commit `feat: konversi xlsx ke csv dan extract ke raw`.

### Task 2: Clean → processed + rejected (fase 2)

**Files:**
- Create: `pipeline/src/retail_pipeline/clean.py`, `pipeline/tests/test_clean.py`

**Interfaces:**
- Consumes: `storage`, key raw dari Task 1.
- Produces: `clean.clean_frame(df: pl.DataFrame) -> tuple[pl.DataFrame, pl.DataFrame]` (processed, rejected; rejected punya kolom tambahan `reject_reason`); processed kolom: `invoice, stock_code, description, quantity:int, invoice_ts:datetime, price:Decimal(10,2), customer_id:int, country, invoice_month:str('YYYY-MM')`; `clean.run_clean(ingest_date: str) -> dict` menulis `processed/year=YYYY/month=MM/part.parquet` dan `rejected/...`, mengembalikan hitungan raw/processed/rejected dan jumlah per `reject_reason`.

- [ ] **Step 1:** Tes per aturan di `test_clean.py`, tiap satu baris fixture → `reject_reason` yang tepat: `test_cancelled_invoice_C`, `test_quantity_zero_and_negative`, `test_missing_customer_id`, `test_exact_duplicate_keeps_one`, `test_non_positive_price`, `test_non_product_codes` (`POST`, `D`, `M`, `BANK CHARGES`), `test_first_matching_reason_only` (invoice `C` dengan quantity negatif → `cancelled_invoice`), `test_stock_code_normalized_before_dedup` (`" 85123a "` dan `"85123A"` jadi satu produk), `test_customer_id_float_string` (`"12345.0"` → `12345`), `test_month_boundary` (`2010-12-31 23:59` → `2010-12`, `2011-01-01 00:00` → `2011-01`), `test_reconcile_rows_quantity_revenue` (raw = processed + rejected untuk baris, `SUM(qty)`, `SUM(qty*price)`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementasi `clean_frame` dengan polars: baca teks, normalisasi, beri `reject_reason` via `pl.coalesce` urut sesuai Global Constraints, dedup **setelah** normalisasi, parse `invoice_ts` tanpa konversi zona. `run_clean` menulis Parquet deterministik (tanpa timestamp di nama).
- [ ] **Step 4:** Run tes → PASS; jalankan pada CSV nyata dan catat hitungan per alasan di `docs/`-catatan fase 2 (ke PLAN.md bagian risiko bila ada temuan baru).
- [ ] **Step 5:** Commit `feat: clean ke processed dan rejected dengan rekonsiliasi`.

### Task 3: Kontrak ODCS `processed_sales` + validasi (fase 3)

**Files:**
- Create: `contracts/processed_sales.odcs.yaml`, `pipeline/src/retail_pipeline/contracts.py`, `pipeline/tests/test_contracts.py`

**Interfaces:**
- Produces: `contracts.validate(contract_path: Path, run_id: str) -> bool` menjalankan `datacontract test`, menulis baris ke `ops.contract_results`, mengembalikan `passed`.

- [ ] **Step 1:** Tulis kontrak lebih dulu: `version: 1.0.0`, `status: active`, server S3 MinIO, kolom/tipe sesuai Task 2, kualitas `quantity > 0`, `price > 0`, `customer_id` not null, unik per baris. Verifikasi versi ODCS yang diterima `datacontract-cli` terpasang (`datacontract --version`), catat di kontrak.
- [ ] **Step 2:** Tes `test_validate_passes_on_clean_output` (data hasil Task 2) dan `test_validate_fails_on_negative_quantity` (Parquet fixture dengan `quantity=-1` → `False`, baris `FAILED` tertulis). Run → FAIL.
- [ ] **Step 3:** Implementasi `contracts.validate` (subprocess ke CLI, parse hasil).
- [ ] **Step 4:** Run → PASS. Commit `feat: kontrak processed_sales dan gerbang validasi`.

### Task 4: Load ke `raw_lake` + run log (fase 4)

**Files:**
- Create: `pipeline/src/retail_pipeline/{load,run_log}.py`, `pipeline/tests/test_load.py`; `sql/003_raw_lake.sql` (tabel `raw_lake.sales` dengan `invoice_month`, `line_revenue` tidak disimpan di sini)

**Interfaces:**
- Produces: `load.load_month(month: str, run_id: str) -> int` (jumlah baris dimuat; transaksi tunggal `DELETE WHERE invoice_month=month` + `INSERT`); `run_log.start(run_id: str, task: str) -> None`; `run_log.finish(run_id: str, task: str, status: str, details: dict) -> None`.

- [ ] **Step 1:** Tes `test_load_twice_same_count`, `test_load_replaces_changed_partition` (data bulan berubah → baris lama hilang), `test_failed_insert_rolls_back_delete` (kegagalan di tengah → data lama tetap), `test_empty_month_clears_partition`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi (`COPY` ke temp table lalu insert, satu `with conn.transaction()`). **Step 4:** Run → PASS. **Step 5:** Commit `feat: load raw_lake idempotent per bulan`.

### Task 5: dbt staging, dimensi, fact (fase 5)

**Files:**
- Create: `dbt/dbt_project.yml`, `dbt/profiles.yml` (env var), `dbt/packages.yml` (dbt_utils), `dbt/models/staging/stg_sales.sql`, `dbt/models/marts/{dim_product,dim_customer,dim_country,fact_sales}.sql`, `dbt/models/**/schema.yml`

**Interfaces:**
- Produces: `stg_sales` (view, `line_revenue numeric(14,2) = quantity * price`); `fact_sales` (incremental `delete+insert` pada `invoice_month`, grain 1 baris per invoice line, kolom `date_key`, `product_key`, `customer_key`, `country_key`, `quantity`, `revenue`); dimensi dengan surrogate key.

- [ ] **Step 1:** Tulis `schema.yml` dulu: `not_null`/`unique` pada key, `relationships` fact → dimensi, `dbt_utils.expression_is_true: revenue >= 0`, plus tes singular `dbt/tests/recon_staging_to_fact.sql` (`SUM(line_revenue)` = `SUM(revenue)`).
- [ ] **Step 2:** Run `dbt build` → FAIL (model belum ada). **Step 3:** Implementasi model. **Step 4:** Run `dbt build` dua kali → hijau, `count(*)` fact sama. **Step 5:** Commit `feat: dbt staging, dimensi, fact_sales`.

### Task 6: Fiscal year dan retail calendar (fase 6)

**Files:**
- Create: `dbt/macros/retail_calendar.sql`, `dbt/models/marts/{dim_date,dim_retail_calendar}.sql`, `dbt/seeds/calendar_config.csv`, `dbt/tests/test_retail_calendar_*.sql`, `dbt/models/marts/schema.yml` (tambahan)

**Interfaces:**
- Produces: `dim_date` (kolom `fiscal_year`, `fiscal_quarter`, `fiscal_month`, `fiscal_year_start`, `fiscal_year_end`, `is_partial_fiscal_year`); `dim_retail_calendar` (kolom `retail_year`, `retail_quarter`, `retail_period`, `retail_week`, `weeks_in_year`, `ly_date`, `is_partial`); macro `retail_calendar(pattern)` menolak pola selain 4-5-4/4-4-5/5-4-4 dengan `exceptions.raise_compiler_error`; validasi `fiscal_settings` di macro `validate_fiscal_settings()`.

- [ ] **Step 1:** Tes: `unit test` dbt untuk tahun 53 minggu (retail year 2012 berakhir 2013-02-02 dengan 53 minggu; minggu ke-53 jatuh di periode terakhir), tahun 52 minggu (2010: 2010-01-31..2011-01-29), `ly_date = date - 364`, pola 4-5-5 ditolak, `start_month=13` dan `start_day=29` ditolak, `FY2011 = 2010-04-01..2011-03-31`, FY2010 dan FY2012 `is_partial_fiscal_year = true`, tes singular: semua tanggal transaksi ada di `dim_retail_calendar`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi macro dan model. **Step 4:** `dbt build` hijau, termasuk unit test. **Step 5:** Commit `feat: fiscal year dan retail calendar`.

### Task 7: Tabel curated + kontrak marts (fase 7)

**Files:**
- Create: `dbt/models/marts/{daily_sales,monthly_sales,yearly_sales,top_products,country_summary,customer_summary}.sql`, `dbt/tests/recon_curated.sql`, `dbt/tests/recon_yearly.sql`, `contracts/mart_*.odcs.yaml` (fact_sales, 6 curated, dim_retail_calendar)

**Interfaces:**
- Produces: kolom persis sesuai PLAN.md bagian 8; `yearly_sales.year_type in ('calendar','fiscal','retail')`; `customers` dihitung `COUNT(DISTINCT customer_key)` dari `fact_sales`, tidak pernah dijumlahkan antar periode; `is_partial_month` dan `is_partial` terisi.

- [ ] **Step 1:** Tes singular dulu: `SUM(revenue)` daily = monthly = country = customer = fact; per `year_type` yearly = monthly = fact (orders dan units juga; customers tidak). Tulis 8 kontrak (versi `1.0.0`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi model. **Step 4:** `dbt build` hijau dan `contracts.validate` untuk marts lulus; catat hasil ekspor `datacontract export --format dbt` (berfungsi / tidak) di kontrak. **Step 5:** Commit `feat: tabel curated dan kontrak marts`.

### Task 8: DQ, rekonsiliasi lengkap, tes idempotency (fase 8)

**Files:**
- Create: `pipeline/src/retail_pipeline/quality.py`, `pipeline/tests/test_quality.py`, `pipeline/tests/test_idempotency.py`

**Interfaces:**
- Produces: `quality.reconcile(run_id: str) -> list[CheckResult]` dengan `CheckResult(check_name: str, status: Literal["PASS","FAIL"], expected: Decimal, actual: Decimal)`; menulis `ops.dq_results`; cek: baris, quantity, revenue (raw = processed + rejected), Parquet → `raw_lake`, kalender; `quality.run_status(results) -> str` mengembalikan `FAILED` bila ada FAIL.

- [ ] **Step 1:** Tes `test_reconcile_all_pass_on_real_run`, `test_reconcile_detects_tampered_revenue` (ubah satu baris `raw_lake` → FAIL dengan selisih benar), dan `test_idempotency_two_runs_identical`: jalankan pipeline 2x, jumlah baris dan checksum `SUM(revenue)` tiap tabel `raw_lake`/`marts` identik.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi. **Step 4:** Run → PASS. **Step 5:** Commit `feat: rekonsiliasi dan tes idempotency`.

### Task 9: Notifier dan Airflow DAG (fase 9)

**Files:**
- Create: `pipeline/src/retail_pipeline/notifier.py`, `pipeline/tests/test_notifier.py`, `airflow/dags/online_retail_dag.py`, `airflow/tests/test_dag.py`; Modify: `docker-compose.yml` (service airflow)

**Interfaces:**
- Produces: `notifier.send(level: Literal["INFO","WARN","ERROR"], run_id: str, kind: str, message: str) -> bool` (memilih kanal dari `ALERT_CHANNEL`; dedupe pada `(run_id, kind)` untuk ERROR; tidak pernah melempar; menulis `ops.alert_log`); `TelegramNotifier`, `SlackNotifier` memakai `httpx` timeout 5 detik. DAG id `online_retail`, urutan `extract_to_raw >> clean_to_processed >> validate_contract_processed >> load_raw_lake >> dbt_build >> validate_contract_marts >> reconcile >> notify`, `@daily`, `retries=2`, `retry_delay=5m`, `on_failure_callback`.

- [ ] **Step 1:** Tes `test_error_alert_sent_once_per_run_and_kind`, `test_timeout_does_not_raise`, `test_missing_token_returns_false_without_raising`, `test_message_has_no_customer_id`, `test_channel_none_sends_nothing`, dan `test_dag_task_order` (impor DAG, periksa dependensi dan `retries`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implementasi notifier lalu DAG (task memanggil fungsi Task 1–8). **Step 4:** `pytest` hijau; jalankan DAG penuh sekali di Airflow lokal, matikan MinIO di tengah untuk memicu retry dan alert ERROR; kirim satu pesan nyata ke bot Telegram (manual, dicatat). **Step 5:** Commit `feat: notifier alert dan DAG Airflow`.

---

## Setelah plan ini

Fase 10–13 (API Go GraphQL, React BI, halaman Calendar/Pipeline/Catalog, dokumentasi) masing-masing subsistem independen; tulis plan terpisah setelah fase 0–9 terbukti (Definition of Done baris 1–8 di PLAN.md bagian 18). Bila waktu mepet, kecilkan ke Overview + Pipeline/DQ.

## Self-Review

- Cakupan: fase 0–9 PLAN.md bagian 15 dipetakan ke Task 0–9; DoD butir pipeline, kontrak, kalender, idempotency, DQ, DAG, alert tercakup. Fase 10–13 sengaja ditunda.
- Konsistensi: `run_id: str`, `invoice_month: 'YYYY-MM'`, `ingest_date`, dan nama tabel `ops.*` sama di semua task.
- Risiko yang diketahui: ekspor kontrak ke dbt dan versi ODCS perlu diverifikasi saat Task 3 dan 7.
