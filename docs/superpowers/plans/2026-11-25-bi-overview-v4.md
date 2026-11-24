# BI Irisan 2: Overview v4 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun halaman Overview sesuai desain pemilik (v4) dengan data asli: KPI + delta tahun lalu, tren, segmentasi RFM, revenue per negara, produk teratas, dan peta heksagon, memakai tema Chakra tanpa warna hardcode.

**Architecture:** dbt menambah `marts.customer_rfm` (aturan di spec). API Go menambah `QUARTER`, `kpis.yoy`, `countrySummary`, `topProducts`, `rfmSegments` (read-only, cache, batas kompleksitas yang ada). Web mengganti shell dan halaman Overview, dengan satu berkas tema Chakra sebagai satu-satunya tempat literal warna.

**Tech Stack:** dbt-postgres, Go 1.25 (gqlgen, pgx), React 19 + Chakra UI 3.38 + ECharts 6.1 + React Query, Vitest; baru: `d3-geo`, `topojson-client`, `world-atlas`.

**Spec:** `docs/superpowers/specs/2026-11-25-bi-overview-v4-design.md` (dan irisan 1: `2026-11-24-bi-go-react-design.md`). Desain pemilik: proyek Claude Design `9e6523d8-1ccb-4884-ab33-ffb6cbd12e0b`, berkas `Retail BI Overview v4.dc.html` dan `hexmap.html` (dibaca lewat `DesignSync` `get_file`; hanya baca, jangan menulis ke proyek itu). `/Users/santoadji21/Playground/modern-charts/app/src/charts/maps/hex-world.tsx` adalah contoh peta pemilik (pola `color-mix` dengan CSS var; jangan menyalin Tailwind atau `--pal-*`).

## Global Constraints

- Warna, radius, bayangan, font hanya lewat token Chakra; tidak ada `#hex`, `rgb(`, `rgba(`, `hsl(` di `web/src` selain `web/src/theme/**` dan `*.test.*` (Task 7 membuat tesnya; Task 8-14 harus tetap lolos).
- Revenue = string `Decimal`; frontend tidak menjumlah, tidak mengonversi ke float untuk teks. `Number()` hanya untuk koordinat plotting.
- `customers` tidak pernah dijumlahkan antar periode atau antar negara. Total pelanggan segmen RFM dijumlah karena segmen saling lepas (satu pelanggan satu segmen).
- Angka desain (£18,76M, delta, nilai negara/produk, tabel RFM Power BI) tidak boleh muncul. Total revenue data saat ini 17068582.72.
- Teks UI Indonesia; kode dan identifier Inggris (`snake_case` untuk kolom SQL).
- Role `bi_readonly` (SELECT pada `marts`, `ops`), tanpa mutation, pesan error generik, batas kompleksitas/kedalaman yang ada, `statement_timeout=8000`.
- Port: API 28090, web 25173, Postgres 15432 (loopback).
- Versi dependensi baru ditulis persis (tanpa `^`), lockfile ikut di-commit.
- Commit: pesan singkat Indonesia, baris terakhir persis `Co-Authored-By: Group 1 DE Advanced <kelompok-1>` (aturan `CLAUDE.md`, mengalahkan trailer bawaan). Jangan commit `data/` atau `.env`.
- Tidak ada merge atau push ke remote.

## Review Focus

1. Nama negara dataset tanpa poligon atlas (`Unspecified`, `European Community`, `Channel Islands`) dan nama berbeda (`EIRE`, `USA`, `RSA`): daftar tetap tampil, peta tidak error, tidak ada heksagon palsu. -> Task 13 (peta) dan Task 12 (daftar).
2. Jendela tahun lalu di luar data (tampilan awal = seluruh data): delta `null` tampil "–", bukan 0% atau NaN. -> Task 3 (API) dan Task 10 (KPI).
3. Filter tanpa hasil (negara tanpa penjualan di rentang itu): `countrySummary`/`topProducts` kosong, UI menampilkan keadaan kosong, bukan error. -> Task 4, 5, 12.
4. Semua chip segmen dimatikan: donat, legenda, ringkasan menampilkan keadaan kosong tanpa pembagian nol. -> Task 11.
5. Nama produk/negara panjang dan produk layanan (`POSTAGE`, `DOTCOM POSTAGE`) tidak merusak layout atau daftar teratas. -> Task 5, 12.
6. Mode gelap: tiap token semantik punya nilai terang dan gelap, grafik membaca warna aktual saat mode berubah. -> Task 7 dan Task 9.
7. Pelanggan RFM (teridentifikasi) lebih sedikit dari `kpis.customers` bila ada transaksi tanpa ID: UI menyebutnya, tidak menyamakan. -> Task 6 dan Task 11.

## File Structure

