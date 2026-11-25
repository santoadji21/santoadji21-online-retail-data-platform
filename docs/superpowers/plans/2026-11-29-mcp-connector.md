# Konektor MCP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Server MCP read-only (biner `api/cmd/mcp`) dengan 17 tool yang membungkus API GraphQL BI, supaya klien MCP milik pengguna (BYOK) bisa bertanya ke data platform.

**Architecture:** Paket baru `api/internal/mcp` (modul Go `capstone/bi-api`). Klien GraphQL tipis memanggil `$MCP_API_URL` (default `http://127.0.0.1:28090/query`); tiap tool = satu dokumen query bernama + pembungkus hasil `Envelope{Data, Provenance}`. Pengurutan/pemotongan negara adalah fungsi murni. Transport: Streamable HTTP (bearer token + cek Origin + batas laju) dan stdio.

**Tech Stack:** Go 1.25.4, `github.com/modelcontextprotocol/go-sdk` **v1.8.0** (stabil terbaru saat rencana ditulis; verifikasi nama API pada versi itu dengan `go doc`), `net/http/httptest`, SDK in-memory transport untuk tes protokol.

**Spec:** `docs/superpowers/specs/2026-11-29-mcp-connector-design.md`

## Global Constraints

- Hanya GraphQL read-only; tidak ada tool yang menulis; semua tool `ToolAnnotations{ReadOnlyHint: true}`.
- Port MCP `28091` di `127.0.0.1`; env: `MCP_PORT` (28091), `MCP_TOKEN` (wajib untuk mode HTTP, kosong = gagal start), `MCP_API_URL`, `MCP_ALLOWED_ORIGINS`. Token hanya dari `.env`/environment; `.env.example` hanya nama variabel.
- Token dibandingkan dengan `subtle.ConstantTimeCompare`; token, Customer ID, dan data baris tidak pernah masuk log atau pesan galat.
- Uang tetap string desimal (tanpa float); mata uang GBP.
- Tiap hasil: `Envelope{Data any, Provenance}`; `Provenance{From,To string (omitempty); Currency "GBP"; PartialPeriods bool; ThinCountries []string (omitempty); Source string}`.
- Dokumen GraphQL ≤ MaxComplexity 400 (field mahal 50 each); `get_country_profile` = kpis+salesTrend+topProducts dalam satu dokumen (≈150 + seleksi).
- Nama operasi GraphQL tetap: `Kpis, SalesTrend, TopProducts, CountrySummary, RfmSegments, RfmSnapshots, SegmentTransitions, BasketPairs, ProductCompanions, GrowthBridge, YearForecast, PipelineRuns, DataQuality` (fake API di tes memilih jawaban menurut `operationName`).
- Teks tool/prompt/galat: Indonesia ringkas; deskripsi tool menyebut asal data dan batasnya.
- **CLAUDE.md:** jangan `git commit`/`push` kecuali pengguna meminta; bila diminta, trailer persis `Co-Authored-By: Group 1 DE Advanced <kelompok-1>`. Titik pemeriksaan tiap tugas adalah tes hijau, bukan commit.
- Komentar kode Indonesia; identifier Inggris.

## Review Focus

1. Negara tidak ada di data (`get_country_profile("Narnia")`): pesan jelas "negara tidak ditemukan", bukan KPI nol yang terbaca sebagai nyata. → Task 4.
2. `limit` negatif/nol/sangat besar, `metric` tak dikenal: ditolak skema dengan pesan yang bisa diperbaiki agen. → Task 2 dan 6.
3. `from > to` atau format tanggal salah: `BAD_USER_INPUT` dipetakan ke pesan yang bisa diperbaiki, bukan pesan mentah API. → Task 1.
4. API mati atau lambat: galat "API tidak terjangkau" tanpa URL/stack; konteks dibatalkan dihormati. → Task 1.
5. `yearForecast`/`growthBridge` bernilai `null`: hasil "data belum cukup" (bukan galat, bukan nol). → Task 5.

---

### Task 0: Dependensi, konfigurasi, dan kerangka

**Files:**
- Modify: `api/go.mod`, `api/go.sum` (`go get github.com/modelcontextprotocol/go-sdk@v1.8.0`), `.env.example`, `Makefile`
- Create: `api/internal/mcp/config.go`, `api/internal/mcp/config_test.go`

