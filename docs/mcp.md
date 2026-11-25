# Konektor MCP (BYOK)

Server MCP read-only yang membungkus API GraphQL BI (`http://127.0.0.1:28090/query`) sebagai 17 tool, 1 resource
(glossary), dan prompt. Pengguna menyambungkannya ke klien MCP (Claude Code, dst.) **memakai akun/token LLM milik
sendiri**: sisi kita tidak menerima, menyimpan, atau menagih kunci LLM. Rancangan: `docs/superpowers/specs/2026-11-29-mcp-connector-design.md`.
Kode: `api/cmd/mcp`, `api/internal/mcp`. Semua uang dalam GBP; setiap hasil sukses memuat `provenance` (mata uang, sumber,
penanda periode parsial, data tipis bila ada). Rentang `from`/`to` diisi pada tool penjualan, negara, dan keranjang (filter
bila diberikan, selain itu batas data dari API) serta pada transisi segmen (tanggal potret); tool potret statis (RFM),
jembatan, prakiraan, run pipeline, dan DQ tidak membawa rentang.

## Variabel `.env` (nama saja; nilai jangan di-commit)

| Variabel | Arti |
|---|---|
| `MCP_AUTH` | Mode autentikasi HTTP: `token` (bawaan) atau `none`. `none` = tanpa token, **hanya** bila `MCP_HOST` loopback (`127.0.0.1`, `::1`, `localhost`); dengan host lain server menolak start. Nilai lain ditolak. |
| `MCP_TOKEN` | Wajib untuk mode HTTP (kecuali `MCP_AUTH=none`), minimal 16 karakter. Buat dengan `openssl rand -hex 32`. Server hanya memeriksa PANJANG (>= 16 karakter; `aaaaaaaaaaaaaaaa` pun diterima), bukan entropi. |
| `MCP_PORT` | Port HTTP, bawaan 28091. |
| `MCP_HOST` | Alamat dengar, bawaan `127.0.0.1`. |
| `MCP_API_URL` | URL GraphQL API BI; kosong berarti `http://127.0.0.1:28090/query`. |
| `MCP_ALLOWED_ORIGINS` | Daftar Origin yang diizinkan (dipisah koma); kosong berarti permintaan ber-Origin ditolak. `*` ditolak. |

## Menjalankan

```bash
make up && make bi-up        # Postgres, MinIO, API BI (port 28090)
make mcp-run                 # = cd api && go run ./cmd/mcp --transport http, di http://127.0.0.1:28091/mcp
```

### Tanpa token (`MCP_AUTH=none`, hanya loopback)

Untuk pemakaian lokal satu orang. Isi `MCP_AUTH=none` di `.env` (`MCP_TOKEN` tidak perlu), lalu:

```bash
make mcp-run     # mencetak peringatan "TANPA token"
claude mcp add --scope local --transport http retail-bi http://127.0.0.1:28091/mcp
```

Pemeriksaan Origin, perlindungan Host dari SDK, batas laju, batas body, dan path `/mcp` tetap berlaku; yang hilang hanya
bearer (header `Authorization` apa pun diabaikan). Dengan `MCP_HOST=0.0.0.0`/alamat non-loopback + `MCP_AUTH=none` server
**menolak start**. Risikonya: program lain di mesin yang sama dapat memanggil konektor dan membaca data penjualan agregat;
jangan dipakai bersama tunnel atau akses jaringan. Mode ini diuji dengan tes unit dan biner asli (lihat Bukti 4); BELUM dicoba dari Claude Code.

### Claude Code (dengan token)

```bash
export MCP_TOKEN=...   # harus diekspor di shell: Makefile membaca .env sendiri, shell polos tidak
claude mcp add --scope local --transport http retail-bi http://127.0.0.1:28091/mcp \
  --header "Authorization: Bearer $MCP_TOKEN"
claude -p "negara mana di luar UK dengan revenue terbesar?" --allowedTools "mcp__retail-bi__*"
claude mcp remove --scope local retail-bi      # bila sudah selesai
```

### Claude Desktop (stdio; BELUM dicoba)

Mode stdio tidak memakai token HTTP; proses dijalankan klien. Aplikasi GUI tidak selalu punya `go` di PATH dan
tidak menjamin `cwd`, jadi bangun biner lebih dulu (`api/bin/` sudah di-`.gitignore`, jangan di-commit):