- `dbt/models/marts/customer_rfm.sql`, `dbt/models/marts/schema.yml` (+tes), `dbt/tests/recon_rfm.sql`, `contracts/mart_customer_rfm.odcs.yaml`
- `api/graph/schema.graphqls`, `api/internal/store/{trend.go,kpis.go,country.go,products.go,rfm.go,cache.go}` + tes, `api/internal/graph/schema.resolvers.go`
- `web/src/theme/{index.ts,tokens.ts,theme.test.ts,no-literal-colors.test.ts}`; `web/src/app/{providers.tsx,Layout.tsx,Header.tsx}`; `web/src/graphql/*.graphql`, `web/src/gql/hooks.ts`; `web/src/lib/{format.ts,chart.ts,atlasNames.ts,hex.ts,rfm.ts,serviceCodes.ts}`; komponen baru di `web/src/components/overview/`; `web/src/pages/Overview.tsx`.

---

### Task 1: dbt `customer_rfm` + kontrak + rekonsiliasi

**Files:**
- Create: `dbt/models/marts/customer_rfm.sql`, `dbt/tests/recon_rfm.sql`, `contracts/mart_customer_rfm.odcs.yaml`
- Modify: `dbt/models/marts/schema.yml`, `pipeline/src/retail_pipeline/run.py` (`REQUIRED_DBT_TESTS`), tes pipeline yang menghitung jumlah kontrak/tes bila ada

**Interfaces:**
- Produces: `marts.customer_rfm(customer_key, customer_id, last_order, orders, revenue, recency_days, r_score, f_score, m_score, segment)`; `segment` salah satu dari `Champions`, `New Customers`, `Loyal Customers`, `At Risk`, `Lost`, `Needs Attention`.

- [ ] **Step 1: Tulis tes dbt dulu** di `schema.yml` untuk `customer_rfm`: `unique`+`not_null` pada `customer_key`; `accepted_values` pada `segment` (enam nilai di atas); `accepted_values` 1–5 untuk tiga skor; `expression_is_true` `recency_days >= 0`. Tulis `dbt/tests/recon_rfm.sql` (tes singular, gagal bila ada baris): `count(*)` dan `sum(revenue)` `customer_rfm` harus sama dengan `customer_summary`. Jalankan `make dbt-build`; harapan: gagal karena model belum ada.
- [ ] **Step 2: Implementasi `customer_rfm.sql`** dari `customer_summary` (grain 1 baris per pelanggan, tanpa pelanggan tanpa ID). `ref_date = (select max(date_key) from fact_sales)`; `recency_days = ref_date - last_order`; skor memakai `ntile(5)` dengan urutan dan pemecah tie sesuai spec keputusan 2 (recency: `order by recency_days desc, customer_id`; frequency: `order by orders, customer_id`; monetary: `order by revenue, customer_id`). `segment` dengan satu `CASE` berurutan persis keenam aturan di spec (aturan pertama yang cocok menang).
- [ ] **Step 3: Kontrak** `mart_customer_rfm.odcs.yaml` meniru gaya `mart_customer_summary.odcs.yaml` (skema, PK, `segment` accepted values, versi 1.0.0). Tambahkan `recon_rfm` ke `REQUIRED_DBT_TESTS` di `run.py`.
- [ ] **Step 4: Verifikasi.** `make dbt-build` hijau (termasuk `recon_rfm`); `uv run pytest -q` lulus; query manual: `select segment, count(*), sum(revenue) from marts.customer_rfm group by 1` menjumlah ke `count(*)` dan `sum(revenue)` `customer_summary`. Catat distribusi segmen di laporan (bila satu segmen kosong atau mendominasi >60%, laporkan, jangan ubah aturan sendiri). Jalankan `make run` sekali penuh dan pastikan tahap `validate_contract_marts` dan `reconcile` lulus.
- [ ] **Step 5: Commit** `git add dbt contracts pipeline && git commit -m "Tambah mart customer_rfm dengan kontrak dan rekonsiliasi"`.

---

### Task 2: Grain `QUARTER` pada `salesTrend`

**Files:**
- Modify: `api/graph/schema.graphqls` (enum `TimeGrain` tambah `QUARTER`), `api/internal/store/trend.go` (`factSQL`), `web/src/lib/url.ts` bila perlu nanti (Task 10); jalankan `make api-gen`
- Test: `api/internal/store/trend_test.go`

**Interfaces:**
- Produces: `model.TimeGrainQuarter`; titik dengan `period` `YYYY-Qn`, `periodStart`=awal kuartal, `periodEnd`=akhir kuartal.

- [ ] **Step 1: Tes gagal dulu**: `TestTrendQuarterMatchesFact` (jumlah revenue titik = `SUM(fact_sales.revenue)`; tiap titik sama dengan `SUM` fakta di `[ps, pe]`), `TestTrendQuarterPartialEdges` (kuartal 2009-Q4 dan 2011-Q4 `isPartial=true`, kuartal tengah false), `TestTrendQuarterLastYear` (`compareLastYear=true`: 2011-Q1 punya `lastYearRevenue` = fakta 2010-Q1 bergeser 364 hari, kuartal 2010-Q1 dan awal punya `null`).
- [ ] **Step 2: Implementasi** `model.TimeGrainQuarter` di `factSQL` lewat `factPoints` memakai `date_trunc('quarter', f.date_key)`; tidak ada jalur curated. Jalankan `make api-gen` (struct `Resolver` di `deps.go` tidak ditimpa).
- [ ] **Step 3: Verifikasi** `make api-test` hijau; commit `Tambah grain QUARTER pada salesTrend`.