**Interfaces:**
- Produces: `type Config struct{ Host string; Port int; Token string; APIURL string; AllowedOrigins []string }`; `func ConfigFromLookup(get func(string) (string, bool)) (Config, error)` (default Host `127.0.0.1`, Port 28091, APIURL `http://127.0.0.1:<BI_API_PORT|28090>/query`; Port di luar 1-65535 → galat; `AllowedOrigins` dipisah koma, kosong = tidak ada Origin web yang diizinkan).

- [ ] **Step 1: Tulis tes gagal** `TestConfigDefaults` (semua default di atas, `Token == ""`), `TestConfigPortInvalid` (`MCP_PORT=0` dan `abc` → galat berisi `MCP_PORT`), `TestConfigOrigins` (`"http://a, http://b"` → dua entri tanpa spasi).
- [ ] **Step 2: Jalankan** `cd api && go test ./internal/mcp -run TestConfig -count=1` → FAIL (paket belum ada).
- [ ] **Step 3: Implementasi** `ConfigFromLookup` meniru pola `config.FromLookup`; token TIDAK divalidasi di sini (divalidasi saat mode HTTP, Task 7).
- [ ] **Step 4: Jalankan tes** → PASS. Jalankan `cd api && go get github.com/modelcontextprotocol/go-sdk@v1.8.0 && go mod tidy`; `go build ./...` hijau.
- [ ] **Step 5: `.env.example`** tambah `MCP_PORT=28091`, `MCP_TOKEN=`, `MCP_API_URL=`, `MCP_ALLOWED_ORIGINS=` (nilai kosong untuk rahasia). **Makefile:** target `mcp-run` (`cd api && go run ./cmd/mcp --transport http`) dan tambahkan ke `.PHONY`.
- [ ] **Checkpoint:** `make api-test` hijau.

### Task 1: Klien GraphQL, pemetaan galat, Envelope

**Files:**
- Create: `api/internal/mcp/client.go`, `api/internal/mcp/envelope.go`, `api/internal/mcp/fakeapi_test.go`, `api/internal/mcp/client_test.go`

**Interfaces:**
- Produces:
  - `type Client struct{ ... }`; `func NewClient(apiURL string, hc *http.Client) *Client` (timeout 10 s bila `hc == nil`)
  - `func (c *Client) Do(ctx context.Context, op, query string, vars map[string]any, out any) error` (POST JSON `{operationName, query, variables}`; isi `data` di-unmarshal ke `out`)
  - `type ToolError struct{ Msg string }` (`Error() string` = Msg); semua galat dari `Do` bertipe `*ToolError` dengan pesan lokal: `BAD_USER_INPUT` → `"Masukan tidak valid: <pesan API>"` (pesan API aman, itu validasi kita); kode lain → `"Terjadi kesalahan pada API."`; jaringan/timeout → `"API BI tidak terjangkau."`
  - `type Provenance struct{...}` dan `type Envelope struct{ Data any \`json:"data"\`; Provenance Provenance \`json:"provenance"\` }` sesuai Global Constraints
  - helper tes `fakeAPI(t *testing.T, answers map[string]string) *httptest.Server` (jawaban JSON menurut `operationName`; operasi tak terdaftar → HTTP 500) dan `func fakeClient(t, answers) *Client`

- [ ] **Step 1: Tes gagal:** `TestDoSuccess` (decode `data.kpis.revenue`), `TestDoBadUserInputMapped` (respons `errors[0].extensions.code=="BAD_USER_INPUT"`, message `from setelah to` → `Masukan tidak valid: from setelah to`), `TestDoOtherCodeGeneric` (kode `INTERNAL` → pesan generik, tanpa pesan asli), `TestDoUnreachable` (server ditutup → `API BI tidak terjangkau.`; pesan tidak memuat `127.0.0.1`), `TestDoContextCancelled` (ctx dibatalkan → `*ToolError`, kembali < 1 s), `TestDoCapsResponse` (body > 1 MiB → galat generik).
- [ ] **Step 2: Jalankan** `go test ./internal/mcp -run 'TestDo' -count=1` → FAIL.
- [ ] **Step 3: Implementasi** `Client.Do` (batas baca `io.LimitReader` 1 MiB; `errors` GraphQL membaca `extensions.code`).
- [ ] **Step 4: Jalankan tes** → PASS.
- [ ] **Checkpoint:** `cd api && go vet ./internal/mcp && go test ./internal/mcp -count=1`.

