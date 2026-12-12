# PLAN — Data Platform Penjualan Ritel Online

Capstone Advanced Data Engineering. Dataset: UCI **Online Retail II** (±1,06 juta baris, Des 2009 – Des 2011).
Referensi arsitektur awal: [sejal2117/online-retail-ii-pipeline](https://github.com/sejal2117/online-retail-ii-pipeline) (Python ETL → Snowflake star schema → Power BI + Airflow).

**Versi 3 (2026-12-10).** Perubahan dari versi 2:
- **Arsitektur medallion**: zona `raw/`, `processed/`, `rejected/` dan schema `raw_lake`/`staging`/`marts` diganti **bronze / silver / gold** (bagian 2, 6, 8). Rename penuh, termasuk task Airflow, kontrak ODCS, field GraphQL/MCP, dan UI. Data lama dimigrasi sekali (`make migrate-medallion`).
- **Alert Discord** (incoming webhook) menggantikan Telegram/Slack (bagian 14.1), dengan tes **white-box** (HTTP dimock) dan **black-box** (webhook sungguhan, pesan sukses/gagal/peringatan).
- **Konektor MCP di ChatGPT**: tunnel HTTPS publik tanpa auth (khusus demo) plus tool `search`/`fetch` (bagian 13.4).
- **Write-audit-publish (WAP) untuk silver dan gold** (2026-12-12): data baru ditulis ke staging (`silver_next/`, `quarantine_next/`, schema `gold_next`), diperiksa di sana, dan baru dipublikasikan bila semua gerbang lulus. Kegagalan apa pun membuat pengguna (dashboard, API, MCP) tetap melihat data terakhir yang lulus (bagian 14.2).
- **Tabel bronze dan quarantine di Postgres** (2026-12-11): `bronze.sales_raw` (salinan CSV bronze, semua teks) dan `silver.quarantine` (baris ditolak + alasan), sehingga ketiga tier terlihat sebagai schema Postgres dan bisa ditelusuri dengan SQL. Berkas bronze di MinIO tetap sumber kebenaran (bagian 6).

**Versi 2.** Perubahan dari versi 1:
- **dbt** untuk transformasi di warehouse (staging → marts, tes, dokumentasi, lineage).
- **ODCS (Open Data Contract Standard)** untuk kontrak data di batas antar-layer.
- **BI buatan sendiri**: API **Go + GraphQL**, frontend **React**.
- **Retail Calendar (4-5-4, NRF)** sebagai dimensi waktu dan metrik pembanding (YoY per minggu retail).

## 1. Tujuan

1. Menyimpan data sumber apa adanya di zona **bronze** (MinIO), dalam format **CSV** hasil konversi sekali dari xlsx UCI.
2. Membersihkan data lalu menyimpannya sebagai **Parquet per bulan** di zona **silver**; baris ditolak masuk zona **quarantine**.
3. Memuat silver ke PostgreSQL (schema `silver`), lalu membangun lapisan **gold** (dimensi, fakta, penjualan harian, produk terlaris, ringkasan per negara dan per pelanggan) dengan **dbt**.
4. Mendefinisikan **kontrak data ODCS** dan memvalidasinya otomatis.
5. Pipeline **idempotent**: aman dijalankan ulang.
6. **Cek kualitas** dan **rekonsiliasi** total sumber vs hasil di setiap tahap.
7. **Fiscal year** berbasis tanggal awal (`fiscal_settings`: `start_month` + `start_day`, default 1 April) dan **retail calendar** NRF 4-5-4 (52/53 minggu) sebagai dimensi tanggal.
8. **BI sendiri** (Go GraphQL + React) sebagai dashboard, plus **konektor MCP** yang bisa dipakai dari ChatGPT.
9. **Alert Discord** untuk run sukses, peringatan, dan kegagalan, dengan tes yang benar-benar memicu Discord.

## 2. Arsitektur

```
online_retail_II.xlsx (UCI zip)
      │ convert sekali: xlsx → CSV (skrip terpisah)
      ▼
online_retail_II.csv
      │ ingest_bronze (SHA-256, simpan apa adanya)
      ▼
┌─ BRONZE ── MinIO bronze/online_retail_ii/ingest_date=…/   CSV sumber, immutable
│     │ build_silver (Python: polars)              ◄── kontrak ODCS: silver_sales
│     ▼
├─ SILVER ── MinIO silver/sales/year=YYYY/month=MM/       Parquet bersih
│            MinIO quarantine/sales/…                     baris ditolak + reject_reason
│     │ load_silver_to_pg (delete-by-partition + insert, 1 transaksi)
│     ▼
│            PostgreSQL schema silver: sales (+ view dbt stg_sales, seed kalender)
│     │
│     ▼
└─ GOLD ──── dbt (dbt-postgres) → PostgreSQL schema gold
             dim_retail_calendar, dim_date, dim_product, dim_customer, dim_country, fact_sales,
             daily/weekly/monthly/yearly_sales, top_products, country_summary, customer_summary,
             customer_rfm, basket, retention, churn/klaster (score_customers)
             dbt tests + docs + lineage                ◄── kontrak ODCS: gold_*
      │ log di schema ops (pipeline_run_log, dq_results, contract_results, alert_log)
      │ read-only role bi_readonly (gold + ops)
      ▼
Go API (GraphQL)  ──►  React app (dashboard BI)
      └──► konektor MCP (Go) ──► Claude Code / CLI lokal; ChatGPT lewat tunnel HTTPS (make mcp-tunnel)

Orkestrasi: Airflow  |  Alert: Discord webhook  |  Infra: Docker Compose (MinIO, Postgres, Airflow, API)
```

**Bronze, silver, gold.** Bronze = data sumber apa adanya (tidak pernah diubah). Silver = data bersih bertipe kuat, satu
baris per baris faktur valid; baris yang ditolak disimpan di **quarantine** (bagian dari tier silver) agar
`bronze = silver + quarantine` selalu bisa direkonsiliasi. Gold = model analitik siap pakai untuk BI dan MCP.

**Keputusan arsitektur penting:** pembersihan baris (aturan di bagian 7) tetap di Python karena hasilnya harus ditulis ke Parquet silver dan `quarantine/`. Semua pemodelan analitik (dimensi, fakta, agregat gold, retail calendar) dikerjakan dbt di Postgres, bukan Python. Dengan begitu tidak ada dua tempat yang menghitung agregat.

**Berkas vs tabel.** Berkas di MinIO adalah sumber kebenaran tiap tier (bronze immutable dengan SHA-256); tabel Postgres
`bronze.sales_raw`, `silver.sales`, dan `silver.quarantine` adalah salinannya agar seluruh alur bisa ditelusuri dengan SQL
(`bronze = silver + quarantine` juga dicek di dalam database). Tahap clean tetap membaca berkas bronze, bukan tabelnya.

Ekspor gold ke MinIO `gold/` (Parquet) bersifat **opsional (stretch)**. Tabel gold utama berada di schema Postgres `gold`.

## 3. Tech stack

| Lapisan | Pilihan | Catatan |
|---|---|---|
| Bahasa data | Python 3.12 + `uv` | extract, clean, load |
| Data lake | MinIO | akses `boto3` / `s3fs` |
| Warehouse | PostgreSQL 16 | |
| Transformasi | **dbt-core + dbt-postgres** | silver (view stg_sales), gold, tes, docs |
| Kontrak data | **ODCS v3.x** (YAML) + `datacontract-cli` | validasi skema/kualitas; cek versi spec terbaru saat setup |
| Orkestrasi | Apache Airflow 2.x | `BashOperator` untuk dbt; Cosmos sebagai stretch |
| Alerting | **Discord incoming webhook** | modul `notifier` tipis lewat `httpx` (embed berwarna); URL webhook rahasia di env / Airflow Connection |
| Konektor LLM | **MCP** (Go, `modelcontextprotocol/go-sdk`) | Streamable HTTP; ChatGPT lewat `cloudflared` quick tunnel |
| API BI | **Go 1.22+**, `gqlgen`, `pgx`, `sqlc` | GraphQL schema-first |
| Frontend | **React + TypeScript + Vite** | React Query + graphql-request, GraphQL Codegen, ECharts atau Recharts |
| Infra | Docker Compose (bawaan) atau host tanpa Docker (`RUNTIME=local`: Postgres lokal, MinIO lokal, API `go run`, Airflow di venv) | `make up` |
| Test | pytest, dbt test, `go test` (+ testcontainers), Vitest | |

## 4. Struktur repo

```
.
├── PLAN.md  README.md  Makefile  docker-compose.yml  .env.example
├── data/                          # gitignored
├── pipeline/                      # Python
│   ├── pyproject.toml
│   └── src/retail_pipeline/
│       ├── extract.py  clean.py  load.py  quality.py  run_log.py  config.py  notifier.py
├── contracts/                     # ODCS
│   ├── silver_sales.odcs.yaml
│   └── gold_*.odcs.yaml           # 24 kontrak gold (fact, dimensi, tabel analitik)
├── dbt/
│   ├── dbt_project.yml  profiles.yml
│   ├── models/
│   │   ├── silver/         stg_sales.sql (view di atas silver.sales)
│   │   └── gold/           dim_date, dim_retail_calendar, dim_product,
│   │                       dim_customer, dim_country, fact_sales,
│   │                       daily_sales, monthly_sales, yearly_sales,
│   │                       top_products,
│   │                       country_summary, customer_summary
│   ├── macros/             retail_calendar.sql
│   ├── seeds/              calendar_config.csv
│   └── tests/              reconciliation singular tests
├── api/                           # Go
│   ├── cmd/server/main.go
│   ├── graph/schema.graphqls  resolvers/  dataloaders/
│   ├── internal/db/        (sqlc)
│   └── gqlgen.yml
├── web/                           # React
│   ├── src/  (pages, components, graphql/, charts/)
│   └── codegen.ts
├── airflow/dags/online_retail_dag.py
├── sql/                           # DDL schema silver/gold/ops + roles (000 = migrasi medallion)
├── scripts/                       # convert_xlsx.py, migrate_medallion.py, mcp_tunnel.sh
└── docs/                          # arsitektur, data dictionary, masalah & solusi
```

## 5. Dataset

- Sumber: `https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip` (sudah diunduh ke `online-retail-ii.zip`).
- Isi zip: `online_retail_II.xlsx`, 2 sheet (`Year 2009-2010`, `Year 2010-2011`).
- **Pipeline tidak membaca xlsx.** Xlsx dikonversi sekali ke CSV (satu file gabungan dua sheet), lalu pipeline hanya memakai CSV.
- Kolom: `Invoice`, `StockCode`, `Description`, `Quantity`, `InvoiceDate`, `Price`, `Customer ID`, `Country`.
- Rentang data: 2009-12-01 s/d 2011-12-09. Awal dan akhir rentang adalah **periode parsial** (lihat bagian 11).
- Konversi dilakukan sekali dan hasilnya dicatat: SHA-256 zip asli dan SHA-256 CSV disimpan di metadata bronze, supaya asal data tetap terlacak walau xlsx tidak ikut di lake.
- Saat konversi, semua kolom dibaca sebagai teks (tanpa menebak tipe) agar nilai seperti `StockCode` dan `Customer ID` tidak berubah; pengetikan baru dilakukan di tahap clean.

## 6. Zona data lake (medallion)

| Tier | Lokasi | Isi | Aturan |
|---|---|---|---|
| **Bronze** | MinIO `bronze/online_retail_ii/ingest_date=YYYY-MM-DD/` | CSV sumber + `_meta.json` | Tidak pernah diubah atau ditimpa dengan isi berbeda. SHA-256 CSV dan zip asli di metadata. |
| **Silver** | MinIO `silver/sales/year=YYYY/month=MM/part.parquet` | Parquet bersih, partisi dari `InvoiceDate` | Skema tetap, snake_case, divalidasi kontrak ODCS `silver_sales`. |
| **Silver (quarantine)** | MinIO `quarantine/sales/year=/month=/` | Baris yang dibuang + `reject_reason` | `bronze = silver + quarantine` (baris, quantity, revenue). |
| **Bronze (DB)** | Postgres `bronze.sales_raw` | Salinan CSV bronze baris per baris: 8 kolom sumber **sebagai teks** + `ingest_date`, `source_sha256`, `source_row_number` | Dimuat sekali per `ingest_date` oleh `ingest_bronze`; hash sama = dilewati, hash beda = gagal (immutable seperti berkasnya). Kontrak `bronze_sales_raw`. Tidak dibaca API BI. |
| **Silver (DB)** | Postgres schema `silver` | `silver.sales` (salinan Parquet silver), view dbt `stg_sales`, seed | Tidak dibaca API BI. |
| **Silver (DB, quarantine)** | Postgres `silver.quarantine` | Baris ditolak apa adanya (8 kolom sumber sebagai teks) + `reject_reason` + `partition_month` | Diganti per bulan (DELETE + INSERT) oleh `load_silver_to_pg`, seperti `silver.sales`. Kontrak `silver_quarantine`. Memuat Customer ID: tidak dibaca API BI. |
| **Gold** | Postgres schema `gold` | model dbt + keluaran `score_customers` | Dibaca API BI dan MCP lewat `bi_readonly`; kontrak ODCS `gold_*`. |
| `gold/` di MinIO (opsional) | Ekspor Parquet dari gold | | Dibangun ulang penuh. |

**Migrasi dari tata letak lama** (sekali, idempotent): `make migrate-medallion` = `sql/000_medallion_migration.sql`
(rename `raw_lake` → `silver`, `marts` → `gold`, hapus `staging`, ganti nama task/cek/kontrak di histori `ops`) dan
`scripts/migrate_medallion.py` (salin objek MinIO dengan verifikasi SHA-256; objek lama baru dihapus dengan `DELETE_OLD=1`).
Wajib sebelum `make run` pada data lama, karena load mengosongkan bulan yang tidak ada di prefix silver.

## 7. Aturan pembersihan (Python, menulis silver dan quarantine)

| # | Aturan | `reject_reason` |
|---|---|---|
| 1 | Invoice berawalan `C` (pembatalan) | `cancelled_invoice` |
| 2 | `Quantity <= 0` | `non_positive_quantity` |
| 3 | `Customer ID` kosong | `missing_customer_id` |
| 4 | Duplikat persis (semua kolom sama), simpan 1 | `duplicate_row` |
| 5 | `Price <= 0` | `non_positive_price` |
| 6 | StockCode non-produk (`POST`, `D`, `M`, `BANK CHARGES`, dll.) | `non_product_code` (**perlu keputusan**, bagian 17) |

- Aturan berurutan; satu baris hanya diberi **satu alasan pertama** agar rekonsiliasi tidak menghitung ganda.
- Normalisasi: `UPPER(TRIM(stock_code))`, `TRIM(description)`, `Customer ID` → integer, `InvoiceDate` → timestamp.
- Pelajaran dari repo referensi: StockCode dengan casing/whitespace campur membuat dimensi produk duplikat. Normalisasi dilakukan **sebelum** dedup dan agregasi.

## 8. Pemodelan dbt

**Layer:**

| Layer | Materialisasi | Isi |
|---|---|---|
| `silver` (`models/silver`, schema `silver`) | view | `stg_sales` dari `silver.sales`: rename, cast, hitung `line_revenue = quantity * price` |
| `gold` (`models/gold`, schema `gold`) | table | star schema + tabel analitik |

Layer `intermediate` di versi 2 tidak pernah dibuat; join kalender dan dimensi dilakukan langsung di model gold.

**Star schema:** `fact_sales` (grain: 1 baris per invoice line) dengan `dim_date`, `dim_retail_calendar`, `dim_product`, `dim_customer`, `dim_country`.

**Tabel analitik gold:**

| Tabel | Grain | Kolom utama |
|---|---|---|
| `daily_sales` | 1 baris per tanggal | `sales_date`, `fiscal_year/quarter`, `retail_year/period/week`, `orders`, `units`, `revenue`, `customers` |
| `monthly_sales` | 1 baris per bulan kalender | `year`, `month`, `month_start`, `fiscal_year`, `fiscal_month`, `orders`, `units`, `revenue`, `customers`, `is_partial_month` |
| `yearly_sales` | 1 baris per (`year_type`, `year`) | `year_type` (`calendar` \| `fiscal` \| `retail`), `year`, `period_start`, `period_end`, `orders`, `units`, `revenue`, `customers`, `is_partial` |
| `top_products` | produk × periode retail | `stock_code`, `description`, `units_sold`, `revenue`, `rank` |
| `country_summary` | per negara | `orders`, `customers`, `revenue`, `avg_order_value` |
| `customer_summary` | per pelanggan | `first_order`, `last_order`, `orders`, `revenue`, `avg_order_value` (basis RFM) |
| `customer_rfm` | per pelanggan | `recency_days`, `frequency`, `monetary`, `r_score`, `f_score`, `m_score`, `segment` (BI irisan 2; aturan di `docs/superpowers/specs/2026-11-25-bi-overview-v4-design.md`) |

**Tes dbt:** `not_null`, `unique`, `relationships` (fact → dimensi), `accepted_values`, `dbt_utils.expression_is_true` (revenue ≥ 0), dan **tes singular rekonsiliasi** (bagian 12). Dokumentasi dan lineage dari `dbt docs generate`.

## 9. Kontrak data (ODCS)

Open Data Contract Standard mendeskripsikan dataset dalam YAML: metadata dan ownership, skema (kolom, tipe, constraint), aturan kualitas, SLA, dan server tempat data berada.

**Kontrak yang dibuat:**

| Kontrak | Menjaga batas | Server | Isi utama |
|---|---|---|---|
| `silver_sales` | Python → silver / silver → Postgres | S3 (MinIO) | kolom & tipe, `quantity > 0`, `price > 0`, `customer_id` not null, rentang tanggal, unik per baris |
| `gold_fact_sales` | dbt → konsumen | Postgres (`gold`) | skema, PK, FK, `revenue >= 0` |
| `gold_daily_sales`, `gold_monthly_sales`, `gold_yearly_sales`, `gold_top_products`, `gold_country_summary`, `gold_customer_summary`, dst. | dbt → API BI | Postgres (`gold`) | skema, PK, SLA freshness, aturan kualitas |
| `gold_dim_retail_calendar` | dbt → API BI | Postgres (`gold`) | skema, aturan 52/53 minggu |
| `bronze_sales_raw` | berkas bronze → Postgres | Postgres (`bronze`) | 8 kolom sumber teks, `(ingest_date, source_row_number)` unik, `source_sha256` 64 hex; divalidasi di akhir `ingest_bronze` |
| `silver_quarantine` | clean → Postgres | Postgres (`silver`) | 8 kolom sumber teks, `reject_reason` wajib dan salah satu dari 7 alasan; divalidasi di akhir `load_silver_to_pg` |

Rename medallion (versi 3) mengubah nama kontrak, server (`schema: gold`), dan lokasi S3, jadi semua kontrak naik ke **versi 2.0.0** (breaking change).

**Cara dipakai:**
1. Kontrak ditulis **lebih dulu** (contract-first), lalu pipeline dibuat memenuhinya.
2. `datacontract-cli test` memvalidasi data aktual terhadap kontrak: terhadap Parquet silver di MinIO (sebelum load) dan terhadap tabel gold (setelah dbt).
3. Kontrak dapat diekspor ke tes dbt (`datacontract export --format dbt`), jadi definisi kolom dan tes tidak ditulis dua kali. Verifikasi kemampuan ekspor pada versi CLI yang terpasang.
4. Hasil validasi ditulis ke `ops.contract_results`; pipeline **gagal** bila kontrak dilanggar.
5. Kontrak ditampilkan di BI (halaman *Data Catalog*) lewat query GraphQL `dataContracts`.
6. Versioning kontrak (`version`, `status: active|deprecated`) dan aturan perubahan: kolom dihapus atau tipe berubah = *breaking change* dan wajib menaikkan versi mayor.

## 10. Idempotency

Menjalankan ulang run yang sama menghasilkan keadaan akhir yang identik.

- **Extract**: key bronze dari tanggal ingest; hash sama → lewati upload, hash beda → gagal (bronze immutable).
- **Clean**: path Parquet deterministik per bulan, menimpa file lama. Tidak ada nama acak/timestamp.
- **Load ke `silver.sales`**: per partisi bulan, `DELETE WHERE invoice_month = X` + `INSERT` dalam **satu transaksi**.
- **dbt**: tabel gold `table` (dibangun ulang penuh); `fact_sales` incremental `delete+insert` berbasis `invoice_month`.
- **Airflow**: task deterministik terhadap `ds`, aman di-retry dan di-backfill.
- **Tes otomatis**: jalankan pipeline 2x, assert jumlah baris dan checksum revenue tiap tabel tidak berubah.

## 11. Fiscal Year dan Retail Calendar

Dua konsep waktu yang berbeda, dengan kolom dan nama yang sengaja tidak bertabrakan:

| | Fiscal year (`dim_date`) | Retail calendar (`dim_retail_calendar`) |
|---|---|---|
| Dasar | Bulan kalender | Minggu utuh (52/53 minggu) |
| Awal tahun | Tanggal tetap dari `fiscal_settings` (`start_month` + `start_day`, default **1 April**) | Minggu Minggu terdekat awal Februari (NRF) |
| Prefix kolom | `fiscal_*` | `retail_*` |
| Dipakai untuk | Pelaporan tahunan/kuartalan, filter "FY" | Perbandingan minggu ke minggu (Comp YoY) |

### 11.1 Fiscal year (di `dim_date`)

- Konfigurasi di `dbt_project.yml` (satu objek, bukan variabel terpisah):

  ```yaml
  vars:
    fiscal_settings:
      start_month: 4   # 1-12
      start_day: 1     # 1-28 untuk aman di semua bulan
  ```

  Nilai di atas adalah default awal (1 April), bukan fakta dari dataset; dapat diganti, misalnya `{start_month: 4, start_day: 6}` untuk tahun pajak UK.
- Aturan penamaan: tahun fiskal diberi nama **tahun saat berakhir**. Dengan `{4, 1}`, **FY2011 = 2010-04-01 s/d 2011-03-31**. Dengan `{1, 1}`, FY = tahun kalender.
- Validasi konfigurasi di awal run dbt (macro `validate_fiscal_settings`): `start_month` bilangan bulat 1-12, `start_day` bilangan bulat 1-28. Nilai di luar itu menghentikan run dengan pesan jelas; 29-31 sengaja ditolak agar tidak ada tahun yang start-nya tidak valid (mis. 30 Februari) dan batas FY tetap sederhana.
- Akhir FY = hari sebelum awal FY berikutnya, jadi tahun fiskal tidak pernah tumpang tindih atau berlubang.
- Kolom: `fiscal_year`, `fiscal_quarter` (1-4), `fiscal_month` (1-12, bulan 1 = bulan awal), `fiscal_year_start_date`, `fiscal_year_end_date`, `is_partial_fiscal_year`.
- Cakupan data (2009-12-01 s/d 2011-12-09): FY2010 parsial (Des 2009 – Mar 2010), **FY2011 penuh**, FY2012 parsial (Apr – 9 Des 2011). Periode parsial ditandai dan ditampilkan jelas di dashboard.
- Penamaan tahun berbeda dengan NRF (NRF memberi nama tahun saat tahun dimulai, di sini default tahun akhir). Untuk menghindari salah baca, UI selalu menampilkan rentang tanggal di samping label tahun.
- **Tes:** `{start_month: 1, start_day: 1}` menghasilkan FY = tahun kalender; `{4, 1}` menghasilkan FY2011 = 2010-04-01..2011-03-31; `{4, 6}` menggeser batas ke 6 April; setiap tanggal tepat satu FY; batas FY kontinu tanpa celah; `start_day` 29-31 dan `start_month` di luar 1-12 ditolak; kuartal dihitung 3 bulan dari titik awal FY.

### 11.2 Retail calendar (NRF 4-5-4)

Kalender retail mengelompokkan waktu dalam minggu utuh agar periode dapat dibandingkan secara adil antar tahun. Implementasi mengikuti **NRF 4-5-4**.

**Aturan:**
- Tahun retail 52 minggu (kadang 53). Minggu dimulai **Minggu**. Tahun retail berakhir pada **Sabtu terdekat dengan 31 Januari**, dan diberi nama sesuai tahun saat dimulai (retail year 2010 = 2010-01-31 s/d 2011-01-29).
- Pola periode (bulan retail): 4-5-4 minggu per kuartal. Periode 1 = Februari.
- **Tahun 53 minggu**: minggu ke-53 ditambahkan ke periode terakhir (Januari) bila akhir tahun bergeser lebih dari 3 hari dari 31 Januari. Tahun-tahun ini tidak ada di rentang data, tetapi logikanya tetap **diimplementasi dan diuji** dengan unit test.
- Tanggal pembanding tahun lalu (`ly_date`) = tanggal − **364 hari** (hari-dalam-minggu sejajar). Pada tahun 53 minggu, geser sesuai aturan restatement NRF.

**`dim_retail_calendar` (dibuat oleh macro dbt dari date spine):**

| Kolom | Arti |
|---|---|
| `date` | tanggal kalender |
| `retail_year`, `retail_quarter`, `retail_period`, `retail_week` | posisi di kalender retail |
| `week_start_date`, `week_end_date` | batas minggu |
| `week_of_period`, `weeks_in_period` | 4 atau 5 |
| `is_53_week_year` | penanda tahun 53 minggu |
| `ly_date` | tanggal pembanding tahun lalu |
| `is_partial_period` | periode di luar rentang data penuh |

Konfigurasi (`seeds/calendar_config.csv` / var dbt): pola (4-5-4 / 4-4-5 / 5-4-4), bulan akhir tahun retail, hari awal minggu. Pola dapat diganti tanpa mengubah model.

**Pola yang didukung:** 4-5-4 (default, standar NRF), 4-4-5, dan 5-4-4. Ketiganya berjumlah **13 minggu per kuartal**, yaitu 4 kuartal × 13 = 52 minggu. Pola seperti 4-5-5 atau 5-5-4 berjumlah 14 minggu per kuartal (56 minggu setahun), jadi tidak valid dan ditolak. Ada tes pada seed: setiap pola harus terdiri dari 3 periode per kuartal dan berjumlah tepat 13 minggu. Kalender 13 periode × 4 minggu (tanpa kuartal 3 periode) sengaja tidak termasuk; bisa ditambahkan sebagai stretch bila diperlukan.

**Catatan data:** data mulai 2009-12-01 (di tengah retail year 2009) dan berakhir 2011-12-09 (di tengah retail year 2011, periode 11). Hanya **retail year 2010 yang penuh**, sehingga perbandingan YoY penuh terbatas. Periode parsial ditandai `is_partial_period` dan ditampilkan jelas di dashboard, bukan disembunyikan.

**Tes:** setiap tanggal tepat satu baris, minggu selalu 7 hari, tiap kuartal 13 minggu (14 pada tahun 53 minggu), `ly_date` selalu jatuh pada hari yang sama dalam minggu, tidak ada celah antar minggu.

### 11.3 Bulan dan tahun

Retail memakai **dua jenis bulan** dan **tiga jenis tahun**, dan semuanya sudah tersedia dari `dim_date` dan `dim_retail_calendar`:

| Granularitas | Sumber | Dipakai untuk |
|---|---|---|
| Bulan kalender | `dim_date` | laporan keuangan dan tren umum (`monthly_sales`) |
| Periode retail (4-5-4) | `dim_retail_calendar` | perbandingan adil antar tahun |
| Tahun kalender / fiscal / retail | `year_type` di `yearly_sales` | ringkasan tahunan sesuai kebutuhan pembaca |

Tabel bulanan dan tahunan tinggal `GROUP BY` atas `fact_sales` yang sudah membawa kunci tanggal. Satu catatan: `customers` (pelanggan unik) **tidak boleh dijumlahkan** antar hari atau bulan, jadi dihitung langsung dari `fact_sales`; `orders`, `units`, dan `revenue` boleh dijumlahkan. Bulan atau tahun parsial (Des 2011, FY2010, FY2012, dst.) ditandai `is_partial`.

### 11.4 Dipakai di

`daily_sales` (membawa kolom `fiscal_*` dan `retail_*`), `top_products` (per periode retail dan per fiscal year), filter dan sumbu dashboard (FY, kuartal fiskal, minggu/periode retail), serta metrik **Comp YoY** antar minggu retail yang sejajar. Ringkasan per fiscal year dihitung dari `fiscal_year`, bukan dari `retail_year`.

## 12. Data quality dan rekonsiliasi

Setiap cek ditulis ke `ops.dq_results` (run_id, check_name, status, expected, actual).

| Cek | Rumus |
|---|---|
| Baris (`rows`) | `bronze_rows = silver_rows + quarantine_rows` |
| Quantity (`quantity`) | `SUM(qty)` bronze = silver + quarantine |
| Revenue (`revenue`) | `SUM(qty*price)` bronze = silver + quarantine |
| Bronze berkas → DB (`bronze_lake_to_db_rows`) | baris CSV bronze `ingest_date` itu = baris `bronze.sales_raw` `ingest_date` itu |
| Quarantine berkas → DB (`quarantine_lake_to_db_rows`) | baris Parquet `quarantine/` = baris `silver.quarantine` |
| Bronze = silver + quarantine di DB (`bronze_to_silver_db_rows`) | baris `bronze.sales_raw` (`ingest_date` run) = `silver.sales` + `silver.quarantine` |
| Lake → DB (`silver_lake_to_db_*`) | `SUM(revenue)` Parquet silver = `SUM(quantity*price)` di `silver.sales` |
| Silver → fact (`silver_to_fact_*`) | `SUM(line_revenue)` `silver.stg_sales` = `SUM(revenue)` `gold.fact_sales` |
| Gold (`gold_*_revenue`) | `SUM(daily_sales.revenue)` = `monthly_sales` = `country_summary` = `customer_summary` = `fact_sales` |
| Tahunan | untuk tiap `year_type`, `SUM(yearly_sales.revenue)` = `SUM(monthly_sales.revenue)` = `fact_sales` (jumlah `orders` dan `units` juga cocok; `customers` tidak dijumlahkan) |
| Kalender | semua tanggal transaksi punya padanan di `dim_retail_calendar` |

Cek dijalankan lewat tes singular dbt dan skrip Python (`quality.py`). Hasil dbt (`run_results.json`) dan hasil kontrak ODCS dikumpulkan ke `ops`. Status run `FAILED` bila ada rekonsiliasi atau kontrak gagal.

## 13. BI sendiri: Go GraphQL + React

### 13.1 API (Go)

- `gqlgen` (schema-first), `pgx` pool, `sqlc` untuk query bertipe aman. Terhubung memakai **role Postgres read-only** yang hanya boleh `SELECT` pada schema `gold` dan `ops` (silver tidak terbaca).
- Dataloader untuk mencegah N+1; paginasi cursor pada daftar besar (`customerSummary`).
- Batas keamanan: query depth/complexity limit, timeout, CORS terkonfigurasi, tanpa mutation pada data bisnis.
- Cache hasil agregat dengan TTL singkat (in-memory) karena gold hanya berubah saat pipeline jalan.

**Sketsa skema GraphQL:**

```graphql
enum TimeGrain { DAY WEEK_RETAIL PERIOD_RETAIL MONTH QUARTER FISCAL_QUARTER YEAR FISCAL_YEAR RETAIL_YEAR }

input SalesFilter { from: Date, to: Date, countries: [String!], fiscalYear: Int, retailYear: Int }

type Query {
  kpis(filter: SalesFilter): Kpis!
  salesTrend(filter: SalesFilter, grain: TimeGrain!, compareLastYear: Boolean = false): [TrendPoint!]!
  topProducts(filter: SalesFilter, first: Int = 10): [ProductStat!]!
  countrySummary(filter: SalesFilter): [CountryStat!]!
  customers(first: Int = 20, after: String, orderBy: CustomerOrder): CustomerConnection!
  retailCalendar(retailYear: Int!): [RetailPeriod!]!
  fiscalYears: [FiscalYear!]!
  pipelineRuns(last: Int = 10): [PipelineRun!]!
  dataQuality(runId: ID): [DqResult!]!
  dataContracts: [DataContract!]!
}
```

`TrendPoint` memuat `revenue`, `orders`, `units`, `lastYearRevenue`, `yoyPct`, `isPartial`.

### 13.2 Frontend (React + TypeScript)

- Vite, TanStack React Query + `graphql-request` (bukan Apollo/urql), **GraphQL Code Generator** (tipe dari skema), ECharts/Recharts, router sederhana.
- **Halaman:**
  1. *Overview*: KPI (revenue, order, pelanggan, AOV), tren penjualan dengan toggle grain (hari / minggu retail / periode retail) dan overlay tahun lalu.
  2. *Produk*: 10 produk terlaris, filter periode fiskal.
  3. *Negara*: revenue per negara.
  4. *Pelanggan*: tabel top pelanggan dengan paginasi (stretch: segmen RFM).
  5. *Calendar*: tampilan kalender retail 4-5-4 dan perbandingan minggu sejajar.
  6. *Pipeline & Data Quality*: run terakhir, hasil rekonsiliasi, status kontrak.
  7. *Data Catalog*: daftar kontrak ODCS (skema, owner, SLA, versi).
- Periode parsial diberi penanda visual. Mobile-friendly cukup, bukan prioritas.

### 13.3 Tes BI

`go test` dengan Postgres testcontainers dan data seed kecil, uji resolver KPI dan YoY; Vitest untuk komponen kunci; (stretch) Playwright untuk satu alur end-to-end.

### 13.4 Konektor MCP dan ChatGPT

Konektor MCP read-only (`api/cmd/mcp`, `api/internal/mcp`) membungkus API GraphQL sebagai **25 tool**, termasuk `search`
dan `fetch` dalam bentuk yang diharapkan konektor ChatGPT (`{"results":[{id,title,url}]}` dan `{id,title,text,url,metadata}`).
Detail dan bukti di `docs/mcp.md`.

**ChatGPT (developer mode)** hanya menjangkau URL HTTPS publik. Keputusan pemilik: **tunnel tanpa auth, khusus demo**.
`make mcp-tunnel` menjalankan server MCP dengan `MCP_AUTH=none` di loopback, path rahasia `MCP_PATH=/mcp/<48 hex acak>`,
dan `cloudflared` quick tunnel (`--http-host-header localhost`, sehingga proteksi DNS-rebinding SDK tetap aktif), lalu
mencetak URL sekali. Di ChatGPT: Settings → Apps & Connectors → Developer mode → Create, Authentication = No authentication.

Aturan keamanan: path rahasia adalah satu-satunya penghalang, tidak pernah dicetak ke log, dan path lain dijawab 404 yang
sama; `MCP_AUTH=none` tetap ditolak di host non-loopback; Origin selain `https://chatgpt.com` (dan `MCP_ALLOWED_ORIGINS`)
ditolak 403; hanya data agregat (tanpa Customer ID). Tunnel dimatikan setelah demo. OAuth di luar lingkup versi 3.

## 14. Orkestrasi (Airflow)

```
ingest_bronze >> build_silver >> validate_silver >> publish_silver >> load_silver_to_pg
  >> build_gold >> score_customers >> validate_gold >> reconcile >> publish_gold >> notify_run
```

- `@daily`, `retries=2`, `retry_delay=5m`, `on_failure_callback`.
- `build_gold` = `dbt build` (run + test). Tiap task menulis ke `ops.pipeline_run_log`.
- Dataset statis: DAG diparameterisasi per bulan (`ds`) untuk mensimulasikan ingest inkremental, atau full refresh idempotent.

### 14.1 Alerting (Discord)

**Pilihan:** satu **Discord incoming webhook** (Server Settings → Integrations → Webhooks). Satu URL rahasia, satu HTTP POST,
gratis, tanpa bot atau OAuth. Dikirim lewat `httpx` langsung, tanpa provider Airflow, supaya modulnya juga dipakai di luar
Airflow (`make run`). Telegram dan Slack dihapus.

```
pipeline/src/retail_pipeline/notifier.py
  send(level, run_id, kind, alert)   # ALERT_CHANNEL = discord | none
  └─ DiscordNotifier                 # POST {DISCORD_WEBHOOK_URL}?wait=true, satu embed per alert
```

**Bentuk pesan:** satu embed. Judul `[LEVEL] <ringkasan>`; warna INFO hijau `#2ECC71`, WARN kuning `#F1C40F`, ERROR merah
`#E74C3C`; field `run_id` lalu angka agregat; footer `online_retail`; `allowed_mentions` kosong (tidak pernah me-mention).
Teks dipotong sesuai batas Discord (judul 256, deskripsi 4096, field 1024, maks 25 field, total 6000).

**Kapan alert dikirim:**

| Peristiwa | Level | Isi |
|---|---|---|
| Task gagal setelah semua retry habis | ERROR (merah) | task, `ds`, **Penyebab** (pesan spesifik), **Arti**, **Dampak** ke data hidup, **Tindakan** yang disarankan, tautan log Airflow |
| Kontrak ODCS dilanggar | ERROR (merah) | kontrak yang gagal beserta nama aturan/cek yang gagal (dari `ops.contract_results`) |
| Rekonsiliasi tidak cocok | ERROR (merah) | cek yang gagal, `expected` / `actual` / selisih |
| Run sukses | INFO (hijau) | baris bronze / silver / quarantine, total revenue gold, durasi, **kenapa sukses** (kontrak lulus, cek rekonsiliasi PASS, tes dbt) dan baris quarantine per alasan |
| Run melewati batas durasi (SLA miss) | WARN (kuning) | task yang lambat |

**Aturan desain:**
- Dipanggil dari `on_failure_callback`/`sla_miss_callback` Airflow dan dari `run_all`. ERROR dikirim **sekali per run** (dedupe `run_id` + kind di `ops.alert_log`), bukan satu pesan per retry; bila `ops.alert_log` tak terbaca, alert tetap dikirim (fail-open).
- Pengiriman tidak boleh menjatuhkan pipeline: timeout 5 detik, `send()` tidak pernah melempar. HTTP 429 dicoba ulang sekali bila `retry_after` <= 2 detik; selain itu FAILED dan dicatat.
- Pesan tidak memuat data pelanggan (Customer ID, nilai baris); hanya angka agregat dan nama task/cek/kontrak.
- Alert harus bisa dipahami tanpa membuka log: arti, dampak, dan tindakan per tahap ada di `notifier.FAILURE_GUIDE` (tes menjaga tiap tahap `run.STAGES` punya entri); kesalahan buatan kita sendiri (mis. bronze immutable, dbt gagal dengan nama model/tes) dilempar sebagai `StageFailed` agar penyebabnya terbawa, exception lain tetap hanya nama kelasnya.
- URL webhook memuat token: hanya di `.env` / Airflow Connection sebagai `DISCORD_WEBHOOK_URL`, tidak pernah ditulis ke log (logging httpx dinaikkan ke WARNING, galat HTTP hanya nama kelasnya).
- Setiap percobaan dicatat ke `ops.alert_log` (waktu, level, run_id, kind, kanal, status `SENT`/`FAILED`/`SKIPPED`/`DEDUPED`).

**Tes:**

| Jenis | Berkas / perintah | Isi |
|---|---|---|
| White-box (offline, `make test`) | `pipeline/tests/test_notifier.py` | `httpx.MockTransport`: URL `?wait=true`, struktur embed dan warna per level, field ringkasan sukses, cek rekonsiliasi di deskripsi, 200/204 = SENT, 4xx/5xx/timeout = FAILED tanpa melempar, 429 dicoba ulang sekali (body `retry_after` atau header `Retry-After`), batas panjang Discord, dedupe, fail-open, `telegram`/`slack` lama ditolak, URL/token tidak pernah di log, tanpa Customer ID |
| Black-box (webhook sungguhan, opt-in) | `pipeline/tests/test_discord_blackbox.py`, `make test-discord` (marker `discord`, butuh `DISCORD_WEBHOOK_URL`) | Lewat antarmuka publik (`run.run_all`, `notifier.send`), lalu pesan dibaca balik dari Discord (`GET webhook/messages/<id>`): (1) run sukses → hijau, (2) tahap gagal → merah, (3) kontrak silver dilanggar → merah, (4) rekonsiliasi tidak cocok → merah dengan selisih, (5) SLA terlewati → kuning, (6) webhook bertoken salah → FAILED tanpa melempar, (7) ERROR kedua di-dedupe. Judul diberi prefiks `[TEST] ` |

### 14.2 Write-audit-publish (silver dan gold)

**Masalah yang diselesaikan.** Sebelumnya gerbang `validate_gold` dan `reconcile` berjalan *sesudah* dbt menimpa `gold`,
dan Parquet silver di MinIO ditimpa *sebelum* `validate_silver`. Run yang gagal di gerbang itu bisa meninggalkan data yang
belum lulus pemeriksaan di tempat yang dibaca pengguna.

**Pola.** *Write* ke staging, *audit* staging dengan gerbang yang sama, *publish* ke lokasi hidup hanya bila semua lulus.

| Tier | Write (staging) | Audit | Publish | Gagal |
|---|---|---|---|---|
| Bronze | (tidak perlu: bronze adalah sumber apa adanya, immutable, hanya dicek integritasnya) | | | |
| Silver | `build_silver` menulis `silver_next/sales/` dan `quarantine_next/sales/` (dikosongkan dulu tiap run) | `validate_silver`: kontrak `silver_sales` terhadap Parquet staging; rekonsiliasi bronze = silver + quarantine di `build_silver` | `publish_silver`: salin staging ke `silver/sales/` dan `quarantine/sales/`, hapus bulan hidup yang tidak ada di staging, verifikasi jumlah dan ukuran objek, lalu hapus staging | lake hidup dan `silver.sales` tetap data terakhir yang lulus; staging tersisa untuk diperiksa |
| Gold | `build_gold`: dbt membangun seluruh gold ke schema **`gold_next`** (dibuat ulang tiap run, `--full-refresh`); `score_customers` menulis keluaran ML ke `gold_next` | `validate_gold` (24 kontrak) dan `reconcile` (18 cek) terhadap `gold_next` | `publish_gold`: satu transaksi Postgres: grant baca `bi_readonly` pada `gold_next`, `gold` -> `gold_prev`, `gold_next` -> `gold`, hapus `gold_prev` | `gold` tidak berubah; `gold_next` tersisa untuk diperiksa sampai run berikutnya |

**Aturan dan konsekuensi.**
- Swap schema bersifat atomik: pembaca melihat gold lama atau gold baru, tidak pernah setengah jadi. Grant `bi_readonly` diberikan
  di transaksi yang sama, karena hak akses terikat ke schema (OID), bukan namanya.
- `silver.sales` (Postgres) dimuat dari silver yang sudah dipublikasikan, jadi ikut terlindungi. View dbt `silver.stg_sales` dan seed
  tetap dibangun langsung di `silver` (isinya ditentukan kode, bukan data run).
- API memilih model churn/klaster yang skornya **ada di gold yang dipublikasikan** (bukan run terbaru di `ops.model_runs`), sehingga
  run gagal sesudah `score_customers` tidak mengosongkan kartu churn/klaster.
- `make dbt-build` (manual, alat pengembangan) tetap membangun langsung ke `gold`; jalur produksi (DAG dan `make run`) selalu lewat
  `gold_next`.
- Bukti wajib: run yang sengaja digagalkan di `reconcile` meninggalkan `gold` identik (checksum) dan dashboard tetap menampilkan
  angka lama; run sukses berikutnya mempublikasikan dan menghapus staging.

### 14.3 Batas kegagalan (tidak ada loop atau task menggantung)

Retry sudah terbatas (2 kali), `max_active_runs=1`, `catchup=False`, dan alert ERROR dikirim sekali per run. Tambahan:

| Batas | Nilai | Alasan |
|---|---|---|
| `execution_timeout` per task | 30 menit (run normal sekitar 2 menit) | task yang menggantung (mis. lock database) dihentikan dan dilaporkan gagal, bukan menunggu selamanya |
| `dagrun_timeout` | 2 jam | satu DAG run tidak pernah berjalan tanpa batas |
| `retries=0` untuk gerbang `validate_silver`, `validate_gold`, `reconcile` | | kegagalan gerbang deterministik; retry hanya membuang waktu. Task lain tetap 2 retry untuk masalah sementara |
| `max_consecutive_failed_dag_runs` | 3 | sesudah 3 run gagal berturut-turut Airflow menjeda DAG sampai diperbaiki dan dinyalakan lagi, jadi kegagalan yang sama tidak berulang tiap hari |
| timeout subprocess dbt (juga di `make run`) | 20 menit | jalur tanpa Airflow juga tidak bisa menggantung |

### 14.4 Simulasi kegagalan dengan alert Discord sungguhan (`make simulate`)

Uji black-box seluruh pipeline dengan data yang sengaja dirusak, tanpa menyentuh data asli.

- **Sandbox terisolasi**: bucket `retail-lake-sim` dan database `retail_sim` (override `MINIO_BUCKET`, `POSTGRES_DB`, `POSTGRES_DSN`);
  judul Discord berawalan `[SIM] `. Berkas sumber asli dan bronze asli tidak pernah diubah. Sandbox direset di awal tiap simulasi.
- **Skenario** (CSV dibangkitkan dari CSV asli + baris sisipan, di `data/sim/`, tidak di-commit):

| Skenario | Isi | Hasil yang diharapkan | Discord |
|---|---|---|---|
| `baseline` | CSV asli | SUCCESS, 1067371 = 776579 + 290792 | hijau |
| `dirty_rows` | + baris batal, qty negatif, tanpa Customer ID, duplikat, tanggal tak terbaca, harga 0, kode non-produk | SUCCESS; quarantine naik tepat sejumlah sisipan per alasan | hijau |
| `out_of_range` | + baris valid bertanggal 2013 | `validate_silver` gagal (`invoice_ts_in_coverage`); silver dan gold hidup tidak berubah | merah |
| `changed_file` | CSV berbeda untuk `ingest_date` yang sudah dimuat | `ingest_bronze` gagal (bronze immutable) | merah |
| `gold_sabotage` | `gold_next` dirusak +£1 sebelum `reconcile` (white-box) | `reconcile` gagal; gold hidup tidak berubah | merah |

- **Verifikasi otomatis per skenario**: status run dan tahap yang gagal, angka quarantine per alasan, checksum gold dan jumlah
  `silver.sales` sebelum/sesudah (harus sama bila gagal), dan pesan Discord dibaca balik (judul dan warna). Laporan akhir
  PASS/FAIL per skenario; exit code bukan nol bila ada yang tidak sesuai harapan.
- Unit test (white-box) menjaga pembangkit skenario: CSV asli tidak berubah, jumlah baris sisipan per alasan tepat.
- **Urutan eksekusi** (tiap skenario memakai keadaan sandbox dari skenario sebelumnya): `baseline` (2011-12-09) ->
  `changed_file` (2011-12-09, CSV lain) -> `gold_sabotage` (2011-12-09) -> `dirty_rows` (2011-12-10) -> `out_of_range`
  (2011-12-11). `out_of_range` sengaja terakhir: bronze tanggal itu tetap tersimpan (bronze immutable, bukan gerbang),
  sehingga run sesudahnya untuk tanggal lebih lama gagal di tes rekonsiliasi bronze.
- **Implementasi**: `pipeline/src/retail_pipeline/simulate.py` (pembangkit, pagar sandbox yang menolak database bukan
  `*_sim` atau bucket bukan `*-sim`, runner, laporan `data/sim/report.json`), `make simulate` (menyiapkan sandbox lewat
  `make sim-up`, mereset, `db-init` ke sandbox, lalu menjalankan skenario), tes `pipeline/tests/test_simulate.py`.

### 14.5 Grafik bukti model ML (halaman Pelanggan)

Angka metrik saja (AUC, presisi, recall) sulit dipercaya saat presentasi; grafik memperlihatkan dari mana angka itu datang.
Semua dihitung `score_customers` pada data UJI (model latih-saja) dan disimpan sebagai agregat di `ops.model_runs.metrics`
(tanpa tabel atau kontrak baru, tanpa Customer ID; ukurannya tetap, tidak per pelanggan):

| Model | Grafik | Kunci `metrics` | Yang dibuktikan |
|---|---|---|---|
| churn | Kurva ROC + diagonal acak | `roc` (TPR pada 51 titik FPR tetap) | AUC 0,80 jauh di atas menebak acak |
| churn | Matriks kebingungan pada ambang | `confusion` (tp, fp, tn, fn) | asal presisi dan recall |
| churn | Kalibrasi (10 bin) | `calibration` (lower, upper, predicted, actual, count) | probabilitas bisa dibaca sebagai peluang |
| churn | Bobot fitur | `feature_weights` (koefisien regresi logistik, fitur log1p terstandar) | apa yang mendorong churn |
| klaster | Silhouette per k | `silhouette_by_k` | kenapa k = 4 dipilih |
| klaster | Porsi pelanggan vs porsi revenue | (dari `gold.customer_cluster_summary`) | klaster kecil bernilai besar |

API: field `roc`, `confusion`, `calibration`, `featureWeights` di `ChurnOverview` dan `silhouetteByK` di `CustomerClusters`
(run lama tanpa kunci itu: daftar kosong / null, UI menampilkan pesan "jalankan pipeline lagi").

## 15. Roadmap

| Fase | Pekerjaan | Kriteria selesai |
|---|---|---|
| 0 | Setup repo, `uv`, Docker Compose (MinIO, Postgres), `.env.example` | `make up` jalan, bucket terbuat |
| 1 | Konversi xlsx → CSV (sekali), lalu extract ke `bronze/` | CSV + hash CSV dan zip asli di MinIO; jumlah baris CSV = jumlah baris dua sheet xlsx |
| 2 | Clean → `silver/` + `quarantine/` | `bronze = silver + quarantine` (baris dan nilai) |
| 3 | Kontrak ODCS `silver_sales` + validasi | `datacontract test` lulus terhadap Parquet |
| 4 | Load ke `silver.sales` + tabel `ops` | Idempotent per partisi bulan |
| 5 | dbt: silver (`stg_sales`), dimensi dan fact gold | `dbt build` hijau, FK teruji |
| 6 | Fiscal year di `dim_date` + retail calendar (macro, tes, unit test 53 minggu) | Semua tes kalender dan fiscal year lulus |
| 7 | dbt gold (6 tabel analitik: harian, bulanan, tahunan, produk, negara, pelanggan) + kontrak gold | Total antar tabel cocok, kontrak lulus |
| 8 | DQ dan rekonsiliasi lengkap, tes idempotency 2x run | Hasil di `ops.dq_results` |
| 9 | Airflow DAG end-to-end + alerting Discord | DAG hijau, retry teruji; tes white-box lulus di `make test`; `make test-discord` mengirim pesan sukses, gagal, dan peringatan ke kanal Discord sungguhan |
| 10 | API Go GraphQL | Query KPI, tren, produk, negara jalan, tes lulus |
| 11 | Frontend React: Overview, Produk, Negara | Dashboard utama terhubung ke API |
| 12 | Halaman Calendar, Pipeline/DQ, Data Catalog | Seluruh halaman selesai |
| 13 | Dokumentasi: README, diagram, data dictionary, catatan masalah, `dbt docs` | Orang lain bisa menjalankan dari nol |

**Stretch:** Snowflake sebagai target kedua, dbt via Cosmos, ekspor gold ke MinIO `gold/` (Parquet), OAuth untuk konektor MCP, CI (GitHub Actions: lint, `dbt build`, `go test`, `vitest`), Playwright.

**Perubahan setelah fase 12 (2026-11-25):** segmentasi RFM keluar dari stretch menjadi bagian BI irisan 2 (Overview v4, desain pemilik), dengan model dbt `customer_rfm`, kontrak ODCS, dan query `rfmSegments`, `countrySummary`, `topProducts`.

**Perubahan setelah fase 12 (2026-11-27):** BI irisan 3 = halaman Insight (prakiraan sisa tahun, jembatan pertumbuhan YoY, transisi segmen RFM antar kuartal); model dbt `weekly_sales` dan `customer_rfm_quarterly`; desain di `docs/superpowers/specs/2026-11-27-bi-insight-design.md`.

**Perubahan setelah fase 12 (2026-11-28):** halaman *Negara* (`/countries`, item 3 daftar halaman 13.2) dibuat sebagai portofolio per negara: sorotan, revenue per benua, klaster negara (K-Means di web, deskriptif), tabel perbandingan, dan profil satu negara. Dimensi baru: seed dbt `country_continent` dan kolom `dim_country.continent`; API `CountryStat.continent`. Semua nilai uang dalam GBP (£, mata uang sumber UCI), tanpa konversi kurs.

**Perubahan setelah fase 12 (2026-11-29):** konektor MCP read-only (BYOK) yang membungkus API GraphQL BI sebagai 17 tool, resource glossary, dan prompt (`api/cmd/mcp`, `api/internal/mcp`, port 28091, transport HTTP dengan bearer token atau stdio). Tanpa mart baru, tanpa kunci LLM di sisi kita. Desain di `docs/superpowers/specs/2026-11-29-mcp-connector-design.md`, cara pakai dan bukti di `docs/mcp.md`.

**Perubahan setelah fase 12 (2026-11-30):** konektor MCP bertambah dari 17 ke 21 tool (`get_new_customers`, `compare_periods`, `get_country_retention`, `get_rejects_by_reason`) beserta perluasan `get_top_products`/`get_top_countries`/`get_data_coverage`. Mart dbt baru `customer_first_country`, `customer_acquisition_monthly`, `country_retention`, `country_rfm_segments` (dengan kontrak ODCS), tabel `ops.reject_reasons` (`sql/006_reject_reasons.sql`), dan query API `newCustomers`, `countryRetention`, `rejectReasons`, `productComparison`. Desain di `docs/superpowers/specs/2026-11-30-mcp-analytics-tools-design.md`, bukti di `docs/mcp.md` (Bukti 6).

**Perubahan setelah fase 12 (2026-11-30):** navigasi web menjadi bertingkat (kerangka, tanpa halaman baru): navbar memuat kelompok Dashboard (tab Overview, Analytics), Jelajahi (Negara), Data (Pipeline & DQ), dan Docs; tab tetap rute sendiri. Disiapkan untuk halaman Produk, Pelanggan, Kalender, dan Katalog Data (irisan berikutnya, masing-masing dengan rancangan sendiri; Pelanggan, klaster pelanggan, dan model churn belum ada di PLAN asli dan perlu rancangan lebih dulu). Desain di `docs/superpowers/specs/2026-11-30-navigasi-bertingkat-design.md`.

**Perubahan setelah fase 12 (2026-11-30, lanjutan):** halaman Produk (`/products`) dibuat di kelompok Jelajahi (item 2 daftar halaman 13.2 asli): daftar produk teratas dengan urutan dari server, filter tanggal dan negara, penanda pembelian massal, dan detail produk yang sering dibeli bersama. Tanpa mart atau query API baru di sisi Go; hanya dokumen GraphQL `ProductsPage` di web.

**Perubahan setelah fase 12 (2026-11-30, halaman lanjutan):** halaman Kalender (`/calendar`) dan Katalog Data (`/catalog`) di kelompok Data (fase 12 asli), serta halaman Pelanggan v1 (`/customers`, kelompok Jelajahi) di atas API yang sudah ada. Katalog Data dibangkitkan dari kontrak ODCS dan schema.yml dbt. Klaster pelanggan dan model churn BELUM dibuat dan memerlukan perubahan PLAN tersendiri (mart baru, tahap Python, query API, kontrak ODCS). Rancangan: `docs/superpowers/specs/2026-11-30-halaman-lanjutan-design.md`.

**Perubahan setelah fase 12 (2026-11-30, klaster pelanggan dan model churn; dikerjakan sebelum kodenya):** tahap pipeline baru `score_customers` (Python, scikit-learn, seed tetap) berjalan sesudah `build_gold` dan sebelum `validate_gold`. Mart dbt baru `customer_churn_features` (fitur potret akhir bulan dan label churn 90 hari tanpa kebocoran masa depan; tes `recon_churn_features` wajib lulus). Keluaran: `marts.customer_churn_score` (probabilitas dan pita risiko per pelanggan; hanya agregat yang keluar lewat API), `marts.customer_cluster_summary` (K-Means atas recency/orders/revenue log-terstandar, k 3-6 dipilih silhouette), dan metrik di `ops.model_runs` (`sql/007_model_runs.sql`). Model churn regresi logistik dengan pemisahan menurut waktu (uji = 3 potret berlabel terakhir; potret latih dibuang bila jendela labelnya menyentuh periode uji); metrik (AUC, presisi, recall, base rate) ditampilkan apa adanya. Kontrak ODCS: `mart_customer_churn_features`, `mart_customer_churn_score`, `mart_customer_cluster_summary`. API: query `churnOverview` dan `customerClusters`; web: dua bagian di halaman Pelanggan. Keputusan "dilatih, bukan skor aturan" diambil controller (usulan; belum dijawab pemilik). Rancangan: `docs/superpowers/specs/2026-11-30-halaman-lanjutan-design.md` (Irisan B).

**Perubahan versi 3, lanjutan (2026-12-12, sore):** batas kegagalan DAG (bagian 14.3) dan simulasi kegagalan `make simulate` dengan alert Discord sungguhan di sandbox terisolasi (bagian 14.4).

**Perubahan versi 3, lanjutan (2026-12-12):** write-audit-publish untuk silver dan gold (bagian 14.2): task baru `publish_silver` dan `publish_gold` (DAG 11 task), staging `silver_next/`/`quarantine_next/` dan schema `gold_next`; API memilih run model yang skornya ada di gold yang dipublikasikan.

**Perubahan versi 3, lanjutan (2026-12-11):** tabel `bronze.sales_raw` dan `silver.quarantine` (DDL `sql/009_bronze_quarantine.sql`), kontrak `bronze_sales_raw` dan `silver_quarantine`, tiga cek rekonsiliasi baru (`bronze_lake_to_db_rows`, `quarantine_lake_to_db_rows`, `bronze_to_silver_db_rows`), source dbt `bronze`/`silver.quarantine` dengan tes singular `recon_bronze_to_silver`. Tanpa task DAG baru: dimuat di `ingest_bronze` dan `load_silver_to_pg`. `bi_readonly` tetap hanya `gold` dan `ops`.

**Perubahan versi 3 (2026-12-10):** medallion bronze/silver/gold (rename penuh + migrasi `make migrate-medallion`), alert Discord dengan tes white-box/black-box (`make test-discord`), dan konektor MCP untuk ChatGPT (`make mcp-tunnel`, tool `search`/`fetch`, 25 tool). Lihat ringkasan Versi 3 di atas.

**Urutan prioritas bila waktu mepet (MVP):** fase 0–9 adalah inti pipeline dan wajib. BI buatan sendiri (fase 10–12) adalah bagian paling besar; bila terlambat, kecilkan ke satu halaman Overview + satu halaman Pipeline/DQ dan pertahankan kualitas pipeline.

## 16. Risiko

| Risiko | Mitigasi |
|---|---|
| Lingkup membesar (dbt + ODCS + BI custom + kalender) | Kerjakan berurutan sesuai fase; MVP didefinisikan di atas |
| Konversi xlsx → CSV mengubah nilai (tipe tebakan, hilang nol di depan, format tanggal) | Baca semua kolom sebagai teks, cek jumlah baris dan total `Quantity` CSV vs xlsx setelah konversi |
| Duplikat StockCode dari casing/whitespace | Normalisasi sebelum dedup dan agregasi |
| Satu baris kena beberapa aturan → hitungan ganda | Aturan berurutan, satu `reject_reason` per baris |
| Float pada revenue | `NUMERIC(14,2)`, pembulatan konsisten |
| Logika 53 minggu/restatement NRF keliru | Unit test dengan tahun-tahun 53 minggu yang diketahui; dokumentasikan aturan yang dipilih |
| Data hanya ±2 tahun, YoY penuh terbatas | Tandai periode parsial; jelaskan di dashboard dan README |
| Spec/CLI ODCS berubah antar versi | Kunci versi `datacontract-cli`, catat versi spec di tiap kontrak |
| Query BI lambat pada 1 juta baris | Dashboard membaca dari tabel agregat gold, bukan fact; indeks; cache TTL |
| Rename medallion memutus data/histori lama | Migrasi idempotent (`sql/000_medallion_migration.sql` + salin MinIO terverifikasi SHA-256) sebelum `make run`; histori `ops` ikut diganti |
| URL tunnel ChatGPT bocor (tanpa auth) | Path rahasia 48 hex per sesi, tidak di log; tunnel hanya selama demo; data agregat saja |
| Webhook Discord bocor atau kena rate limit | URL hanya di `.env`; tidak di log; 429 dicoba ulang sekali; kegagalan kirim tidak menjatuhkan pipeline |
| Airflow berat di laptop | `LocalExecutor`; fallback `make run` + cron |

## 17. Keputusan yang masih terbuka

1. **Customer ID kosong**: dibuang ke `quarantine/` (sesuai brief) atau dimasukkan sebagai `customer_id = -1`? Rekomendasi: ikuti brief (buang) dan laporkan revenue guest di rekonsiliasi.
2. **Invoice pembatalan (`C`)**: hanya dibuang, atau juga jadi KPI retur di BI? Rekomendasi: dibuang dari gold, tampilkan jumlahnya sebagai KPI terpisah dari `quarantine/`.
3. **StockCode non-produk**: dibuang atau dipertahankan? Rekomendasi: dibuang (`non_product_code`).
4. **Retail calendar**: NRF 4-5-4 dengan akhir tahun Sabtu terdekat 31 Januari (rekomendasi, standar industri), atau akhir tahun lain karena retailer ini di UK? Rekomendasi: NRF 4-5-4, pola dibuat configurable.
5. **Chart library**: ECharts (kaya fitur) atau Recharts (lebih sederhana)? Rekomendasi: ECharts.
6. **Klien GraphQL**: Apollo Client atau urql? Keputusan: React Query + `graphql-request` (tanpa cache normalisasi).
7. **Kanal alert**: diputuskan (versi 3): **Discord webhook** saja; Telegram dan Slack dihapus.
8. **Nilai `fiscal_settings`** (`start_month`, `start_day`): default sementara 1 April (gaya UK, retailer dalam data berbasis di UK), tahun diberi nama sesuai tahun berakhir. Dataset tidak mencantumkan kalender fiskal perusahaan, jadi ini asumsi yang dicatat di README. Diubah lewat `fiscal_settings` tanpa mengubah model.
9. **Auth konektor MCP untuk ChatGPT**: diputuskan (versi 3): tunnel tanpa auth dengan path rahasia, khusus demo. OAuth 2.1 tetap terbuka bila konektor dipakai di luar demo.

## 18. Definition of Done

- [ ] `make up && make run` menjalankan seluruh pipeline dari nol.
- [ ] Bronze, silver, dan quarantine terisi di MinIO; schema `silver` dan `gold` terisi di PostgreSQL.
- [ ] dbt membangun star schema dan tabel analitik gold di PostgreSQL; `dbt build` hijau.
- [ ] Kontrak ODCS ada untuk silver dan semua tabel gold, divalidasi otomatis, hasil tercatat di `ops.contract_results`.
- [ ] `dim_date` memuat fiscal year (dari `fiscal_settings`) dan `dim_retail_calendar` benar (tes lolos, termasuk 53 minggu); keduanya dipakai di gold dan BI.
- [ ] Pipeline 2x run menghasilkan data identik (tes otomatis).
- [ ] Rekonsiliasi baris dan nilai lulus dan tercatat di `ops.dq_results`.
- [ ] DAG Airflow hijau end-to-end.
- [ ] Alert Discord terkirim untuk kegagalan, peringatan, dan ringkasan sukses (`make test-discord` lulus pada webhook sungguhan); URL webhook tidak ada di repo.
- [ ] Konektor MCP bisa dihubungkan dari ChatGPT lewat `make mcp-tunnel` (25 tool, termasuk `search`/`fetch`).
- [ ] API Go GraphQL dan frontend React berjalan, minimal halaman Overview dan Pipeline/DQ.
- [ ] README, diagram arsitektur, data dictionary, `dbt docs`, dan catatan masalah selesai.