---

### Task 3: `kpis.yoy`

**Files:**
- Modify: `api/graph/schema.graphqls`, `api/internal/store/kpis.go`, `api/internal/store/cache.go` (`cloneKpis`), `api/internal/graph/server.go` (bobot kompleksitas bila perlu)
- Test: `api/internal/store/kpis_test.go`

**Interfaces:**
- Produces: `type KpiYoy { revenuePct: Float, ordersPct: Float, customersPct: Float, avgOrderValuePct: Float }` dan `Kpis.yoy: KpiYoy!` (selalu ada, nilainya `null` bila tidak tersedia).
- Aturan: jendela `[From, To]` efektif (sudah dipotong rentang data) dibandingkan dengan `[ly_date(From), ly_date(To)]` dari `dim_retail_calendar`; tersedia hanya bila seluruh jendela LY di dalam `[DataFrom, DataTo]` dan nilai LY > 0; persen = `(sekarang - LY) / LY * 100`. `customers` LY dihitung `COUNT(DISTINCT)` langsung pada jendela LY, tidak dijumlah. Filter negara ikut kedua jendela.

- [ ] **Step 1: Tes gagal dulu**: `TestKpisYoyUnfilteredIsNull` (seluruh data: semua `null`), `TestKpisYoyMatchesDirect` (rentang 2011-01-01..2011-11-30: tiap persen sama dengan hitungan langsung dari `fact_sales` pada jendela 364 hari, termasuk `customersPct` dari distinct), `TestKpisYoyCountryFilter`, `TestKpisYoyLyEmptyIsNull` (negara tanpa penjualan di jendela LY -> null, bukan Inf).
- [ ] **Step 2: Implementasi** di `Store.Kpis` (satu query tambahan atau CTE); perbarui `cloneKpis` dan kunci cache; `make api-gen`.
- [ ] **Step 3: Verifikasi** `make api-test`; commit `Tambah delta tahun lalu pada kpis`.

---

### Task 4: `countrySummary`

**Files:**
- Create: `api/internal/store/country.go`, `api/internal/store/country_test.go`
- Modify: `api/graph/schema.graphqls`, `api/internal/graph/schema.resolvers.go`, `api/internal/store/cache.go` (metode `Cache.CountrySummary` memakai `cacheGet`, kunci = `filterKey` + nama query)

**Interfaces:**
- Produces: `func (s *Store) CountrySummary(ctx context.Context, f *model.SalesFilter) ([]*model.CountryStat, error)`; `CountryStat { country: String!, revenue: Decimal!, orders: Int!, customers: Int!, sharePct: Float!, yoyPct: Float }`.
- Aturan: abaikan `filter.countries` (negara terpilih hanya disorot UI); urut `revenue desc, country`; semua negara di rentang (UI memotong 8 teratas); `sharePct` = revenue negara / total revenue jendela × 100; `yoyPct` memakai aturan jendela LY dari Task 3 per negara (null bila tidak tersedia).

- [ ] **Step 1: Tes gagal dulu**: `TestCountrySummarySumsToFact` (jumlah revenue semua negara = `SUM(fact_sales.revenue)` di jendela yang sama; `sharePct` berjumlah 100 ± 0,01), `TestCountrySummaryIgnoresCountriesFilter`, `TestCountrySummaryDateWindow`, `TestCountrySummaryEmptyWindow` (rentang tanpa baris -> slice kosong, bukan error), `TestCountrySummaryYoy`.
- [ ] **Step 2: Implementasi** + resolver + cache; `make api-gen`.
- [ ] **Step 3: Ukur** waktu query pada data penuh (harus jauh di bawah 8 s; laporkan angkanya). Commit `Tambah query countrySummary`.

---

### Task 5: `topProducts`

**Files:**
- Create: `api/internal/store/products.go`, `api/internal/store/products_test.go`
- Modify: `api/graph/schema.graphqls`, resolvers, `cache.go`

**Interfaces:**
- Produces: `func (s *Store) TopProducts(ctx context.Context, f *model.SalesFilter, first int, excludeServiceCodes bool) ([]*model.ProductStat, error)`; `ProductStat { stockCode: String!, description: String!, units: Int!, revenue: Decimal!, sharePct: Float! }`; `serviceCodePatterns` (konstanta tunggal) berisi kode di spec keputusan 4.
- Aturan: dari `fact_sales` + `dim_product`, mengikuti filter penuh (termasuk negara); `first` dibatasi 1..50; urut `revenue desc, stock_code`; `sharePct` = revenue produk / total revenue seluruh jendela (semua produk, termasuk kode layanan) × 100.