### Task 2: Fungsi murni negara

**Files:**
- Create: `api/internal/mcp/countries.go`, `api/internal/mcp/countries_test.go`

**Interfaces:**
- Consumes: —
- Produces:
  - `type CountryRow struct{ Country, Continent, Revenue string; Orders, Customers int; SharePct float64; YoyPct *float64 }` (tag `json` camelCase sama dengan GraphQL)
  - `const ThinCustomers = 10`
  - `type Metric string` dengan konstanta `MetricRevenue="revenue"`, `MetricOrders="orders"`, `MetricAOV="aov"`, `MetricGrowth="growth"`
  - `func TopCountries(rows []CountryRow, m Metric, limit int) (top []CountryRow, excluded []string, err error)` (urut turun, seri → nama A-Z; `growth` mengeluarkan baris `YoyPct==nil` atau `Customers<ThinCustomers` ke `excluded`; `aov` = revenue/orders dengan `math/big` desimal, orders 0 → di akhir; `limit` di luar 1..50 atau metrik tak dikenal → `*ToolError`)
  - `func Compare(rows []CountryRow, names []string) (found []CountryRow, missing []string)` (urutan sesuai `names`, 1..10 nama, selain itu `*ToolError` di pemanggil)
  - `type ContinentRow struct{ Continent, Revenue string; Countries, Customers int; SharePct float64 }`; `func ByContinent(rows []CountryRow, excludeUK bool) []ContinentRow` (urut revenue turun; `SharePct` terhadap jumlah setelah pengecualian)
  - `func ThinNames(rows []CountryRow) []string`

- [ ] **Step 1: Tes gagal** dengan fixture 6 negara (UK 5000.00/100 order/50 pelanggan, EIRE, Germany, France, Iceland 3 pelanggan, Unknown): `TestTopCountriesRevenueOrder`, `TestTopCountriesAOV` (nilai pasti dari fixture), `TestTopCountriesGrowthExcludesThinAndNull` (Iceland dan baris `YoyPct=nil` ada di `excluded`), `TestTopCountriesLimitBounds` (0, -1, 51 → galat; 1 dan 50 ok), `TestTopCountriesUnknownMetric`, `TestCompareKeepsOrderAndReportsMissing`, `TestByContinentExcludeUK` (share dihitung ulang, jumlah ≈ 100), `TestThinNames`.
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi** (jumlah uang pakai `big.Rat`/string, bukan float). **Step 4:** PASS.
- [ ] **Checkpoint:** `go test ./internal/mcp -count=1`.

### Task 3: Tool konteks dan ringkasan (get_data_coverage, get_kpis, get_sales_trend, get_top_products)

**Files:**
- Create: `api/internal/mcp/tools_summary.go`, `api/internal/mcp/args.go`, `api/internal/mcp/tools_summary_test.go`

**Interfaces:**
- Consumes: `Client.Do`, `Envelope`, `Provenance`, `ToolError` (Task 1).
- Produces:
  - `type FilterArgs struct{ From string \`json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD"\`; To string; Countries []string \`jsonschema:"maks 50 nama negara"\` }` dan `func (f FilterArgs) gql() map[string]any` (kosong → map kosong; `Countries` > 50 → ditolak oleh skema `maxItems` dan oleh `validate() error`)
  - `func registerSummaryTools(s *mcp.Server, c *Client)`; tool: `get_data_coverage` (tanpa argumen; query `Kpis` tanpa filter → `dataFrom/dataTo/isPartial` + teks tetap `caveats`), `get_kpis(FilterArgs)`, `get_sales_trend(FilterArgs + grain enum MONTH|QUARTER|YEAR|WEEK_RETAIL, default MONTH)`, `get_top_products(FilterArgs + limit 1..50 default 8)`
  - handler signature SDK: `func(ctx, *mcp.CallToolRequest, In) (*mcp.CallToolResult, Envelope, error)`; galat `*ToolError` → `IsError` hasil (bukan galat protokol)

