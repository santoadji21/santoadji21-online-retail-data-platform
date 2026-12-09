# Konektor MCP: tool analitik tambahan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambah `get_new_customers`, `compare_periods`, `get_country_retention`, `get_rejects_by_reason` dan perluas `get_top_countries`, `get_data_coverage`, `get_top_products` (17 -> 21 tool), dengan hitungan di SQL/dbt yang cocok dengan psql.

**Architecture:** dbt mart baru (kontrak ODCS lebih dulu) -> query GraphQL baru di API Go (read-only, bobot kompleksitas diuji) -> tool MCP tipis di `api/internal/mcp/tools`. Penolakan per alasan: pipeline menulis `ops.reject_reasons`. Perbandingan negara dihitung di lapisan MCP dari dua `countrySummary`.

**Tech Stack:** dbt-postgres, Postgres 16, Python 3.12/polars (pipeline), Go 1.25 + gqlgen, MCP go-sdk v1.8.0.

**Spec:** `docs/superpowers/specs/2026-11-30-mcp-analytics-tools-design.md` (keputusan desain dan definisi ada di sana; jangan diubah tanpa mencatat ruling).

## Global Constraints

- Jangan `git commit`/`push` (CLAUDE.md: hanya jika diminta). Trailer bila diminta: `Co-Authored-By: Group 1 DE Advanced <kelompok-1>`.
- Rahasia hanya di `.env`; jangan membaca/mencetak `.env`; jangan menyentuh `data/`. Docker Postgres/MinIO/API BI berjalan; jangan memakai port 28090/28091 untuk uji (pakai 28191 atau `:0`).
- Uang `NUMERIC`/string desimal, tidak pernah float; mata uang GBP; hanya agregat, tanpa Customer ID/baris; API tetap read-only (role `bi_readonly`).
- Contract-first: kontrak ODCS mart baru (`contracts/mart_<nama>.odcs.yaml`, ikuti `contracts/mart_customer_summary.odcs.yaml`) ditulis SEBELUM model dbt-nya.
- Kompleksitas GraphQL: MaxComplexity 400 (lihat `api/internal/graph/server.go`); query mahal baru harus diberi bobot dan alias banjir tetap ditolak (tes). Dokumen MCP baru wajib lolos `api/internal/mcp/tools/documents_test.go` (validasi skema + kompleksitas).
- Nama tool/argumen/operasi GraphQL persis seperti di tugas. Operasi GraphQL baru: `NewCustomers`, `CountryRetention`, `RejectReasons`, `ProductComparison`; `TopProducts` tetap.
- Pola MCP: `okResult`/`ErrResult` -> sekarang `tools.OkResult`/`tools.ErrResult`; bounds dicek sebelum memanggil API (tes `calls(op)==0`); awalan identifier pribadi per berkas: `periods*` (compare), `acq*` (pelanggan baru), `retention*`, `rejects*`, `coverage*`, `summary*`, `country*`, `analytics*` yang sudah ada.
- Komentar Indonesia, identifier Inggris. Tes asserts nilai persis; tidak ada tes kosong.
- Setiap tugas menulis laporan ke `.superpowers/sdd/2026-11-30-mcp-analytics-tools/task-N-report.md` (jalur ledger).

## Review Focus

1. Pelanggan yang membeli di dua negara: tepat satu negara (transaksi pertama), tidak terhitung ganda. -> P2 (tes dbt + psql).
2. Returning kuartal = COUNT DISTINCT di kuartal, bukan jumlah bulan. -> P2.
3. Produk hanya ada di satu jendela perbandingan: `rankA`/`rankB` null, `pctChange` null bila A=0, tidak crash. -> P3, P6a.
4. Rentang tanggal terbalik atau jendela kosong pada tool baru: pesan terpetakan, tanpa panggilan API bila divalidasi di MCP. -> P6a, P6b.
5. Run tanpa rincian penolakan (run lama): `get_rejects_by_reason` menjelaskan "rincian belum direkam untuk run ini", bukan nol. -> P4, P5, P6b.

---

### Task P1: Metrik `customers` dan potret RFM di get_data_coverage (hanya MCP)

**Files:** Modify `api/internal/mcp/tools/countrystats.go` (+ `countrystats_test.go`), `api/internal/mcp/tools/country.go` (+ test), `api/internal/mcp/tools/summary.go` (+ test); Create `api/internal/mcp/tools/periodscalc.go` (+ `periodscalc_test.go`).