- [ ] **Step 1: Tes gagal dulu**: `TestTopProductsExcludesServiceCodes` (default: tidak ada `POST`, `DOT`, `M`, `GIFT_*`, `DCGS*` di hasil; `excludeServiceCodes=false` memuatnya), `TestTopProductsMatchesFact` (revenue tiap produk = `SUM` langsung), `TestTopProductsCountryFilter`, `TestTopProductsFirstBounds` (0 dan 1000 ditolak/di-clamp sesuai gaya validasi `ResolveFilter`), `TestTopProductsEmptyWindow`.
- [ ] **Step 2: Implementasi** + resolver + cache; `make api-gen`; ukur waktu; commit `Tambah query topProducts`.

---

### Task 6: `rfmSegments`

**Files:**
- Create: `api/internal/store/rfm.go`, `api/internal/store/rfm_test.go`
- Modify: schema, resolvers, `cache.go`

**Interfaces:**
- Produces: `func (s *Store) RfmSegments(ctx context.Context) (*model.RfmSummary, error)`; tipe di spec bagian "Kontrak API". Segmen diurut nama (A–Z); `asOf` = `max(date_key)` fakta; `revenueSharePct` terhadap total revenue pelanggan teridentifikasi; `revenuePerCustomer` = revenue/pelanggan (string, 2 desimal).

- [ ] **Step 1: Tes gagal dulu**: `TestRfmSegmentsPartition` (`sum(customers)` = `count(*)` `customer_rfm` = `count(*)` `customer_summary`; `totalRevenue` = `sum(customer_summary.revenue)`), `TestRfmSegmentsAllSixPresent` (bila salah satu kosong pada data asli, tes mengakui dengan `t.Logf`, bukan gagal; segmen kosong tetap muncul dengan 0 agar UI stabil), `TestRfmSharesSumTo100`.
- [ ] **Step 2: Implementasi** + resolver + cache; `make api-gen`; commit `Tambah query rfmSegments`.

---

### Task 7: Tema Chakra dan larangan literal warna

**Files:**
- Create: `web/src/theme/{index.ts,tokens.ts}`, `web/src/theme/theme.test.ts`, `web/src/theme/no-literal-colors.test.ts`
- Modify: `web/src/app/providers.tsx`, `web/src/test/helpers.tsx`, `web/src/app/Layout.test.tsx` (pakai `system` baru), `web/index.html` (tautan Google Fonts `Instrument Sans` 400/500/600; fallback `system-ui`)

**Interfaces:**
- Produces: `export const system = createSystem(defaultConfig, defineConfig({ theme: { tokens, semanticTokens, ... } }))` dari `web/src/theme/index.ts`. Token semantik (tiap satu bernilai `{ base, _dark }`): `bg.canvas`, `bg.panel`, `bg.subtle`, `fg.default`, `fg.muted`, `border.subtle`, `accent.solid`, `accent.subtle`, `accent.fg`, `delta.up.fg/bg`, `delta.down.fg/bg`, `partial.fill/stroke`, `avgline`, `heat.low`, `heat.high`, `map.land`, `rfm.champions|loyal|new|attention|atRisk|lost`, `ly.from/to` (gradien batang tahun lalu), `bar.from/to` (gradien batang revenue). Radius `card`(22px–24px sesuai desain), `chip`, `pill`; bayangan `card`, `pop`.
- Catatan: nilai warna mentah di desain (`#1f5fe0` aksen, kanvas `#eceef5`, panel putih, delta hijau/merah, palet RFM `#285e61 #38b2ac #90cdf4 #2b6cb0 #ecc94b #b7791f`) dipetakan ke token ini; hanya berkas `tokens.ts` yang boleh memuat literalnya.

- [ ] **Step 1: Tes gagal dulu**: `theme.test.ts` (setiap token semantik yang tercantum di atas ada, dan punya nilai terang dan gelap; enam token `rfm.*` berbeda satu sama lain), `no-literal-colors.test.ts` (membaca semua `web/src/**/*.{ts,tsx,css}` kecuali `src/theme/**`, `src/gql/generated.ts`, `*.test.*`; gagal bila ada `#[0-9a-fA-F]{3,8}\b`, `rgba?\(`, `hsla?\(`; pesan menyebut berkas:baris). Jalankan: tes kedua gagal karena `src/lib/chart.ts` memuat `#2b6cb0` dan `#dd6b20`.
- [ ] **Step 2: Implementasi tema**; ganti `defaultSystem` dengan `system` di provider dan helper tes. Warna di `src/lib/chart.ts` baru dipindahkan di Task 9, jadi tes literal sementara mengecualikan tepat satu berkas itu lewat konstanta `KNOWN_DEBT = ['src/lib/chart.ts']` yang dihapus di Task 9.
- [ ] **Step 3: Verifikasi** `make web-test` hijau (tes yang ada tetap lulus dengan tema baru); `npm run typecheck`; commit `Tambah tema Chakra dan larangan literal warna`.

---

### Task 8: Hook, dokumen GraphQL, format ringkas, shell header