- [ ] **Step 1: Tes gagal** (fake API + klien in-memory SDK memanggil tool): `TestGetKpisProvenance` (jawaban `revenue:"17068582.72"` → `data.revenue` tetap string persis, `provenance.currency=="GBP"`, `source=="kpis"`, `partialPeriods` dari `isPartial`), `TestGetDataCoverageUsesKpisBounds` (`from/to` = dataFrom/dataTo), `TestGetSalesTrendDefaultGrain` (variabel yang diterima fake: `grain=="MONTH"`), `TestGetTopProductsLimitRejected` (limit 0 dan 51 → `IsError` dengan teks berisi `limit`), `TestFilterTooManyCountries` (51 negara → `IsError`).
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi** query bernama `Kpis`, `SalesTrend`, `TopProducts` (field sama yang dipakai web: lihat `web/src/graphql/*.graphql`); deskripsi tool memuat contoh pertanyaan dan batas data. **Step 4:** PASS.
- [ ] **Checkpoint:** `go test ./internal/mcp -count=1`.

### Task 4: Tool negara (list_countries, get_top_countries, get_country_profile, compare_countries, get_continent_breakdown)

**Files:**
- Create: `api/internal/mcp/tools_country.go`, `api/internal/mcp/tools_country_test.go`

**Interfaces:**
- Consumes: `CountryRow`, `TopCountries`, `Compare`, `ByContinent`, `ThinNames` (Task 2); `FilterArgs` (Task 3; `countries` DIABAIKAN untuk `countrySummary`, sesuai API).
- Produces: `func registerCountryTools(s *mcp.Server, c *Client)`. Argumen: `list_countries(from,to,continent?)`; `get_top_countries(from,to,metric,limit default 5)`; `get_country_profile(country string, from?, to?)` (satu dokumen `Kpis+SalesTrend(MONTH)+TopProducts(limit 5)` dengan `filter.countries=[country]`, ditambah `CountrySummary` untuk memastikan negara ada); `compare_countries(countries []string 1..10, from?, to?)`; `get_continent_breakdown(from?, to?, exclude_uk bool)`. `provenance.thinCountries` diisi `ThinNames` yang relevan.

- [ ] **Step 1: Tes gagal:** `TestTopCountriesByGrowthProvenanceListsExcluded`, `TestListCountriesFiltersContinent`, `TestGetCountryProfileUnknownCountry` (negara tak ada di `CountrySummary` → `IsError` `Negara tidak ditemukan: Narnia`, tanpa memanggil KPI nol), `TestGetCountryProfileComposes` (profil berisi `kpis`, `trend`, `topProducts`; variabel `filter.countries==["Germany"]`), `TestCompareMissingReported` (nama tak ada → `data.missing`), `TestCompareBounds` (0 dan 11 nama → `IsError`), `TestContinentBreakdownExcludeUK`.
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi.** **Step 4:** PASS.
- [ ] **Checkpoint:** `go test ./internal/mcp -count=1`.

### Task 5: Tool pelanggan, analitik, pipeline (8 tool)

**Files:**
- Create: `api/internal/mcp/tools_analytics.go`, `api/internal/mcp/tools_analytics_test.go`

**Interfaces:**
- Consumes: `Client`, `Envelope`, `FilterArgs`.
- Produces: `func registerAnalyticsTools(s *mcp.Server, c *Client)` dengan: `get_rfm_segments`; `get_segment_transitions(from, to YYYY-MM-DD wajib; kosong → pakai dua potret terakhir dari RfmSnapshots)`; `get_basket_pairs(from?,to?, sort enum LIFT|PAIR_ORDERS|CONFIDENCE default LIFT, min_pair_orders ≥1 default 30, limit 1..100 default 20)`; `get_product_companions(stock_code wajib, from?, to?, limit 1..100 default 5)`; `get_growth_bridge`; `get_year_forecast`; `get_pipeline_runs(last 1..50 default 10)`; `get_data_quality(run_id?)`. `null` dari `yearForecast`/`growthBridge` → hasil sukses `data:null` + teks `Data belum cukup untuk prakiraan/jembatan.`; `provenance.source` = nama query; resource lintas-batas: `segmentTransitions` dengan `from > to` → galat BAD_USER_INPUT terpetakan (Task 1).