**Interfaces:**
- Consumes: `CountryRow`, `TopCountries`, `tools.Client.Do`, `OkResult`.
- Produces: `MetricCustomers Metric = "customers"` (urut customers turun, seri nama A-Z; mengikuti pola metrik lain, enum `revenue|orders|aov|growth|customers` di deskripsi dan validasi); `get_data_coverage` memuat `data.rfmSnapshots` ([{snapshotDate, retailYear, retailQuarter}]) lewat query `RfmSnapshots` (satu panggilan tambahan; galat -> ToolError generik) dan menyebut di deskripsi bahwa tanggal ini dipakai `get_segment_transitions`; pesan galat `get_segment_transitions` untuk tanggal yang tak dikenal menyarankan `get_data_coverage`. Fungsi murni untuk P6a: `type PeriodRow struct{ Key, Name string; RevenueA, RevenueB string; RankA, RankB *int }`, `func ComparePeriodsCountry(a, b []CountryRow, sort string, limit int) ([]PeriodDelta, error)` dengan `type PeriodDelta struct{ Key, Name string; RevenueA, RevenueB, Diff string; PctChange *float64; RankA, RankB, RankChange *int }`; `sort` = `diff|pct|revenue_b|rank_change` (diff dan pct dengan nilai mutlak turun; seri nama A-Z); revenue via `big.Rat` (tanpa float), peringkat revenue turun per jendela atas semua baris (seri nama A-Z); negara tak ada di satu jendela -> peringkat null dan revenue "0.00"; `PctChange` nil bila A = 0.

- [ ] Tes gagal dulu: `TestTopCountriesCustomers` (urutan dan seri), `TestTopCountriesMetricListIncludesCustomers`, `TestCoverageIncludesSnapshots` (fake `RfmSnapshots` -> 3 potret di `data.rfmSnapshots`, dan `calls("RfmSnapshots")==1`), `TestCoverageSnapshotError` (galat API -> IsError), `TestComparePeriodsCountry*` (selisih/persen/peringkat persis pada fixture, negara hanya di satu jendela, A=0, tiap `sort`, `limit` 1..100, `sort` tak dikenal -> `*ToolError`).
- [ ] Implementasi; jalankan `cd api && go test ./internal/mcp/... -race -count=1` dan `go vet ./...`.

### Task P2: Mart dbt pelanggan (kontrak dulu)

**Files:** Create `contracts/mart_customer_first_country.odcs.yaml`, `contracts/mart_customer_acquisition_monthly.odcs.yaml`, `contracts/mart_country_retention.odcs.yaml`, `contracts/mart_country_rfm_segments.odcs.yaml`; `dbt/models/marts/customer_first_country.sql`, `customer_acquisition_monthly.sql`, `country_retention.sql`, `country_rfm_segments.sql`; Modify `dbt/models/marts/schema.yml`; tes dbt singular/recon di `dbt/tests/` mengikuti pola yang ada.

**Interfaces (kolom persis):**
- `marts.customer_first_country(customer_key, customer_id, first_order date, first_country text)`, grain pelanggan teridentifikasi; negara = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z).
- `marts.customer_acquisition_monthly(grain text 'month'|'quarter', period_start date, country text, new_customers int, returning_customers int)`; periode kalender; PK (grain, period_start, country); new = `first_order` di periode; returning = COUNT DISTINCT pelanggan dengan pesanan di periode dan `first_order < period_start`; negara = `first_country`.
- `marts.country_retention(country text, customers int, repeat_customers int, repeat_rate_pct numeric(6,2), orders_per_customer numeric(8,2))` PK country; repeat = `orders >= 2` dari `customer_summary`.
- `marts.country_rfm_segments(country text, segment text, customers int, revenue numeric(14,2))` PK (country, segment); dari `customer_rfm` x `customer_first_country`.