**Files:**
- Create: `web/src/graphql/{countrySummary,topProducts,rfmSegments}.graphql`, `web/src/app/Header.tsx`, `web/src/app/Header.test.tsx`, `web/src/lib/rfm.ts`, `web/src/lib/serviceCodes.ts` (kosong dulu bila tak dipakai: jangan buat), tes `format`
- Modify: `web/src/graphql/kpis.graphql` (+`yoy`), `web/src/gql/hooks.ts` (+`useCountrySummaryQuery`, `useTopProductsQuery`, `useRfmSegmentsQuery`), `web/src/gql/generated.ts` (`npm run codegen`), `web/src/lib/format.ts`, `web/src/lib/url.ts` (grain), `web/src/app/Layout.tsx`, `web/src/pages/PipelineDq.tsx` (hanya gaya token), tes yang terdampak

**Interfaces:**
- Produces: `formatCompactDecimal(value: string, opts?: { prefix?: string }): string` (aritmetika bilangan bulat pada sen, tanpa float; ≥ 1.000.000 -> `£17,07M` dua desimal koma; < 1.000.000 -> `£579K` dibulatkan; < 1.000 -> angka biasa); `formatPercent` yang ada dipakai untuk delta (`null` -> `–`); `RFM_SEGMENTS: readonly { name: string; token: string; label: string }[]` di `lib/rfm.ts` (nama API -> token `rfm.*` -> label UI); grain URL hanya `MONTH | QUARTER | YEAR`, nilai lain di URL dipaksa `MONTH` (perbarui `GRAIN_LABEL` dan tes `url.test.ts`).
- Layout baru: header atas (logo "R" + "Retail BI", navigasi Overview dan Pipeline & DQ dengan tautan yang membawa filter, "Data {dataFrom} → {dataTo}", `PartialBadge`, penunjuk "Pipeline sehat" bila run terbaru `SUCCESS`, selain itu "Pipeline bermasalah"/"Pipeline berjalan"), tanpa sidebar. Nilai penunjuk dari `usePipelineRunsQuery({ last: 1 })`; bila gagal dimuat, tampil "Status pipeline tidak tersedia".

- [ ] **Step 1: Tes gagal dulu**: `format.test.ts` (`"17068582.72"` -> `"£17,07M"`, `"579465.01"` -> `"£579K"`, `"999.50"` -> `"£999,5"` atau pembulatan yang Anda tetapkan dan dokumentasikan di tes, `"0"` -> `"£0"`, `"-1234567.00"` -> `"-£1,23M"`); `Header.test.tsx` (tautan membawa query string filter; tiga keadaan status; status gagal dimuat); `url.test.ts` (`grain=DAY` di URL -> `MONTH`).
- [ ] **Step 2: Implementasi**; jalankan `npm run codegen` (API tidak perlu hidup bila codegen membaca `api/graph/schema.graphqls`; bila codegen butuh endpoint, jalankan `make bi-up`).
- [ ] **Step 3: Verifikasi** `make web-test`, `npm run typecheck`, `npm run build`; commit `Ganti sidebar dengan header, tambah hook dan format ringkas`.

---

### Task 9: Grafik tren bertema (batang bulat, tahun lalu, rata-rata, parsial)

**Files:**
- Create: `web/src/lib/useChartColors.ts` + tes
- Modify: `web/src/lib/chart.ts`, `web/src/lib/chart.test.ts`, `web/src/components/TrendChart.tsx`, `TrendChartCanvas.tsx`, `TrendChart.test.tsx`; hapus `KNOWN_DEBT` di `no-literal-colors.test.ts`

**Interfaces:**
- Produces: `useChartColors(names: readonly string[]): Record<string, string>` mengembalikan warna aktual (string) dari token semantik, dihitung dari `getComputedStyle` pada elemen akar dan dihitung ulang ketika kelas/atribut mode warna di `documentElement` berubah (MutationObserver); `buildTrendOption(points, opts: { compareLastYear: boolean; palette: TrendPalette })`.
- Bentuk (desain): batang revenue rounded dengan gradien `bar.from -> bar.to`; batang tahun lalu `ly.from -> ly.to` berdampingan lebih tipis bila `compareLastYear`; batang parsial berisi `partial.fill` bergaris putus `partial.stroke`; garis rata-rata putus-putus `avgline` dengan label "Rata-rata {formatCompactDecimal}" dihitung dari titik yang ada (satu-satunya agregasi frontend yang diizinkan: rata-rata untuk garis, dihitung dari string lewat helper berbasis `BigInt` sen); sumbu Y berlabel `1M`, `2M`, dan seterusnya; judul kartu "Revenue per bulan/kuartal/tahun" + total jendela (`formatCompactDecimal` dari `kpis.revenue`, diteruskan sebagai prop).