```bash
cd api && go build -o ./bin/retail-bi-mcp ./cmd/mcp
```

Contoh `claude_desktop_config.json` (ganti `/ABSOLUT/PATH` dengan path absolut repo):

```json
{
  "mcpServers": {
    "retail-bi": {
      "command": "/ABSOLUT/PATH/api/bin/retail-bi-mcp",
      "args": ["--transport", "stdio"],
      "env": { "MCP_API_URL": "http://127.0.0.1:28090/query" }
    }
  }
}
```

Konfigurasi ini hanya diuji lewat pipa stdio manual (initialize + tools/list, 17 tool), bukan lewat aplikasi Claude Desktop.

## 17 tool

| Tool | Isi |
|---|---|
| `get_data_coverage` | rentang data, periode parsial |
| `get_kpis` | revenue, order, unit, pelanggan, AOV, YoY |
| `get_sales_trend` | tren per grain MONTH/QUARTER/YEAR/WEEK_RETAIL |
| `get_top_products` | produk teratas |
| `list_countries` | semua negara (filter benua) |
| `get_top_countries` | negara teratas per revenue/orders/aov/growth |
| `get_country_profile` | profil satu negara (KPI, tren, produk) |
| `compare_countries` | bandingkan 1 sampai 10 negara |
| `get_continent_breakdown` | revenue per benua (opsi tanpa UK) |
| `get_rfm_segments` | segmentasi RFM |
| `get_segment_transitions` | transisi segmen RFM antar kuartal |
| `get_basket_pairs` | pasangan produk (support/confidence/lift) |
| `get_product_companions` | produk yang sering dibeli bersama satu StockCode |
| `get_growth_bridge` | jembatan pertumbuhan YoY |
| `get_year_forecast` | prakiraan sisa tahun (perkiraan, satu tahun basis) |
| `get_pipeline_runs` | riwayat run pipeline |
| `get_data_quality` | hasil cek DQ run terbaru atau run tertentu |

## Model keamanan

- Hanya loopback (`127.0.0.1`) secara bawaan; tanpa TLS, tanpa URL publik.
- Bearer token wajib (kecuali `MCP_AUTH=none`, hanya untuk host loopback; lihat di atas), dibandingkan waktu-konstan (hash SHA-256); 401 selalu berbody `Unauthorized`.
- Header Origin diperiksa terhadap `MCP_ALLOWED_ORIGINS` (Origin asing 403, tanpa Origin lolos dan tetap butuh bearer).
- Batas laju token bucket 20/s, burst 40, **per proses (bukan per klien)**. Percobaan token yang gagal (401) **tidak** dibatasi laju
  (ditolak sebelum limiter, supaya banjir tanpa token tidak membuat klien sah kena 429). Token minimal 16 karakter.
- Body maksimal 64 KiB (413), hanya path `/mcp` (lainnya 404), API BI dipanggil read-only.
- Token tidak dicatat di log.
- Shutdown anggun: SIGTERM/SIGINT menunggu panggilan tool yang berjalan sampai 5 detik, mengakhiri aliran SSE GET mandiri
  seketika, dan keluar dengan kode 1 bila masih ada panggilan berjalan setelah 5 detik. Peringatan dicetak saat start bila `MCP_HOST` bukan loopback.
- Batas yang diketahui: satu klien terautentikasi yang berisik dapat menghabiskan seluruh anggaran bersama 20 req/s; unggahan body
  lambat tanpa autentikasi dapat menahan satu goroutine sampai 10 detik (tidak masalah di loopback).
- Ukuran hasil tool tidak dibatasi secara eksplisit, kecuali batas baca 1 MiB dari API BI (bila terlampaui, tool mengembalikan
  galat generik `Terjadi kesalahan pada API.`). Payload dikirim dua kali: sebagai teks JSON dan sebagai `structuredContent`.
  Hasil nyata dibatasi oleh batas argumen (limit maks 50/100, maks 10 negara); yang terbesar sekitar 25 KB.
- Hasil galat (`isError: true`) membawa teks galat dan, di sampingnya, `structuredContent` berisi envelope kosong
  (`data` null, provenance kosong): SDK Go v1.8.0 menyertakan output bertipe walau hasilnya galat (dari membaca kode
  SDK; belum diperbaiki di irisan ini). Pegang teks galat, abaikan envelope kosong itu.