- [ ] Tulis keempat kontrak lebih dulu (versi 1.0.0, deskripsi Indonesia, kolom bertipe, `limitations` menyebut definisi negara pelanggan dan bahwa returning tidak boleh dijumlahkan antar baris).
- [ ] Tes rekonsiliasi (gagal dulu bila model belum ada): `sum(new_customers) where grain='month'` = jumlah baris `customer_summary` (= 5852 pada data asli); sama untuk `grain='quarter'`; `sum(customers)` di `country_retention` = jumlah pelanggan; `sum(customers)` di `country_rfm_segments` = jumlah baris `customer_rfm`; `customer_first_country` unik per `customer_key` dan tiap pelanggan punya tepat satu negara (uji dengan pelanggan lintas negara pada data asli, sebutkan contoh).
- [ ] Model dbt + `schema.yml` (not_null, unique/unique_combination, accepted_values untuk `grain` dan `segment`). Jalankan `make dbt-build` (semua hijau, laporkan PASS=n) lalu cocokkan 3 angka dengan psql (laporan: query dan hasil).
- [ ] Jalankan `make db-bi-role` bila perlu supaya `bi_readonly` bisa `SELECT` mart baru (`GRANT ... ON ALL TABLES` di `sql/005_bi_readonly.sql`; mart dbt baru dibuat sesudah role). Jangan mengubah isi `.env`.

### Task P3: API produk: orders/customers/sort/bulkDriven + productComparison

**Files:** Modify `api/graph/schema.graphqls`, `api/internal/store/products.go` (+ tes), `api/internal/graph/server.go` (bobot), `api/internal/graph/schema.resolvers.go`; regenerate gqlgen (`make api-gen`); Create `api/internal/store/product_compare.go` (+ tes); cek web (`cd web && npx tsc --noEmit && npm test`; jika `web/src/gql/generated.ts` bergantung pada skema, jalankan codegen yang ada dan sertakan hasilnya).

**Interfaces:**
- `ProductStat` + `orders: Int!`, `customers: Int!`, `maxOrderUnits: Int!`, `maxOrderUnitsSharePct: Float!`, `bulkDriven: Boolean!` (definisi di spec; `customers` = COUNT DISTINCT pelanggan teridentifikasi).
- `enum ProductSort { REVENUE UNITS ORDERS CUSTOMERS }`; `topProducts(filter, first, excludeServiceCodes, sort: ProductSort = REVENUE)`; urut menurut sort turun lalu `stock_code`; `sharePct` tetap terhadap total revenue seluruh jendela.
- `enum ComparisonSort { DIFF PCT REVENUE_B RANK_CHANGE }`; `productComparison(a: SalesFilter!, b: SalesFilter!, first: Int = 20, sort: ComparisonSort = DIFF, excludeServiceCodes: Boolean = true): [ProductDelta!]!` dengan `ProductDelta { stockCode, description, revenueA: Decimal!, revenueB: Decimal!, diff: Decimal!, pctChange: Float, unitsA: Int!, unitsB: Int!, rankA: Int, rankB: Int, rankChange: Int }`; peringkat revenue turun per jendela atas SEMUA produk (kode layanan dikecualikan bila diminta), `first` 1..100 (di luar itu `BAD_USER_INPUT`); `a`/`b` wajib punya `from` dan `to`; `from > to` ditolak.
- Cache: ikuti pola `store.Cache` yang ada (kunci mencakup sort/jendela); bobot kompleksitas: `productComparison` = ExpensiveFieldCost x 2 (dua jendela).

- [ ] Tes gagal dulu (DB nyata via `make api-test`, fixture `run_id` `bi-test-*` seperti tes lain): top produk menurut `orders` dan `customers` berbeda dari urutan revenue pada fixture; `bulkDriven` true untuk produk dengan satu invoice dominan dan false untuk yang tersebar; `productComparison`: produk hanya di A (rankB null, revenueB 0.00), hanya di B, A=0 -> `pctChange` null, peringkat atas semua produk (bukan top-N), `first` terpotong sesudah urut, `from>to` -> BAD_USER_INPUT, alias banjir (mis. 20 alias `productComparison`) ditolak kompleksitas.
- [ ] Implementasi, `make api-gen`, `make api-test`, cek web. Bukti pada data asli (psql vs API, laporkan angka): PAPER CRAFT, LITTLE BIRDIE `bulkDriven=true`; perbandingan produk UK 2010 vs 2011 dibandingkan dengan SQL manual untuk 3 produk.

### Task P4: Pipeline: rincian penolakan per alasan

**Files:** Create `sql/006_reject_reasons.sql`; Modify `pipeline/src/retail_pipeline/clean.py` dan modul run/load yang menulis `ops` (cari tempat `pipeline_run_log` ditulis), tes di `pipeline/tests/`; Makefile hanya bila perlu (loop `sql/*.sql` sudah mengambil berkas baru).