- [ ] **Step 1: Tes gagal dulu**: `chart.test.ts` (opsi memuat seri `Revenue` dengan batang parsial bertanda `borderType: 'dashed'`; seri `Tahun lalu` hanya bila `compareLastYear`; `markLine` rata-rata ada dan nilainya sama dengan rata-rata titik; titik `lastYearRevenue === null` menjadi celah, bukan 0; tidak ada literal warna di berkas); `useChartColors.test.ts` (membaca token; mengganti kelas mode gelap di `documentElement` memicu nilai baru); `TrendChart.test.tsx` (legenda "Revenue", "Parsial", "Rata-rata", "Tahun lalu" sesuai toggle; deskripsi aksesibilitas dan tabel data yang sudah ada tetap lulus).
- [ ] **Step 2: Implementasi** dan hapus `KNOWN_DEBT`.
- [ ] **Step 3: Verifikasi** `make web-test`, `npm run typecheck`; commit `Tema grafik tren dari token dan tampilkan rata-rata`.

---

### Task 10: Filter bar v4 dan kartu KPI

**Files:**
- Create: `web/src/components/overview/{FilterBarV4.tsx,CountryMenu.tsx,KpiCardsV4.tsx}` + tes; `web/src/components/Flag.tsx` + tes
- Modify: `web/src/lib/countries.ts` (kode ISO untuk bendera, sesuai 21 negara desain bila ada, selain itu tanpa bendera); hapus `FilterBar.tsx`/`KpiCards.tsx` lama beserta tesnya bila sudah tergantikan sepenuhnya

**Interfaces:**
- Consumes: store filter (`from,to,grain,countries,compareLastYear`) dari irisan 1; `DateRangePicker` yang ada (tetap input tanggal bawaan, tetap komponen terpisah); `RFM_SEGMENTS`.
- Produces: `FilterBarV4({ min, max, activeSegments, onToggleSegment })`: grain tiga tombol (Bulanan/Kuartal/Tahunan), dua input tanggal, menu Negara (cari, centang, bendera, badge jumlah atau "Semua", tombol "Selesai"), chip RFM (state `activeSegments` milik halaman, bukan URL), toggle "Bandingkan tahun lalu" (tooltip: geseran 364 hari), "Atur ulang" (mengembalikan juga segmen). `KpiCardsV4({ kpis, championsShare })`: empat kartu (Total Pelanggan, Total Revenue, Rata-rata nilai order, Porsi Revenue Champions); delta dari `kpis.yoy` (naik/turun/`–`); kartu Champions tanpa delta dan berlabel "pelanggan teridentifikasi".
- `Flag({ country })`: gambar `https://flagcdn.com/w40/{iso}.png`, `alt=""`, disembunyikan saat `onError`; negara tanpa kode ISO tidak menampilkan gambar.

- [ ] **Step 1: Tes gagal dulu**: grain tombol mengubah store; menu negara: cari "ger" menyaring, centang memperbarui `countries` ternormalisasi dan badge, "Negara tidak ditemukan" saat kosong; chip segmen memanggil callback dan tampil nonaktif; "Atur ulang" mengosongkan store; KPI: `yoy.revenuePct` 12.5 -> "▲ 12,5%" (kelas token naik), -3.2 -> turun, `null` -> "–"; kartu Champions tidak punya delta; `Flag` menyembunyikan gambar saat error.
- [ ] **Step 2: Implementasi** dengan token saja (tes literal warna harus tetap lulus).
- [ ] **Step 3: Verifikasi** `make web-test`; commit `Bangun filter bar dan kartu KPI v4`.

---

### Task 11: Donat RFM, legenda, dan ringkasan segmen

**Files:**
- Create: `web/src/components/overview/{RfmDonut.tsx,RfmSummaryPanel.tsx}` + tes

**Interfaces:**
- Consumes: `useRfmSegmentsQuery` (`RfmSummary`), `activeSegments: ReadonlySet<string>`.
- Produces: `RfmDonut({ rfm, active })` (SVG, busur dari persen pelanggan segmen aktif; total di tengah "Total Pelanggan" = jumlah pelanggan segmen aktif; legenda persen; segmen nonaktif redup, persen "–"); `RfmSummaryPanel({ rfm, active })` (pita proporsi revenue + kartu per segmen: revenue ringkas, `revenueSharePct`, pelanggan, revenue per pelanggan, lencana "Terbesar" pada revenue tertinggi di antara segmen aktif; catatan tetap: "Segmentasi dihitung atas seluruh data per {asOf} dan tidak mengikuti filter tanggal/negara; hanya pelanggan teridentifikasi").
- Warna segmen dari token `rfm.*` lewat `RFM_SEGMENTS`; persen dihitung dari bilangan bulat pelanggan (boleh `Number`), revenue tetap string.

- [ ] **Step 1: Tes gagal dulu**: busur berjumlah penuh lingkaran untuk segmen aktif; semua chip mati -> pesan "Tidak ada segmen dipilih" tanpa NaN; satu segmen nonaktif mengubah total dan persen; kartu "Terbesar" jatuh pada segmen revenue terbesar yang aktif; catatan "pelanggan teridentifikasi" dan tanggal acuan tampil; 6 segmen API yang tak dikenal (nama baru) tidak membuat crash (diabaikan dengan token netral `bg.subtle`).
- [ ] **Step 2: Implementasi**; **Step 3**: `make web-test`; commit `Tampilkan donat dan ringkasan segmen RFM`.