- [ ] **Step 1: Tes gagal:** `TestForecastNullIsNotError`, `TestBridgeNullIsNotError`, `TestSegmentTransitionsDefaultsToLastTwoSnapshots` (fake `RfmSnapshots` mengembalikan 3 tanggal → variabel `from`=tanggal ke-2, `to`=ke-3), `TestSegmentTransitionsNeedsTwoSnapshots`, `TestBasketPairsBounds` (limit 0/101, `min_pair_orders` 0 → `IsError`), `TestProductCompanionsRequiresStockCode`, `TestPipelineRunsLastBounds`, `TestDataQualityPassesRunID`, `TestAPIDownIsToolError` (server fake ditutup → `IsError` `API BI tidak terjangkau.`).
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi.** **Step 4:** PASS.
- [ ] **Checkpoint:** `go test ./internal/mcp -count=1`.

### Task 6: Perakitan server, resource, prompt, tes protokol

**Files:**
- Create: `api/internal/mcp/server.go`, `api/internal/mcp/glossary.md` (embed), `api/internal/mcp/prompts.go`, `api/internal/mcp/server_test.go`

**Interfaces:**
- Consumes: `registerSummaryTools`, `registerCountryTools`, `registerAnalyticsTools`.
- Produces: `func NewServer(c *Client) *mcp.Server` (`Implementation{Name:"retail-bi", Version:"0.1.0"}`); resource `glossary://caveats` (`text/markdown`, isi dari `glossary.md` via `go:embed`, memuat semua butir pada bagian "Resource" spec); prompts `review_country(country)` dan `explain_latest_dq_run` (pesan pengguna yang menyuruh agen memanggil tool tertentu dan menyebut asal data).

- [ ] **Step 1: Tes gagal (klien in-memory):** `TestToolsListHas17ReadOnly` (nama persis 17 tool: `get_data_coverage,get_kpis,get_sales_trend,get_top_products,list_countries,get_top_countries,get_country_profile,compare_countries,get_continent_breakdown,get_rfm_segments,get_segment_transitions,get_basket_pairs,get_product_companions,get_growth_bridge,get_year_forecast,get_pipeline_runs,get_data_quality`; setiap `Annotations.ReadOnlyHint==true`; setiap `Description` tidak kosong), `TestSchemaRejectsOutOfRange` (panggil `get_top_countries` dengan `limit:999` → galat/`IsError`, fake API tidak dipanggil), `TestGlossaryResource` (berisi `GBP`, `2011-12-09`, `satu tahun basis`), `TestPromptsListed`.
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi.** **Step 4:** PASS.
- [ ] **Checkpoint:** `go test ./internal/mcp -count=1`.

### Task 7: Transport, keamanan HTTP, biner

**Files:**
- Create: `api/internal/mcp/httpauth.go`, `api/internal/mcp/httpauth_test.go`, `api/cmd/mcp/main.go`

**Interfaces:**
- Consumes: `Config`, `NewServer`, `NewClient`.
- Produces: `func NewHTTPHandler(cfg Config, srv *mcp.Server) (http.Handler, error)` (galat bila `cfg.Token == ""`); middleware urutan: batas body 64 KiB → Origin (header ada dan tak termasuk `AllowedOrigins` → 403; header tidak ada diizinkan karena klien non-browser) → bearer (`Authorization: Bearer <token>`, `subtle.ConstantTimeCompare`, salah/kosong → 401 tanpa membocorkan alasan) → batas laju token-bucket per proses 20 req/s burst 40 (→ 429) → `mcp.NewStreamableHTTPHandler`. `main`: flag `--transport http|stdio` (default http); http memakai `Config.Host:Port`, timeout seperti `api/cmd/server/main.go`, shutdown anggun; stdio memakai `srv.Run(ctx, &mcp.StdioTransport{})` dan tidak butuh token; log tidak mencetak token.