**Interfaces:** `ops.reject_reasons(run_id text NOT NULL, reason text NOT NULL, rows bigint NOT NULL, quantity numeric, revenue numeric, PRIMARY KEY (run_id, reason))`; fungsi Python `write_reject_reasons(conn, run_id, by_reason_detail)` idempotent (DELETE + INSERT dalam satu transaksi per `run_id`); `clean.run_clean` mengembalikan juga `reject_detail` per alasan (rows, quantity, revenue; uang `Decimal`, bukan float) selain `by_reason` yang ada (kunci lama tidak berubah); `SELECT` untuk `bi_readonly` lewat `make db-bi-role`.

- [ ] Selidiki dan laporkan: mengapa kolom `raw/processed/rejected` pada baris `pipeline_run_log` untuk tugas `reconcile` kosong (periksa penulisnya, bandingkan dengan `details` tugas `clean`). Perbaiki hanya bila perbaikannya kecil dan terbukti oleh tes; jika tidak, tulis temuan di laporan (jangan mengubah kontrak/format log yang dipakai API tanpa tes).
- [ ] Tes gagal dulu: `run_clean` pada data kecil mengembalikan `reject_detail` yang jumlah `rows`-nya = `rejected`; `write_reject_reasons` dua kali = hasil sama (idempotent); jumlah `rows` semua alasan = `rejected` dan `raw = processed + rejected` tetap (rekonsiliasi lama tidak rusak).
- [ ] Implementasi; `uv run pytest -q` (tanpa integrasi) hijau; sebelum tes integrasi baca peringatan di CLAUDE.md (tes integrasi memuat bulan fiktif ke `raw_lake.sales`; `make test-integration` otomatis `make dbt-build` sesudahnya). Populasikan data nyata: jalankan tahap clean/rekonsiliasi (atau `make run` bila idempotent dan wajar waktunya) dengan `run_id` baru agar `ops.reject_reasons` terisi; laporkan `select reason, rows from ops.reject_reasons where run_id = ... order by rows desc` dan bahwa jumlahnya = raw - processed (1.067.371 - 776.579 bila itu angkanya pada data ini; laporkan angka sebenarnya). Jalankan `make db-bi-role` bila `BI_DB_PASSWORD` tersedia di env, lalu cek `bi_readonly` bisa SELECT tabel baru.

### Task P5: API pelanggan, negara, penolakan

**Files:** Modify `api/graph/schema.graphqls`, `api/internal/graph/server.go`, `api/internal/graph/schema.resolvers.go`; Create `api/internal/store/acquisition.go`, `retention.go`, `rejects.go` (+ tes); regenerate (`make api-gen`).

**Interfaces:**
- `enum AcquisitionGrain { MONTH QUARTER }`; `newCustomers(filter: SalesFilter, grain: AcquisitionGrain = MONTH): [AcquisitionPoint!]!` dengan `AcquisitionPoint { periodStart: Date!, country: String!, newCustomers: Int!, returningCustomers: Int! }` dari `marts.customer_acquisition_monthly`; `filter.from/to` memilih periode yang `period_start` di antara awal periode `from` dan `to`; `filter.countries` menyaring negara (maks 50, aturan sama dengan API lain); urut `period_start` naik lalu `country` A-Z; jendela kosong -> `[]`.
- `countryRetention: [CountryRetention!]!` dengan `CountryRetention { country, customers: Int!, repeatCustomers: Int!, repeatRatePct: Float!, ordersPerCustomer: Float!, segments: [CountrySegment!]! }`, `CountrySegment { segment, customers: Int!, revenue: Decimal! }`; urut `customers` turun lalu negara; statis (tanpa filter).
- `rejectReasons(runId: ID): RejectSummary!` dengan `RejectSummary { runId: ID!, raw: Int, processed: Int, rejected: Int, reasons: [RejectReason!]!, detailRecorded: Boolean! }`, `RejectReason { reason: String!, rows: Int!, sharePct: Float!, quantity: Decimal, revenue: Decimal }`; tanpa `runId` -> run terbaru yang punya baris di `ops.reject_reasons`; `runId` yang ada tetapi tanpa rincian -> `detailRecorded=false`, `reasons=[]` (bukan galat, bukan nol palsu); `runId` tak dikenal -> `NOT_FOUND`-setara yang dipakai API lain (ikuti pola `dataQuality`).
- Bobot kompleksitas: `newCustomers`, `countryRetention`, `rejectReasons` = ExpensiveFieldCost/OpsFieldCost sesuai sifatnya (baca mart = ExpensiveFieldCost; ops = OpsFieldCost); alias banjir ditolak (tes).