---

### Task 12: Revenue per negara dan produk teratas

**Files:**
- Create: `web/src/components/overview/{CountryList.tsx,TopProducts.tsx}` + tes; `web/src/lib/titleCase.ts` + tes

**Interfaces:**
- Produces: `CountryList({ rows, selected })`: delapan negara teratas (`rows` sudah urut dari API), baris dengan bendera, nama (elipsis), "Porsi : x,x%", revenue ringkas, lencana delta (`null` -> "–"); negara terpilih tidak meredup, yang lain meredup bila ada pilihan. `TopProducts({ rows, scope })`: podium tiga teratas (urutan tampil 2-1-3 seperti desain: kolom tengah tertinggi), lima baris di bawahnya dengan bilah proporsional, `title` berisi nama penuh, teks "{sharePct} dari revenue"; total "total {n} produk" dihitung dari string revenue delapan baris lewat helper sen `BigInt` yang sama dengan Task 9; catatan kecil "Kode ongkir/biaya/voucher disembunyikan dari daftar produk". `titleCase(name)` meniru `tcase` desain (huruf kapital awal kata, termasuk setelah apostrof/tanda hubung).

- [ ] **Step 1: Tes gagal dulu**: daftar kosong -> keadaan kosong (bukan error); nama 80 karakter tidak memecah layout (kelas elipsis/`title`); delta null -> "–"; negara terpilih tak meredup; podium urutan 2-1-3 dengan peringkat 1 di tengah; kurang dari tiga produk tidak membuat crash; total 8 produk dari string desimal tepat (mis. `"310000.10" + "305000.20"` -> `"£615.000,30"` setelah format sesuai `formatDecimal`).
- [ ] **Step 2: Implementasi**; **Step 3**: `make web-test`; commit `Tampilkan revenue per negara dan produk teratas`.

---

### Task 13: Peta heksagon revenue per negara

**Files:**
- Create: `web/src/components/overview/HexMap.tsx`, `HexMap.test.tsx`, `web/src/lib/{hex.ts,hex.test.ts,atlasNames.ts,atlasNames.test.ts}`
- Modify: `web/package.json` + lockfile (`d3-geo`, `topojson-client`, `world-atlas` persis; tipe `@types/topojson-client`, `@types/d3-geo`, tidak ada `d3` penuh)

**Interfaces:**
- Produces: `atlasName(country: string): string | null` (`EIRE`->`Ireland`, `USA`->`United States of America`, `RSA`->`South Africa`, `Channel Islands`/`Unspecified`/`European Community` -> `null`, nama lain diteruskan); `heatFraction(revenue: string, max: string): number` (skala log pada nilai desimal string, 0..1, 0 bila revenue 0); `buildHexCells(...)` murni dan deterministik (grid pointy-top `R=5.6`, sel di darat diuji `geoContains` dengan prasaring `geoBounds`, proyeksi `geoNaturalEarth1`, Antartika dibuang) dengan hasil di-memo; `HexMap({ rows })` memuat atlas `world-atlas/countries-110m.json` lewat `import()` dinamis (chunk terpisah) dengan keadaan "Memuat peta…" dan "Peta gagal dimuat".
- Aturan jujur (spec keputusan 5): satu warna per negara = `color-mix(in srgb, <heat.high> N%, <heat.low>)` dari `heatFraction`; negara tanpa penjualan `map.land`; tanpa jitter, tanpa kerlip; `<title>` per heksagon "{negara} · {revenue ringkas}"; callout empat negara teratas (kartu bendera, nama, revenue ringkas, garis putus-putus, penanda heksagon memakai token `delta.down.fg`) dengan tabel offset per negara untuk `United Kingdom`, `Germany`, `France`, `Australia`, `Netherlands`, `Ireland` dan offset bawaan; negara tanpa poligon tidak mendapat callout dan dilewati ke negara berikutnya.

- [ ] **Step 1: Tes gagal dulu**: `atlasNames.test.ts` (pemetaan di atas); `hex.test.ts` (`heatFraction("14500000","14500000")` = 1, `"0"` = 0, monoton; `buildHexCells` dengan atlas mini fixture dua poligon menghasilkan sel hanya di dalam poligon dan identik pada dua pemanggilan); `HexMap.test.tsx` dengan atlas dimock: negara dengan revenue berwarna `color-mix` bukan `map.land`; negara tak berdata tetap `map.land`; baris `Unspecified` tidak membuat error dan tidak muncul di peta; callout hanya untuk negara yang punya poligon; keadaan gagal memuat atlas.
- [ ] **Step 2: Implementasi**; pastikan chunk atlas tidak masuk bundel utama (`npm run build`, laporkan ukuran chunk).
- [ ] **Step 3: Verifikasi** `make web-test`, `npm run typecheck`, `npm run build`; commit `Tambah peta heksagon revenue per negara`.

---

### Task 14: Rakit halaman Overview, dokumen, dan bukti pada data asli