### Struktur kode

```
api/internal/mcp/                  paket mcp (perakitan + transport)
  config.go  server.go  prompts.go  glossary.md  httpauth.go  (+ tes)
  apiclient/                       klien GraphQL (Client, Do) dan ToolError
  tools/                           17 tool: envelope, result, args, summary, country, analytics, countrystats
  mcptest/                         API GraphQL palsu untuk tes (fakeapi.go)
api/cmd/mcp/main.go                titik masuk (flag --transport http|stdio)
```

`httpauth.go` sengaja tetap di paket induk (keputusan pemilik), bukan dipindah ke subpaket.
Daftar tool diuji di `api/internal/mcp/server_test.go`.

## Belum ada di irisan ini

Klaster/insight negara lewat MCP, halaman Connect di web, OAuth, URL publik/tunnel, serta Claude.ai dan ChatGPT
(belum dicoba). Claude Desktop belum dicoba. Pemakaian dari browser/CORS di luar lingkup: `MCP_ALLOWED_ORIGINS` hanya menolak Origin asing, server tidak mengirim header CORS dan preflight tidak membawa bearer, jadi klien browser tidak bisa bekerja. Token hanya diperiksa panjangnya (tidak ada pengukuran entropi). Tanpa mart baru, jadi tanpa kontrak ODCS baru.

## Bukti

Label tanggal proyek 2026-11-29; dijalankan sesudah run DQ 2026-11-24 (`run-20261124T072552-570b5a`), pada data asli, diukur pada working tree sebelum commit (HEAD 1840292 + perubahan MCP yang belum di-commit) (Postgres 15432, API BI 28090, konektor HTTP 28091 dengan token acak sesi).

### 1. Angka lewat klien MCP sekali pakai (SDK Go, Streamable HTTP, bearer)

| Cek | Hasil MCP | psql / ops |
|---|---|---|
| `get_kpis` tanpa filter, `revenue` | `17068582.72` (order 36594, unit 10498738, pelanggan 5852, AOV 466.43) | `select count(*), sum(revenue) from marts.fact_sales` = 776579 baris, `17068582.72` (sama) |
| `get_top_countries(revenue, 3)` | United Kingdom 14288773.50; EIRE 586626.08; Netherlands 549773.41 | `select c.country, sum(f.revenue) from marts.fact_sales f left join marts.dim_country c using(country_key) group by 1 order by 2 desc limit 3` = nilai yang sama |
| `get_data_quality` (run terbaru `run-20261124T072552-570b5a`) | 15 baris, 15 PASS | `ops.dq_results` run yang sama: PASS 15 |

Catatan: psql pada seluruh rentang data; rentang `get_top_countries` juga seluruh data (tanpa filter), dan `provenance.thinCountries` menandai EIRE (3 pelanggan).

### 2. Semua 17 tool dipanggil sekali

17 dari 17 sukses (tanpa `isError`, tanpa galat protokol), termasuk yang paling berat terhadap batas kompleksitas API:
`get_country_profile(Germany)` 5,8 KB, `get_top_products(limit 5)` dan `get_sales_trend(MONTH)` (5,3 KB),
`get_basket_pairs(limit 5)`, `get_year_forecast`, `get_product_companions(85123A, 3)`, `compare_countries(Germany, France, EIRE)`.
Tidak ada galat kompleksitas. Argumen: tool tanpa argumen dipanggil `{}`. Tidak ada kegagalan yang perlu dicatat.

### 3. Dicoba dari Claude Code 2.1.332 (`claude -p`, `--allowedTools "mcp__retail-bi__*"`)

`claude mcp list` melaporkan `retail-bi: ... (HTTP) - Connected`. Konfigurasi ditambahkan dengan `--scope local` dan dihapus lagi sesudahnya.
Tiga pertanyaan nyata (jawaban di bawah adalah keluaran model apa adanya; tool diambil dari `--output-format stream-json`):

**Pertanyaan 1:** `negara mana di luar UK dengan revenue terbesar?`

Tool yang dipanggil (`ToolSearch` hanya memuat skema tool tertunda):