- [ ] Tes gagal dulu (DB nyata; fixture dengan `bi-test-*`; mart nyata untuk tes yang membaca `marts.*`): `newCustomers` MONTH vs QUARTER pada data nyata (jumlah `newCustomers` seluruh periode = 5852), filter negara, jendela kosong, `from>to`; `countryRetention` jumlah `customers` = pelanggan teridentifikasi dan `segments` tiap negara berjumlah `customers` negara itu; `rejectReasons` run terbaru, run tanpa rincian, run tak dikenal, dan `sharePct` berjumlah ~100.
- [ ] Implementasi, `make api-gen`, `make api-test` (semua hijau), cek web (`npx tsc --noEmit`, `npm test`). Cocokkan 3 angka dengan psql (laporkan query dan hasil).

### Task P6a: Tool MCP: get_top_products diperluas dan compare_periods

**Files:** Modify `api/internal/mcp/tools/summary.go` (+ test); Create `api/internal/mcp/tools/periods.go` (+ `periods_test.go`).

**Interfaces:**
- Consumes: P1 `ComparePeriodsCountry`, `PeriodDelta`; P3 operasi `ProductComparison` dan `TopProducts(sort)`; `CountrySummary` (dokumen yang ada di `country.go`; baca konstanta tanpa menyalin; bila perlu ekspor dalam paket).
- Produces: `get_top_products` + argumen `sort` (`revenue|units|orders|customers`, bawaan `revenue`; divalidasi sebelum API) dan hasil memuat `orders`, `customers`, `maxOrderUnits`, `maxOrderUnitsSharePct`, `bulkDriven`; `registerPeriodsTools(s, c)` dengan tool `compare_periods(entity: product|country, a_from, a_to, b_from, b_to: YYYY-MM-DD wajib; country?: string (hanya untuk entity=product; untuk entity=country diisi -> ToolError jelas); sort: diff|pct|revenue_b|rank_change default diff; limit 1..100 default 20)`; validasi lebih dulu: keempat tanggal, `a_from<=a_to`, `b_from<=b_to`, entity, sort, limit (tes `calls==0`); entity=country -> dua panggilan `CountrySummary` (jendela A dan B) lalu `ComparePeriodsCountry`; entity=product -> satu panggilan `ProductComparison` (a, b dengan `countries` bila `country` diisi, `first=limit`, `sort`); hasil `data = {entity, windowA, windowB, rows:[{key,name,revenueA,revenueB,diff,pctChange,rankA,rankB,rankChange}]}`; provenance: `from`=min dari a_from,b_from, `to`=maks dari a_to,b_to, `partialPeriods` true bila salah satu jendela menyentuh akhir data (turunkan dari `kpis.isPartial` pada dokumen yang dipakai: tambahkan selection `kpis(filter:$filter){isPartial}` seperti pola R12 hanya bila biayanya muat; jika tidak, set true bila `*_to >= dataTo` dengan `dataTo` dari satu panggilan `Kpis`; pilih yang paling sederhana dan benar, jelaskan di laporan).
- Operasi baru wajib masuk `documents_test.go` (validasi skema + kompleksitas <= 400, nilai dipatok).

- [ ] Tes gagal dulu: `get_top_products` sort tak dikenal -> IsError tanpa API; sort dikirim sebagai enum GraphQL huruf besar; hasil memuat `bulkDriven` apa adanya; `compare_periods` country: selisih/persen/peringkat persis, negara hanya di satu jendela; product: variabel `a`/`b` yang dikirim (assert via `lastVars`), `country` meneruskan `countries`; semua validasi tanpa panggilan API; entity=country dengan `country` -> galat; `from>to` jendela; A=0 -> `pctChange` null di JSON.
- [ ] Implementasi; `go test ./internal/mcp/... -race -count=1`.

### Task P6b: Tool MCP: get_new_customers, get_country_retention, get_rejects_by_reason

**Files:** Create `api/internal/mcp/tools/acquisition.go`, `retention.go`, `rejects.go` (+ tes masing-masing).

