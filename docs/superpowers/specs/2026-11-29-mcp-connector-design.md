# Konektor MCP: data platform sebagai tool untuk agen (BYOK)

Server MCP read-only yang membungkus API GraphQL BI, supaya pengguna bisa menyambungkan platform ini ke
Claude, ChatGPT, atau klien MCP lain **memakai akun dan token LLM mereka sendiri** (bring your own key).
Kita hanya menyediakan tool, resource, dan prompt; tidak ada kunci LLM yang diterima, disimpan, atau ditagih.

## Tujuan
- Pengguna bertanya tentang data (negara, produk, segmen RFM, keranjang, prakiraan, kesehatan pipeline) lewat
  agen mereka, dan jawabannya bersumber dari angka API yang sama dengan dashboard.
- Setiap hasil tool bisa dilacak: rentang tanggal, penanda periode parsial, mata uang GBP, penanda data tipis.
- Demo capstone: konektor berjalan dari Claude Code / Claude Desktop di mesin lokal.

## Bukan tujuan
- Bukan panel chat di web, tidak ada kunci LLM di browser, tidak ada loop agen di server kita.
- Bukan deploy publik dan bukan OAuth penuh (dicatat sebagai langkah berikutnya). Claude.ai/ChatGPT hanya bisa
  menjangkau URL HTTPS publik; tahap ini tidak menyediakannya (tunnel manual saat demo boleh, di luar cakupan).
- Tidak ada tool yang menulis. Tidak ada data tingkat baris atau Customer ID.
- Klaster negara dan insight negara (`get_country_clusters`, `get_country_insights`) belum: logikanya masih di
  TypeScript web (`web/src/lib/countryCluster.ts`, `countryInsights.ts`). Irisan berikutnya: port ke Go.
- Halaman web "Connect" (token, potongan konfigurasi): irisan berikutnya. Tahap ini cukup dokumen cara pakai.

## Anti-tujuan
Agen yang mengarang angka. Tool harus mengembalikan angka mentah plus asal datanya, dan deskripsi tool menyuruh
agen menyebut asal itu; agen yang tidak punya angkanya harus bilang tidak tahu.

## Pendekatan yang dipertimbangkan
1. **MCP tipis di atas API GraphQL (dipilih).** Biner baru `api/cmd/mcp` (modul Go yang sama) memanggil
   `http://127.0.0.1:28090/query`. Batas kompleksitas, validasi, dan role `bi_readonly` ikut terpakai.
2. MCP langsung membaca Postgres/`store`. Lebih cepat dan memudahkan tool baru, tetapi melewati batas API dan
   menambah satu permukaan yang memegang kredensial database.
3. Panel chat di web (BYOK di browser). Ditolak: pengguna yang menginginkan konektor tidak butuh kunci di browser,
   dan menambah risiko XSS atas kunci.

Dua pilihan penting yang diambil tanpa persetujuan eksplisit (tandai bila salah): **Go** sebagai bahasa (stack
proyek sudah Go; tidak menambah runtime), dan **SDK MCP resmi Go** (`github.com/modelcontextprotocol/go-sdk`,
versi dikunci saat rencana ditulis).

## Katalog tool (tahap 1, 17 tool, semua read-only)
Dinamai menurut maksud; filter bersama `from`, `to` (tanggal), `countries` (maks 50, aturan sama dengan API).

| Kelompok | Tool | Sumber GraphQL |
|---|---|---|
| Konteks | `get_data_coverage` (rentang data, periode parsial, GBP, kalender retail) | `kpis.dataFrom/dataTo` + teks tetap |
| Ringkasan | `get_kpis`, `get_sales_trend(grain)`, `get_top_products(limit)` | `kpis`, `salesTrend`, `topProducts` |
| Negara | `list_countries`, `get_top_countries(metric=revenue\|orders\|aov\|growth, limit)`, `get_country_profile(country)`, `compare_countries(countries[])`, `get_continent_breakdown` | `countrySummary` (+ `kpis`, `salesTrend`, `topProducts` untuk profil) |
| Pelanggan | `get_rfm_segments`, `get_segment_transitions(from,to)` | `rfmSegments`, `rfmSnapshots`, `segmentTransitions` |
| Analitik | `get_basket_pairs`, `get_product_companions(stock_code)`, `get_growth_bridge`, `get_year_forecast` | `basketPairs`, `productCompanions`, `growthBridge`, `yearForecast` |
| Pipeline | `get_pipeline_runs(last)`, `get_data_quality(run_id?)` | `pipelineRuns`, `dataQuality` |

