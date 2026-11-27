# PLAN — Data Platform Penjualan Ritel Online

Capstone Advanced Data Engineering. Dataset: UCI **Online Retail II** (±1,06 juta baris, Des 2009 – Des 2011).
Referensi arsitektur awal: [sejal2117/online-retail-ii-pipeline](https://github.com/sejal2117/online-retail-ii-pipeline) (Python ETL → Snowflake star schema → Power BI + Airflow).

**Versi 2.** Perubahan dari versi 1:
- **dbt** untuk transformasi di warehouse (staging → marts, tes, dokumentasi, lineage).
- **ODCS (Open Data Contract Standard)** untuk kontrak data di batas antar-layer.
- **BI buatan sendiri**: API **Go + GraphQL**, frontend **React**.
- **Retail Calendar (4-5-4, NRF)** sebagai dimensi waktu dan metrik pembanding (YoY per minggu retail).

## 1. Tujuan

1. Menyimpan data sumber apa adanya di zona **raw** (MinIO), dalam format **CSV** hasil konversi sekali dari xlsx UCI.
2. Membersihkan data lalu menyimpannya sebagai **Parquet per bulan** di zona **processed**.
3. Memuat processed ke PostgreSQL, lalu membangun tabel **curated** (penjualan harian, produk terlaris, ringkasan per negara dan per pelanggan) dengan **dbt**.
4. Mendefinisikan **kontrak data ODCS** dan memvalidasinya otomatis.
5. Pipeline **idempotent**: aman dijalankan ulang.
6. **Cek kualitas** dan **rekonsiliasi** total sumber vs hasil di setiap tahap.
7. **Fiscal year** berbasis tanggal awal (`fiscal_settings`: `start_month` + `start_day`, default 1 April) dan **retail calendar** NRF 4-5-4 (52/53 minggu) sebagai dimensi tanggal.
8. **BI sendiri** (Go GraphQL + React) sebagai dashboard.

## 2. Arsitektur

```
online_retail_II.xlsx (UCI zip)
      │ convert sekali: xlsx → CSV (skrip terpisah)
      ▼
online_retail_II.csv
      │ extract (SHA-256, simpan apa adanya)
      ▼
MinIO  raw/                 CSV sumber, immutable
      │ clean (Python: pandas/pyarrow)           ◄── kontrak ODCS: processed_sales
      ▼
MinIO  processed/           Parquet year=YYYY/month=MM
       rejected/            baris ditolak + reject_reason
      │ load (delete-by-partition + insert, 1 transaksi)
      ▼
PostgreSQL  schema raw_lake      ← Parquet processed apa adanya (partisi bulan)
      │
      ▼
┌─────────────────────────── dbt (dbt-postgres) ───────────────────────────┐
│ staging       (view)   stg_sales: tipe, penamaan, normalisasi            │
│ intermediate  (view)   int_sales_enriched: join kalender & dimensi       │
│ marts         (table)  dim_retail_calendar, dim_date, dim_product,       │
│                        dim_customer, dim_country, fact_sales,            │
│                        daily_sales, monthly_sales, yearly_sales,         │
│                        top_products,                                     │
│                        country_summary, customer_summary                 │
│ dbt tests + docs + lineage        ◄── kontrak ODCS: marts                │
└───────────────────────────────────────────────────────────────────────────┘
      │ hasil di PostgreSQL schema marts; log di schema ops
      │ (pipeline_run_log, dq_results, contract_results)
      │ read-only role
      ▼
Go API (GraphQL)  ──►  React app (dashboard BI)

Orkestrasi: Airflow  |  Infra: Docker Compose (MinIO, Postgres, Airflow, API, web)
```

**Keputusan arsitektur penting:** pembersihan baris (aturan di bagian 8) tetap di Python karena hasilnya harus ditulis ke Parquet dan `rejected/`. Semua pemodelan analitik (dimensi, fakta, agregat curated, retail calendar) dikerjakan dbt di Postgres, bukan Python. Dengan begitu tidak ada dua tempat yang menghitung agregat.

Zona `curated/` di MinIO bersifat **opsional (stretch)**: ekspor tabel marts ke Parquet. Tabel curated utama berada di schema `marts`.

## 3. Tech stack

| Lapisan | Pilihan | Catatan |
|---|---|---|
| Bahasa data | Python 3.12 + `uv` | extract, clean, load |
| Data lake | MinIO | akses `boto3` / `s3fs` |
| Warehouse | PostgreSQL 16 | |
| Transformasi | **dbt-core + dbt-postgres** | staging, marts, tes, docs |
| Kontrak data | **ODCS v3.x** (YAML) + `datacontract-cli` | validasi skema/kualitas; cek versi spec terbaru saat setup |
| Orkestrasi | Apache Airflow 2.x | `BashOperator` untuk dbt; Cosmos sebagai stretch |
| Alerting | **Telegram Bot API** (utama), Slack incoming webhook (opsional) | modul `notifier` tipis lewat `httpx`; rahasia di env / Airflow Connection |
| API BI | **Go 1.22+**, `gqlgen`, `pgx`, `sqlc` | GraphQL schema-first |
| Frontend | **React + TypeScript + Vite** | React Query + graphql-request, GraphQL Codegen, ECharts atau Recharts |
| Infra | Docker Compose | `make up` |
| Test | pytest, dbt test, `go test` (+ testcontainers), Vitest | |

## 4. Struktur repo

```
.
├── PLAN.md  README.md  Makefile  docker-compose.yml  .env.example
├── data/                          # gitignored
├── pipeline/                      # Python
│   ├── pyproject.toml
│   └── src/retail_pipeline/
│       ├── extract.py  clean.py  load.py  quality.py  run_log.py  config.py
├── contracts/                     # ODCS
│   ├── processed_sales.odcs.yaml
│   ├── mart_fact_sales.odcs.yaml
│   ├── mart_daily_sales.odcs.yaml
│   ├── mart_top_products.odcs.yaml
│   ├── mart_country_summary.odcs.yaml
│   ├── mart_customer_summary.odcs.yaml
│   └── mart_dim_retail_calendar.odcs.yaml
├── dbt/
│   ├── dbt_project.yml  profiles.yml
│   ├── models/
│   │   ├── staging/        stg_sales.sql
│   │   ├── intermediate/   int_sales_enriched.sql
│   │   └── marts/          dim_date, dim_retail_calendar, dim_product,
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
├── sql/                           # DDL ops + roles
└── docs/                          # arsitektur, data dictionary, masalah & solusi
```

## 5. Dataset

- Sumber: `https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip` (sudah diunduh ke `online-retail-ii.zip`).
- Isi zip: `online_retail_II.xlsx`, 2 sheet (`Year 2009-2010`, `Year 2010-2011`).
- **Pipeline tidak membaca xlsx.** Xlsx dikonversi sekali ke CSV (satu file gabungan dua sheet), lalu pipeline hanya memakai CSV.
- Kolom: `Invoice`, `StockCode`, `Description`, `Quantity`, `InvoiceDate`, `Price`, `Customer ID`, `Country`.
- Rentang data: 2009-12-01 s/d 2011-12-09. Awal dan akhir rentang adalah **periode parsial** (lihat bagian 11).
- Konversi dilakukan sekali dan hasilnya dicatat: SHA-256 zip asli dan SHA-256 CSV disimpan di metadata raw, supaya asal data tetap terlacak walau xlsx tidak ikut di lake.
- Saat konversi, semua kolom dibaca sebagai teks (tanpa menebak tipe) agar nilai seperti `StockCode` dan `Customer ID` tidak berubah; pengetikan baru dilakukan di tahap clean.

## 6. Zona data lake

| Zona | Isi | Aturan |
|---|---|---|
| `raw/` | CSV sumber, path `raw/online_retail_ii/ingest_date=YYYY-MM-DD/` | Tidak pernah diubah. SHA-256 CSV dan zip asli di metadata. |
| `processed/` | Parquet bersih, partisi `year=/month=` dari `InvoiceDate` | Skema tetap, snake_case, divalidasi kontrak ODCS. |
| `rejected/` | Baris yang dibuang + `reject_reason` | `processed + rejected = raw`. |
| `curated/` (opsional) | Ekspor Parquet dari marts | Dibangun ulang penuh. |

## 7. Aturan pembersihan (Python, menulis processed dan rejected)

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
| `staging` | view | `stg_sales` dari `raw_lake.sales`: rename, cast, hitung `line_revenue = quantity * price` |
| `intermediate` | view / ephemeral | `int_sales_enriched`: join ke kalender dan dimensi |
| `marts` | table (fact: incremental `delete+insert` per bulan) | star schema + curated |

**Star schema:** `fact_sales` (grain: 1 baris per invoice line) dengan `dim_date`, `dim_retail_calendar`, `dim_product`, `dim_customer`, `dim_country`.

**Tabel curated:**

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
| `processed_sales` | Python → lake / lake → Postgres | S3 (MinIO) | kolom & tipe, `quantity > 0`, `price > 0`, `customer_id` not null, rentang tanggal, unik per baris |
| `mart_fact_sales` | dbt → konsumen | Postgres | skema, PK, FK, `revenue >= 0` |
| `mart_daily_sales`, `mart_monthly_sales`, `mart_yearly_sales`, `mart_top_products`, `mart_country_summary`, `mart_customer_summary` | dbt → API BI | Postgres | skema, PK, SLA freshness, aturan kualitas |
| `mart_dim_retail_calendar` | dbt → API BI | Postgres | skema, aturan 52/53 minggu |

**Cara dipakai:**
1. Kontrak ditulis **lebih dulu** (contract-first), lalu pipeline dibuat memenuhinya.
2. `datacontract-cli test` memvalidasi data aktual terhadap kontrak: terhadap Parquet di MinIO (sebelum load) dan terhadap tabel marts (setelah dbt).
3. Kontrak dapat diekspor ke tes dbt (`datacontract export --format dbt`), jadi definisi kolom dan tes tidak ditulis dua kali. Verifikasi kemampuan ekspor pada versi CLI yang terpasang.
4. Hasil validasi ditulis ke `ops.contract_results`; pipeline **gagal** bila kontrak dilanggar.
5. Kontrak ditampilkan di BI (halaman *Data Catalog*) lewat query GraphQL `dataContracts`.
6. Versioning kontrak (`version`, `status: active|deprecated`) dan aturan perubahan: kolom dihapus atau tipe berubah = *breaking change* dan wajib menaikkan versi mayor.

## 10. Idempotency

Menjalankan ulang run yang sama menghasilkan keadaan akhir yang identik.

- **Extract**: key raw dari hash file; hash sama → lewati upload.
- **Clean**: path Parquet deterministik per bulan, menimpa file lama. Tidak ada nama acak/timestamp.
- **Load ke `raw_lake`**: per partisi bulan, `DELETE WHERE invoice_month = X` + `INSERT` dalam **satu transaksi**.
- **dbt**: tabel dimensi/curated `table` (dibangun ulang penuh); `fact_sales` incremental `delete+insert` berbasis `invoice_month`.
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
| Baris | `raw_rows = processed_rows + rejected_rows` |
| Quantity | `SUM(qty)` raw = processed + rejected |
| Revenue | `SUM(qty*price)` raw = processed + rejected |
| Lake → DB | `SUM(revenue)` Parquet processed = `SUM(line_revenue)` di `raw_lake` |
| Staging → fact | `SUM(line_revenue)` `stg_sales` = `SUM(revenue)` `fact_sales` |
| Curated | `SUM(daily_sales.revenue)` = `monthly_sales` = `country_summary` = `customer_summary` = `fact_sales` |
| Tahunan | untuk tiap `year_type`, `SUM(yearly_sales.revenue)` = `SUM(monthly_sales.revenue)` = `fact_sales` (jumlah `orders` dan `units` juga cocok; `customers` tidak dijumlahkan) |
| Kalender | semua tanggal transaksi punya padanan di `dim_retail_calendar` |

Cek dijalankan lewat tes singular dbt dan skrip Python (`quality.py`). Hasil dbt (`run_results.json`) dan hasil kontrak ODCS dikumpulkan ke `ops`. Status run `FAILED` bila ada rekonsiliasi atau kontrak gagal.

## 13. BI sendiri: Go GraphQL + React

### 13.1 API (Go)

- `gqlgen` (schema-first), `pgx` pool, `sqlc` untuk query bertipe aman. Terhubung memakai **role Postgres read-only** yang hanya boleh `SELECT` pada schema `marts` dan `ops`.
- Dataloader untuk mencegah N+1; paginasi cursor pada daftar besar (`customerSummary`).
- Batas keamanan: query depth/complexity limit, timeout, CORS terkonfigurasi, tanpa mutation pada data bisnis.
- Cache hasil agregat dengan TTL singkat (in-memory) karena marts hanya berubah saat pipeline jalan.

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

## 14. Orkestrasi (Airflow)

```
extract_to_raw >> clean_to_processed >> validate_contract_processed >> load_raw_lake
  >> dbt_build >> validate_contract_marts >> reconcile >> notify
```

- `@daily`, `retries=2`, `retry_delay=5m`, `on_failure_callback`.
- `dbt_build` = `dbt build` (run + test). Tiap task menulis ke `ops.pipeline_run_log`.
- Dataset statis: DAG diparameterisasi per bulan (`ds`) untuk mensimulasikan ingest inkremental, atau full refresh idempotent.

### 14.1 Alerting (Telegram / Slack)

**Pilihan:** Telegram sebagai kanal utama, karena paling mudah (satu bot, satu `chat_id`, satu HTTP POST, gratis, tanpa workspace). Slack didukung lewat kanal kedua yang sama-sama tipis, dipilih dengan satu variabel env. Keduanya memakai `httpx` langsung, tanpa provider Airflow, supaya modulnya juga bisa dipakai di luar Airflow (skrip `make run`).

```
pipeline/src/retail_pipeline/notifier.py
  send(event)                    # pilih kanal dari ALERT_CHANNEL = telegram | slack | none
  ├─ TelegramNotifier            # POST https://api.telegram.org/bot<TOKEN>/sendMessage
  └─ SlackNotifier               # POST ke incoming webhook URL
```

**Kapan alert dikirim:**

| Peristiwa | Level | Isi |
|---|---|---|
| Task gagal setelah semua retry habis | ERROR | DAG, task, `run_id`, `ds`, ringkasan error, tautan log Airflow |
| Kontrak ODCS dilanggar | ERROR | nama kontrak, jumlah dan contoh pelanggaran |
| Rekonsiliasi tidak cocok | ERROR | cek yang gagal, `expected` vs `actual`, selisih |
| Run sukses | INFO | ringkasan satu pesan: baris raw / processed / rejected, total revenue, durasi |
| Run melewati batas durasi (SLA miss) | WARN | task yang lambat |

**Aturan desain:**
- Dipanggil dari `on_failure_callback` Airflow dan dari gerbang kontrak/rekonsiliasi. Pesan ERROR dikirim **sekali per run** (dedupe berdasarkan `run_id` + jenis alert), bukan satu pesan per retry.
- Pengiriman alert tidak boleh menjatuhkan pipeline: timeout pendek, `try/except`, kegagalan kirim hanya dicatat di log.
- Pesan tidak memuat data pelanggan (Customer ID, nilai baris); hanya angka agregat dan nama cek.
- Token dan chat id tidak masuk repo: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SLACK_WEBHOOK_URL` dari `.env` / Airflow Connection; `.env.example` hanya berisi nama variabel.
- Setiap alert dicatat juga ke `ops.alert_log` (waktu, level, run_id, kanal, status kirim) agar terlihat di halaman Pipeline & DQ.

**Tes:** unit test notifier dengan HTTP dimock (format pesan, dedupe, kegagalan kirim tidak melempar); satu tes manual ke bot Telegram nyata sebelum fase 9 ditutup.

## 15. Roadmap

| Fase | Pekerjaan | Kriteria selesai |
|---|---|---|
| 0 | Setup repo, `uv`, Docker Compose (MinIO, Postgres), `.env.example` | `make up` jalan, bucket terbuat |
| 1 | Konversi xlsx → CSV (sekali), lalu extract ke `raw/` | CSV + hash CSV dan zip asli di MinIO; jumlah baris CSV = jumlah baris dua sheet xlsx |
| 2 | Clean → `processed/` + `rejected/` | `processed + rejected = raw` (baris dan nilai) |
| 3 | Kontrak ODCS `processed_sales` + validasi | `datacontract test` lulus terhadap Parquet |
| 4 | Load ke `raw_lake` + tabel `ops` | Idempotent per partisi bulan |
| 5 | dbt: staging, dimensi, fact | `dbt build` hijau, FK teruji |
| 6 | Fiscal year di `dim_date` + retail calendar (macro, tes, unit test 53 minggu) | Semua tes kalender dan fiscal year lulus |
| 7 | dbt curated (6 tabel: harian, bulanan, tahunan, produk, negara, pelanggan) + kontrak marts | Total antar tabel cocok, kontrak lulus |
| 8 | DQ dan rekonsiliasi lengkap, tes idempotency 2x run | Hasil di `ops.dq_results` |
| 9 | Airflow DAG end-to-end + alerting Telegram (Slack opsional) | DAG hijau, retry teruji, alert gagal dan ringkasan sukses terkirim ke Telegram |
| 10 | API Go GraphQL | Query KPI, tren, produk, negara jalan, tes lulus |
| 11 | Frontend React: Overview, Produk, Negara | Dashboard utama terhubung ke API |
| 12 | Halaman Calendar, Pipeline/DQ, Data Catalog | Seluruh halaman selesai |
| 13 | Dokumentasi: README, diagram, data dictionary, catatan masalah, `dbt docs` | Orang lain bisa menjalankan dari nol |

**Stretch:** Snowflake sebagai target kedua, dbt via Cosmos, ekspor `curated/` ke Parquet, CI (GitHub Actions: lint, `dbt build`, `go test`, `vitest`), Playwright.

**Perubahan setelah fase 12 (2026-11-25):** segmentasi RFM keluar dari stretch menjadi bagian BI irisan 2 (Overview v4, desain pemilik), dengan model dbt `customer_rfm`, kontrak ODCS, dan query `rfmSegments`, `countrySummary`, `topProducts`.

**Perubahan setelah fase 12 (2026-11-27):** BI irisan 3 = halaman Insight (prakiraan sisa tahun, jembatan pertumbuhan YoY, transisi segmen RFM antar kuartal); model dbt `weekly_sales` dan `customer_rfm_quarterly`; desain di `docs/superpowers/specs/2026-11-27-bi-insight-design.md`.

**Perubahan setelah fase 12 (2026-11-28):** halaman *Negara* (`/countries`, item 3 daftar halaman 13.2) dibuat sebagai portofolio per negara: sorotan, revenue per benua, klaster negara (K-Means di web, deskriptif), tabel perbandingan, dan profil satu negara. Dimensi baru: seed dbt `country_continent` dan kolom `dim_country.continent`; API `CountryStat.continent`. Semua nilai uang dalam GBP (£, mata uang sumber UCI), tanpa konversi kurs.

**Perubahan setelah fase 12 (2026-11-29):** konektor MCP read-only (BYOK) yang membungkus API GraphQL BI sebagai 17 tool, resource glossary, dan prompt (`api/cmd/mcp`, `api/internal/mcp`, port 28091, transport HTTP dengan bearer token atau stdio). Tanpa mart baru, tanpa kunci LLM di sisi kita. Desain di `docs/superpowers/specs/2026-11-29-mcp-connector-design.md`, cara pakai dan bukti di `docs/mcp.md`.

**Perubahan setelah fase 12 (2026-11-30):** konektor MCP bertambah dari 17 ke 21 tool (`get_new_customers`, `compare_periods`, `get_country_retention`, `get_rejects_by_reason`) beserta perluasan `get_top_products`/`get_top_countries`/`get_data_coverage`. Mart dbt baru `customer_first_country`, `customer_acquisition_monthly`, `country_retention`, `country_rfm_segments` (dengan kontrak ODCS), tabel `ops.reject_reasons` (`sql/006_reject_reasons.sql`), dan query API `newCustomers`, `countryRetention`, `rejectReasons`, `productComparison`. Desain di `docs/superpowers/specs/2026-11-30-mcp-analytics-tools-design.md`, bukti di `docs/mcp.md` (Bukti 6).

**Perubahan setelah fase 12 (2026-11-30):** navigasi web menjadi bertingkat (kerangka, tanpa halaman baru): navbar memuat kelompok Dashboard (tab Overview, Analytics), Jelajahi (Negara), Data (Pipeline & DQ), dan Docs; tab tetap rute sendiri. Disiapkan untuk halaman Produk, Pelanggan, Kalender, dan Katalog Data (irisan berikutnya, masing-masing dengan rancangan sendiri; Pelanggan, klaster pelanggan, dan model churn belum ada di PLAN asli dan perlu rancangan lebih dulu). Desain di `docs/superpowers/specs/2026-11-30-navigasi-bertingkat-design.md`.

**Perubahan setelah fase 12 (2026-11-30, lanjutan):** halaman Produk (`/products`) dibuat di kelompok Jelajahi (item 2 daftar halaman 13.2 asli): daftar produk teratas dengan urutan dari server, filter tanggal dan negara, penanda pembelian massal, dan detail produk yang sering dibeli bersama. Tanpa mart atau query API baru di sisi Go; hanya dokumen GraphQL `ProductsPage` di web.

**Perubahan setelah fase 12 (2026-11-30, halaman lanjutan):** halaman Kalender (`/calendar`) dan Katalog Data (`/catalog`) di kelompok Data (fase 12 asli), serta halaman Pelanggan v1 (`/customers`, kelompok Jelajahi) di atas API yang sudah ada. Katalog Data dibangkitkan dari kontrak ODCS dan schema.yml dbt. Klaster pelanggan dan model churn BELUM dibuat dan memerlukan perubahan PLAN tersendiri (mart baru, tahap Python, query API, kontrak ODCS). Rancangan: `docs/superpowers/specs/2026-11-30-halaman-lanjutan-design.md`.

**Perubahan setelah fase 12 (2026-11-30, klaster pelanggan dan model churn; dikerjakan sebelum kodenya):** tahap pipeline baru `ml_models` (Python, scikit-learn, seed tetap) berjalan sesudah `dbt_build` dan sebelum `validate_contract_marts`. Mart dbt baru `customer_churn_features` (fitur potret akhir bulan dan label churn 90 hari tanpa kebocoran masa depan; tes `recon_churn_features` wajib lulus). Keluaran: `marts.customer_churn_score` (probabilitas dan pita risiko per pelanggan; hanya agregat yang keluar lewat API), `marts.customer_cluster_summary` (K-Means atas recency/orders/revenue log-terstandar, k 3-6 dipilih silhouette), dan metrik di `ops.model_runs` (`sql/007_model_runs.sql`). Model churn regresi logistik dengan pemisahan menurut waktu (uji = 3 potret berlabel terakhir; potret latih dibuang bila jendela labelnya menyentuh periode uji); metrik (AUC, presisi, recall, base rate) ditampilkan apa adanya. Kontrak ODCS: `mart_customer_churn_features`, `mart_customer_churn_score`, `mart_customer_cluster_summary`. API: query `churnOverview` dan `customerClusters`; web: dua bagian di halaman Pelanggan. Keputusan "dilatih, bukan skor aturan" diambil controller (usulan; belum dijawab pemilik). Rancangan: `docs/superpowers/specs/2026-11-30-halaman-lanjutan-design.md` (Irisan B).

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
| Query BI lambat pada 1 juta baris | Dashboard membaca dari marts agregat, bukan fact; indeks; cache TTL |
| Airflow berat di laptop | `LocalExecutor`; fallback `make run` + cron |

## 17. Keputusan yang masih terbuka

1. **Customer ID kosong**: dibuang ke `rejected/` (sesuai brief) atau dimasukkan sebagai `customer_id = -1`? Rekomendasi: ikuti brief (buang) dan laporkan revenue guest di rekonsiliasi.
2. **Invoice pembatalan (`C`)**: hanya dibuang, atau juga jadi KPI retur di BI? Rekomendasi: dibuang dari marts, tampilkan jumlahnya sebagai KPI terpisah dari `rejected/`.
3. **StockCode non-produk**: dibuang atau dipertahankan? Rekomendasi: dibuang (`non_product_code`).
4. **Retail calendar**: NRF 4-5-4 dengan akhir tahun Sabtu terdekat 31 Januari (rekomendasi, standar industri), atau akhir tahun lain karena retailer ini di UK? Rekomendasi: NRF 4-5-4, pola dibuat configurable.
5. **Chart library**: ECharts (kaya fitur) atau Recharts (lebih sederhana)? Rekomendasi: ECharts.
6. **Klien GraphQL**: Apollo Client atau urql? Keputusan: React Query + `graphql-request` (tanpa cache normalisasi).
7. **Kanal alert**: Telegram saja, Slack saja, atau keduanya? Rekomendasi: Telegram sebagai default, Slack ditambahkan hanya bila ada workspace yang memang dipakai.
8. **Nilai `fiscal_settings`** (`start_month`, `start_day`): default sementara 1 April (gaya UK, retailer dalam data berbasis di UK), tahun diberi nama sesuai tahun berakhir. Dataset tidak mencantumkan kalender fiskal perusahaan, jadi ini asumsi yang dicatat di README. Diubah lewat `fiscal_settings` tanpa mengubah model.

## 18. Definition of Done

- [ ] `make up && make run` menjalankan seluruh pipeline dari nol.
- [ ] Raw, processed, rejected terisi di MinIO.
- [ ] dbt membangun star schema dan 6 tabel curated di PostgreSQL; `dbt build` hijau.
- [ ] Kontrak ODCS ada untuk processed dan semua marts, divalidasi otomatis, hasil tercatat di `ops.contract_results`.
- [ ] `dim_date` memuat fiscal year (dari `fiscal_settings`) dan `dim_retail_calendar` benar (tes lolos, termasuk 53 minggu); keduanya dipakai di curated dan BI.
- [ ] Pipeline 2x run menghasilkan data identik (tes otomatis).
- [ ] Rekonsiliasi baris dan nilai lulus dan tercatat di `ops.dq_results`.
- [ ] DAG Airflow hijau end-to-end.
- [ ] Alert Telegram terkirim untuk kegagalan dan ringkasan sukses; token tidak ada di repo.
- [ ] API Go GraphQL dan frontend React berjalan, minimal halaman Overview dan Pipeline/DQ.
- [ ] README, diagram arsitektur, data dictionary, `dbt docs`, dan catatan masalah selesai.