**Interfaces:**
- Consumes: P5 operasi `NewCustomers`, `CountryRetention`, `RejectReasons`; `FilterArgs`; `OkResult`/`ErrResult`.
- Produces (dua fungsi registrasi, satu per berkas atau digabung sesuai ukuran; nama `registerAcquisitionTools(s, c)`, `registerRetentionTools(s, c)` dan `registerRejectsTools(s, c)`):
  - `get_new_customers(from?, to?, country?: string, grain: month|quarter default month)` -> `data` = baris `{periodStart, country, newCustomers, returningCustomers}` ditambah `totals: {newCustomers, returningCustomers}` yang dijumlahkan di MCP; deskripsi menjelaskan: negara = negara transaksi pertama pelanggan; returning kuartal tidak dijumlahkan antar baris lintas periode; "pelanggan aktif" ≠ "pelanggan baru"; periode kalender; hanya pelanggan teridentifikasi. Tanggal divalidasi (`FilterArgs.validate`), `grain` divalidasi sebelum API; `country` kosong = semua.
  - `get_country_retention(country?: string)` -> baris `{country, customers, repeatCustomers, repeatRatePct, ordersPerCustomer, segments[]}`; `country` menyaring (case-insensitive, trim) di MCP; negara tak ada -> ToolError "Negara tidak ditemukan"; provenance menyebut statis dan `thinCountries` (< 10 pelanggan).
  - `get_rejects_by_reason(run_id?: string)` -> `{runId, raw, processed, rejected, reasons[], detailRecorded}`; `detailRecorded=false` -> `provenance.note` = "Rincian penolakan belum direkam untuk run ini (jalankan ulang tahap clean)"; `data` tetap dikembalikan; jumlah `reasons.rows` dicek = `rejected` bila keduanya ada, bila tidak sama `note` memberi peringatan (jangan mengarang).
- Dokumen GraphQL baru wajib masuk `documents_test.go` (validasi skema + kompleksitas).

- [ ] Tes gagal dulu untuk tiap tool: argumen persis ke API (`lastVars`), validasi sebelum API (`calls==0`), total dijumlahkan benar, `grain` enum, negara tak ada, `detailRecorded=false` (IsError false, note terisi), jumlah alasan != rejected -> note peringatan, null/kosong dari API -> hasil "tidak ada data" yang jelas, bukan nol palsu.
- [ ] Implementasi; `go test ./internal/mcp/... -race -count=1`.

### Task P7: Perakitan, dokumen, dan bukti pada data asli

**Files:** Modify `api/internal/mcp/tools/register.go`, `api/internal/mcp/server_test.go`, `api/internal/mcp/glossary.md`, `api/internal/mcp/prompts.go` (hanya bila prompt perlu menyebut tool baru), `docs/mcp.md`, `CLAUDE.md`, `PLAN.md`, `.env.example` (tidak perlu), kontrak/dokumen mart bila perlu.

- [ ] `Register` memanggil kelompok baru; `TestToolsListHas17ReadOnly` diganti `TestToolsListHas21ReadOnly` dengan 21 nama persis (17 lama + `get_new_customers, compare_periods, get_country_retention, get_rejects_by_reason`); semua `ReadOnlyHint` dan Description tidak kosong.
- [ ] `glossary.md`: definisi pelanggan baru/returning, negara pelanggan, bulk-driven, periode kalender, retensi statis, penolakan per alasan; hapus klaim "RFM per negara tidak tersedia" bila kini tersedia.
- [ ] Bukti pada data asli lewat klien MCP sekali pakai di scratchpad (bukan di repo), server di port 28191 dengan `MCP_AUTH=none`: panggil keempat tool baru dan tiga perluasan; cocokkan dengan psql (laporkan query + hasil): total pelanggan baru = 5852, pelanggan baru UK per tahun, perbandingan produk UK 2010 vs 2011 (3 produk), top negara menurut customers, `get_rejects_by_reason` jumlah = raw - processed, PAPER CRAFT, LITTLE BIRDIE `bulkDriven`, daftar potret RFM di `get_data_coverage`. Tempel sebagai bukti di `docs/mcp.md` (apa adanya).
- [ ] Dokumen: `docs/mcp.md` (21 tool, tabel, definisi, batas), `CLAUDE.md` (satu paragraf status jujur: apa terbukti dengan angka, apa belum; jangan menyatakan fitur lain ada), `PLAN.md` (satu baris perubahan). Jalankan `make dbt-build`, `make api-test`, `make web-test`, `cd api && go vet ./... && gofmt -l .`; laporkan hasil persis; hitung ulang jumlah fungsi tes MCP dengan `grep -c '^func Test'`.