Pengurutan dan pemotongan (`get_top_countries`, `compare_countries`, `get_continent_breakdown`) dihitung di
lapisan MCP sebagai fungsi murni di atas `countrySummary`. Metrik `get_top_countries`: `revenue`, `orders`,
`aov` (revenue/orders), dan `growth` (`CountryStat.yoyPct`; negara dengan `yoyPct` null atau kurang dari 10
pelanggan dikeluarkan dan hal itu dinyatakan di `provenance`). Koreksi atas draf awal yang keliru menyebut
YoY per negara belum ada di API. Uang tetap string desimal (tanpa float), seperti API.

**Bentuk hasil:** `structuredContent` JSON berisi `data` dan blok `provenance`
`{from, to, currency:"GBP", partialPeriods, thinCountries?, source:"<nama query>"}`, plus satu teks ringkas.
Galat API dipetakan ke teks Indonesia/Inggris yang ringkas (kode `BAD_USER_INPUT` menjadi pesan yang bisa
diperbaiki agen), bukan pesan mentah.

**Resource:** `glossary://caveats` (tertanam di biner): semua uang GBP, data 2009-12-01..2011-12-09, minggu
parsial, prakiraan hanya satu tahun basis dan bukan janji, RFM statis tanpa filter, `countrySummary` mengabaikan
`countries`, negara dengan kurang dari 10 pelanggan tipis. Kontrak ODCS sebagai resource: irisan berikutnya.

**Prompts:** `review_country(country)` dan `explain_latest_dq_run`.

## Keamanan
- Biner mendengarkan di `127.0.0.1:28091` (port baru, tercatat di CLAUDE.md dan `.env.example`); stdio juga
  didukung untuk klien lokal.
- Streamable HTTP: header `Authorization: Bearer <MCP_TOKEN>`; token hanya dari `.env` (nama variabel di
  `.env.example`), dibandingkan dengan `subtle.ConstantTimeCompare`; token kosong membuat server menolak start
  untuk mode HTTP. Pemeriksaan `Origin` (tolak asal tak dikenal), batas ukuran body dan hasil, batas laju sederhana.
- Tidak ada tool menulis; semua diberi anotasi `readOnlyHint`. Teks dari data (nama produk) diberi label
  sebagai data di hasil; kerusakan terburuk adalah jawaban menyesatkan, bukan penulisan atau kebocoran.
- Pesan galat dan log tidak memuat token, Customer ID, atau data baris.

## Pengujian dan bukti (kriteria selesai)
- Tes unit per tool dengan server GraphQL palsu (`httptest`): pemetaan argumen, penghitungan urut/potong,
  blok `provenance`, pemetaan galat.
- Tes protokol dengan klien MCP in-memory dari SDK: `tools/list` memuat 17 tool, semuanya `readOnlyHint`;
  skema argumen menolak masukan di luar batas.
- Tes keamanan: tanpa token 401, token salah 401, Origin asing ditolak, token kosong gagal start.
- Integrasi pada data asli: `get_kpis` tanpa filter = 17068582.72 (sama dengan `sum(revenue)` di
  `marts.fact_sales`); `get_top_countries` dicocokkan dengan psql; `get_data_quality` dengan tabel `ops`.
- Dicoba sungguhan dari Claude Code (`claude mcp add --transport http ...`) pada tiga pertanyaan nyata, hasil
  ditempel apa adanya. Belum terbukti sampai itu dilakukan: Claude Desktop dan ChatGPT, URL publik.
- Perubahan dokumen: baris perubahan di `PLAN.md` dan paragraf status di `CLAUDE.md` (tanpa menulis seolah
  fitur lain sudah ada). Tidak ada mart baru, jadi tidak ada kontrak ODCS baru.

## Diserahkan ke pembangun
Susunan paket Go, nama berkas, pilihan pustaka untuk batas laju, dan teks deskripsi tool (kunci keberhasilan
agen: ditulis dengan contoh pertanyaan dan batas data).