- `ToolSearch {"query": "select:mcp__retail-bi__get_top_countries"}`
- `mcp__retail-bi__get_top_countries {"metric": "revenue", "limit": 5}`

Jawaban Claude (apa adanya):

> Di luar UK, **EIRE (Irlandia)** punya revenue terbesar, yaitu **£586.626** atau sekitar 3,4% dari total revenue.
>
> Lima besar menurut revenue (periode 2009-12-01 s/d 2011-12-09, dalam GBP):
>
> | # | Negara | Revenue | Share | Order | Pelanggan |
> |---|---|---|---|---|---|
> | 1 | United Kingdom | £14.288.774 | 83,7% | 33.361 | 5.334 |
> | 2 | **EIRE** | £586.626 | 3,4% | 528 | 3 |
> | 3 | Netherlands | £549.773 | 3,2% | 216 | 22 |
> | 4 | Germany | £383.289 | 2,2% | 753 | 107 |
> | 5 | France | £309.403 | 1,8% | 590 | 93 |
>
> Dua hal yang perlu diperhatikan:
> - **Data EIRE tipis.** Negara ini hanya punya 3 pelanggan, jadi revenue-nya kemungkinan bergantung pada beberapa akun besar. Alat ini menandainya sebagai data tipis.
> - **Selisih dengan Netherlands kecil**, hanya sekitar £37 ribu. Kalau yang dicari pasar yang lebih tersebar, Netherlands (22 pelanggan) atau Germany (107 pelanggan) lebih representatif.
>
> Data ini mencakup periode parsial, dan pertumbuhan yoy tidak tersedia. Kalau mau, saya bisa lanjut membandingkan EIRE dan Netherlands, atau melihat tren penjualannya.

**Pertanyaan 2:** `apakah run DQ terakhir sehat?`

Tool yang dipanggil (`ToolSearch` hanya memuat skema tool tertunda):

- `ToolSearch {"query": "select:mcp__retail-bi__get_data_quality,mcp__retail-bi__get_pipeline_runs"}`
- `mcp__retail-bi__get_data_quality {}`
- `mcp__retail-bi__get_pipeline_runs {"last": 3}`

Jawaban Claude (apa adanya):

> Ya, run DQ terakhir sehat. Run-nya `run-20261124T072552-570b5a`, tanggal 24 Nov 2026 sekitar 07:26 UTC. Semua 15 cek berstatus PASS, tidak ada yang gagal atau mismatch.
>
> **Hasil cek**
> - **Rekonsiliasi baris:** `lake_to_db_rows` dan `staging_to_fact_rows` sama-sama 776.579, sesuai expected.
> - **Rekonsiliasi revenue:** nilainya 17.068.582,72 GBP di semua tabel, yaitu `lake_to_db`, `staging_to_fact`, country, customer, daily, monthly, serta yearly calendar, fiscal dan retail. Actual dan expected sama persis.
> - **Cek `rows`, `quantity`, `revenue`:** masing-masing 1.067.371 baris, 10.608.492 unit, dan 19.287.250,57 GBP, dan semuanya cocok dengan expected.
> - **`calendar_coverage`:** 0 dari 0 expected, jadi tidak ada tanggal yang bolong.
>
> **Pipeline run yang sama:** `dbt_build`, `validate_contract_marts`, dan `reconcile` semuanya SUCCESS. Total durasinya sekitar 37 detik.
>
> **Dua hal yang perlu diperhatikan**
> - Cek `rows` (1.067.371) dan `lake_to_db_rows` (776.579) angkanya berbeda, begitu juga `revenue` (19,29 juta) dengan revenue di tabel curated (17,07 juta). Masing-masing cek dibandingkan dengan expected-nya sendiri, jadi statusnya tetap PASS. Selisih ini kemungkinan karena baris yang difilter atau ditolak di tahap staging, misalnya retur, pembatalan, atau baris tanpa customer. Saya belum memastikan penyebabnya.
> - Kolom `raw`, `processed`, dan `rejected` di riwayat pipeline kosong (null) untuk ketiga task, jadi jumlah baris yang ditolak tidak bisa saya lihat dari sana. Kalau kosongnya itu tidak disengaja, mungkin ada metrik yang belum dicatat.
>
> Kalau mau, saya bisa bandingkan dengan beberapa run sebelumnya untuk melihat apakah angkanya stabil.