**Files:**
- Modify: `web/src/pages/Overview.tsx`, `web/src/pages/Overview.test.tsx`, `CLAUDE.md` (Status, Perintah), `docs/superpowers/specs/2026-11-25-bi-overview-v4-design.md` (status menjadi dibangun; catat: `sharePct` produk terhadap total jendela, token `heat.low/high` bukan lima langkah, aturan jendela LY `kpis.yoy`, tampilan awal tanpa delta), `docs/superpowers/specs/2026-11-24-bi-go-react-design.md` bila ada pernyataan yang kini salah

**Interfaces:**
- Consumes: semua komponen Task 9-13 dan hook Task 8.
- Susunan (desain): judul + subjudul "Wawasan pelanggan, kinerja penjualan, dan analitik revenue."; `FilterBarV4`; baris 1 (KPI 2×2, grafik tren, donat RFM); baris 2 (negara, produk); baris 3 (ringkasan segmen, peta). Setiap blok memakai `QueryState` (loading/error/kosong dengan tombol coba lagi) sendiri-sendiri, sehingga satu query gagal tidak mematikan halaman. `activeSegments` state halaman (semua aktif awalnya). Indikator "memuat data untuk filter baru" dan `aria-busy` dari irisan 1 dipertahankan.

- [ ] **Step 1: Tes gagal dulu** di `Overview.test.tsx` (API dimock): satu query `countrySummary` gagal -> blok negara menampilkan error dengan "Coba lagi", blok lain tetap tampil; `kpis.yoy` null -> "–"; mengubah filter negara memanggil `kpis`, `salesTrend`, `topProducts` dengan filter negara tetapi `countrySummary` tanpa `countries` dan `rfmSegments` tanpa variabel; chip segmen tidak memicu permintaan jaringan baru.
- [ ] **Step 2: Implementasi** perakitan dan perbarui dokumen.
- [ ] **Step 3: Bukti pada data asli** (jalankan `make bi-up`, `make web-dev`; bangun ulang image API): (a) `curl` GraphQL ke `http://127.0.0.1:28090/query`: `kpis.revenue` = `SELECT SUM(revenue) FROM marts.fact_sales` (17068582.72); jumlah `countrySummary.revenue` = angka yang sama; `rfmSegments.totalRevenue` = `SUM(customer_summary.revenue)`; `topProducts(excludeServiceCodes: true)` tanpa `POST/DOT/M`; `kpis(filter:{from:"2011-01-01",to:"2011-11-30"}).yoy` terisi dan cocok dengan `psql`; (b) ukur waktu tiap query (laporkan; semua harus di bawah 8 s); (c) buka dengan `agent-browser`: halaman Overview memuat tanpa error konsol, angka KPI cocok dengan (a), peta menampilkan Inggris paling gelap, donat 6 segmen berjumlah 100%, toggle "Bandingkan tahun lalu" dan grain Kuartal bekerja, tampilan gelap bila token mode gelap diaktifkan lewat kelas, tangkapan layar disimpan di scratchpad; (d) `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(" web/src --include=*.ts --include=*.tsx | grep -v -e "src/theme/" -e ".test." -e generated.ts` kosong.
- [ ] **Step 4: Verifikasi penuh**: `make api-test`, `make web-test` (semua lulus), `uv run pytest -q`, `make dbt-build`, `npm run typecheck && npm run build`.
- [ ] **Step 5: Commit** `Rakit Overview v4 dan perbarui dokumen`.

---

## Self-Review

- **Spec coverage:** dependensi peta (T13), RFM (T1, T6, T11), RFM statis + catatan (T11), kode layanan (T5, T12), peta jujur (T13), ECharts bertema (T9), bendera (T10), delta KPI (T3, T10), `QUARTER` (T2), tema tanpa literal (T7, T14 grep), header + Pipeline restyle (T8), angka desain tak muncul (Global Constraints + bukti T14a).
- **Konsistensi nama:** `KpiYoy`, `CountryStat`, `ProductStat`, `RfmSummary`, `RfmSegment`, hook `useCountrySummaryQuery/useTopProductsQuery/useRfmSegmentsQuery`, `RFM_SEGMENTS`, `formatCompactDecimal`, `useChartColors`, token `rfm.*`/`heat.low`/`heat.high` dipakai sama di T7-T13.
- **Diketahui, bukan bug:** pada tampilan awal (seluruh data) `yoy` selalu `null` karena jendela tahun lalu jatuh sebelum 2009-12-01; delta baru muncul saat pemilik memilih rentang yang jendela LY-nya ada di dalam data. Ini sengaja (spec keputusan 8) dan harus dilaporkan ke pemilik, termasuk usulan preset rentang ("2011", "12 bulan terakhir") sebagai pekerjaan lanjutan.
- Skor `ntile` memecah nilai frekuensi yang sama berdasarkan `customer_id`; ini deterministik tetapi berarti dua pelanggan dengan jumlah order sama bisa beda skor F. Dicatat di komentar model dan laporan Task 1.