- [ ] **Step 1: Tes gagal:** `TestNoTokenConfiguredFailsStart`, `TestMissingBearer401`, `TestWrongBearer401`, `TestEmptyAndLongerBearer401` (token salah beda panjang tidak panik), `TestForeignOrigin403`, `TestNoOriginAllowed` (bearer benar, tanpa Origin → lolos ke handler), `TestAllowedOriginPasses`, `TestRateLimit429` (60 request cepat → ada 429), `TestBodyTooLarge` (> 64 KiB → 413), `TestTokenNeverLogged` (tangkap `log` output selama permintaan 401 → tidak memuat token).
- [ ] **Step 2: Jalankan** → FAIL. **Step 3: Implementasi** `httpauth.go` + `main.go`. **Step 4:** PASS; `cd api && go build ./cmd/mcp`.
- [ ] **Checkpoint:** `make api-test` hijau (seluruh modul, termasuk tes lama).

### Task 8: Bukti pada data asli, dokumen, status

**Files:**
- Create: `docs/mcp.md` (cara pakai: variabel `.env`, `make mcp-run`, `claude mcp add --transport http retail-bi http://127.0.0.1:28091/mcp --header "Authorization: Bearer $MCP_TOKEN"`, konfigurasi Claude Desktop via stdio, 17 tool, batas dan catatan jujur)
- Modify: `PLAN.md` (baris perubahan), `CLAUDE.md` (port 28091, paragraf status konektor, daftar perintah `make mcp-run`)

- [ ] **Step 1:** `make up` lalu `make bi-up`; buat `MCP_TOKEN` acak di `.env` (jangan di-commit); `make mcp-run` di latar belakang.
- [ ] **Step 2: Bukti angka:** panggil `get_kpis` tanpa filter lewat klien MCP (skrip sekali pakai di scratchpad memakai klien SDK) → `revenue` harus `17068582.72` dan sama dengan `psql ... select sum(revenue) from marts.fact_sales`; `get_top_countries(revenue,3)` cocok dengan `select country, sum(revenue) ... order by 2 desc limit 3` pada rentang sama; `get_data_quality` cocok dengan baris `ops`.
- [ ] **Step 3: Coba dari Claude Code:** `claude mcp add ...`, ajukan tiga pertanyaan nyata ("negara mana di luar UK dengan revenue terbesar?", "apakah run DQ terakhir sehat?", "pasangan produk dengan lift tertinggi?"); tempel jawaban dan tool yang dipanggil apa adanya di `docs/mcp.md` bagian "Bukti". Bagian "Belum terbukti": Claude Desktop, ChatGPT, URL publik, OAuth.
- [ ] **Step 4: Dokumen:** perbarui `PLAN.md` dan `CLAUDE.md` dengan fakta terukur (jumlah tes, angka yang dicocokkan) dan tanpa klaim fitur yang belum ada (klaster/insight negara, halaman Connect).
- [ ] **Step 5: Bersihkan:** hentikan `mcp-run`; pastikan `.env` tidak berubah di `git status`.
- [ ] **Checkpoint:** `make api-test` dan `make web-test` hijau; `git status` hanya berisi berkas yang diharapkan.

---

## Self-Review

- **Spec coverage:** 17 tool (T3 4 + T4 5 + T5 8 = 17; `get_data_coverage` termasuk T3) ✔; metrik growth ✔ (T2/T4); provenance ✔ (T1, T3-T5); pemetaan galat ✔ (T1); resource glossary + prompts ✔ (T6); keamanan token/Origin/laju/batas ukuran/log ✔ (T7); port, `.env.example`, Makefile ✔ (T0); bukti data asli + Claude Code + PLAN/CLAUDE ✔ (T8). Tanpa mart baru → tanpa kontrak ODCS ✔.
- **Konsistensi tipe:** `CountryRow`, `Envelope`, `FilterArgs`, `ToolError`, `Client.Do`, `register*Tools(s, c)` dipakai sama di Task 1-7.
- **Proporsi:** tugas menetapkan tanda tangan, nama tes, dan nilai; badan fungsi diserahkan ke pelaksana.
- **Risiko yang diketahui:** nama API SDK v1.8.0 (`mcp.AddTool`, `NewStreamableHTTPHandler`, `NewInMemoryTransports`) diverifikasi dengan `go doc` di Task 0/6; bila berbeda, sesuaikan pemanggilannya tanpa mengubah perilaku yang diuji.