**Pertanyaan 3:** `pasangan produk dengan lift tertinggi?`

Tool yang dipanggil (`ToolSearch` hanya memuat skema tool tertunda):

- `ToolSearch {"query": "select:mcp__retail-bi__get_basket_pairs"}`
- `mcp__retail-bi__get_basket_pairs {"sort": "LIFT", "limit": 10}`

Jawaban Claude (apa adanya):

> Pasangan dengan lift tertinggi: **SET/6 RED SPOTTY PAPER PLATES + SET/6 RED SPOTTY PAPER CUPS**, dengan lift **41,6**.
>
> Artinya, kedua produk ini muncul bersama sekitar 41,6 kali lebih sering daripada kalau dibeli secara acak.
>
> | # | Pasangan | Lift | Pesanan bersama |
> |---|---|---|---|
> | 1 | Red Spotty Paper Plates + Red Spotty Paper Cups | 41,6 | 489 |
> | 2 | Blue Polkadot Party Candles + Pink Polkadot Party Candles | 39,7 | 480 |
> | 3 | Feltcraft Princess Lola Doll + Princess Charlotte Doll | 37,4 | 379 |
> | 4 | Blue Stripe + Red Stripe Ceramic Drawer Knob | 37,3 | 400 |
> | 5 | Wooden Heart + Wooden Star Christmas Scandinavian | 35,6 | 469 |
>
> Detail pasangan teratas:
> - Confidence piring ke cangkir 70,7%, dan cangkir ke piring 78,7%.
> - Support 1,34% dari total 36.594 pesanan.
>
> Pola umumnya: lift tertinggi dipegang produk yang satu seri, seperti variasi warna atau pasangan tema. Contohnya piring dan cangkir, lilin biru dan pink, serta boneka dan bantal Feltcraft. Peluang bundling atau cross-sell paling jelas ada di pasangan-pasangan ini.
>
> Catatan:
> - Analisis hanya mencakup 300 produk teratas, dan filter negara tidak berlaku.
> - Pasangan dengan kurang dari 30 pesanan bersama tidak dihitung.
> - Periode data 2009-12-01 sampai 2011-12-09.
>
> Mau saya tampilkan pasangan lain, misalnya diurutkan berdasarkan jumlah pesanan atau confidence?

Catatan jujur atas jawaban model: angka pada jawaban 1 sesuai hasil tool (EIRE 586626.08, pelanggan 3). Pada jawaban 3, tabel dan
angka lift/pesanan lima baris pertama cocok dengan keluaran `get_basket_pairs`, tetapi uraian "boneka dan bantal Feltcraft" tidak persis
(pasangan nyata: Princess Lola Doll + Princess Charlotte Doll); itu kekeliruan parafrase model, bukan data. Jawaban 2 menyebut
kolom `raw/processed/rejected` di riwayat pipeline kosong: benar (null pada tiga task yang dikembalikan).

### 4. Mode `MCP_AUTH=none` (biner asli, port 28191, tanpa token)

Permintaan `initialize` tanpa token dan tanpa Origin: 200; dengan `Origin: https://evil.example`: 403; path `/x`: 404.
`MCP_AUTH=none MCP_HOST=0.0.0.0`: berhenti dengan galat `MCP_AUTH=none hanya boleh dengan MCP_HOST loopback ...`, kode keluar 1.
`MCP_AUTH=off`: berhenti dengan `MCP_AUTH harus "token" atau "none"`, kode keluar 1. Tanpa `MCP_AUTH` dan tanpa token: tetap
menolak start (kode 1). Log awal mencetak peringatan bahwa konektor berjalan TANPA token. Belum dicoba dari Claude Code.

### 5. Tes

`make api-test` hijau pada semua paket (cmd/mcp, config, graph, mcp, store; tanpa SKIP); `go test ./internal/mcp ./cmd/mcp -race -count=1` ok; 117 fungsi `Test` tingkat atas di `api/internal/mcp` + `api/cmd/mcp` (working tree sebelum commit) (`grep '^func Test'`; total modul tidak dihitung ulang). `make web-test` 724 tes lulus. Tes Claude Desktop, ChatGPT,
URL publik, dan OAuth: **belum dicoba / belum ada**.
