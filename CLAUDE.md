# CLAUDE.md

Capstone Advanced Data Engineering, **Group 1 DE Advanced**. Pipeline data lake penjualan ritel online
dari dataset UCI Online Retail II. Rencana lengkap ada di [`PLAN.md`](PLAN.md); baca itu dulu
sebelum mengubah arsitektur atau urutan fase.

## Status

Fase 0–9 selesai dan terbukti pada data asli (pipeline Python, dbt, kontrak ODCS, DQ dan rekonsiliasi, Airflow,
alert Telegram/Slack). Satu hal belum terbukti: pesan Telegram sungguhan (butuh token bot). BI irisan 1 (API Go
GraphQL read-only + web React: halaman Overview dan Pipeline & DQ) selesai dan terbukti pada data asli (revenue API
= `sum(revenue)` di `marts.fact_sales` = 17068582.72, tes Go dan web lulus, dicek di browser). BI irisan 2 (Overview v4: header + filter bar, KPI dengan delta tahun lalu, tren dengan grain Bulanan/Kuartal/Tahunan, segmentasi RFM, revenue per negara, produk teratas, peta heksagon; tema Chakra tanpa warna hardcode) selesai dan terbukti pada data asli: revenue API = `sum(revenue)` di `marts.fact_sales` = 17068582.72; delta YoY rentang 2011-01-01..2011-11-30 cocok dengan psql sampai 4 desimal; RFM 5852 pelanggan (Champions 1463); semua query baru <= 1,4 s (terukur); dicek di browser (desktop, 390 px, mode gelap lewat kelas `dark`). Tes diverifikasi pada HEAD 4e8d121: Go `make api-test` 113 tes tingkat atas lulus (+4 subtes), 0 gagal, 0 SKIP; web 331 tes di 36 berkas, typecheck dan build bersih; Python unit 78 lulus (34 ditandai integration, tidak dijalankan di `make test`); tes integrasi 34 lulus, lalu `make dbt-build` otomatis (PASS=203, kalender kembali 2009-02-01..2012-01-28, fact_sales 776579 baris / 17068582.72); dokumen dashboard penuh (7 pilihan) diterima API dalam 1,33 s, 150 alias `countrySummary` dan 60 alias `pipelineRuns` ditolak dengan galat kompleksitas generik; browser: desktop 1440 px, scrollWidth 390 px, `?yoy=0`, negara di luar delapan teratas tetap terlihat, 60 parameter negara dibatasi 50, halaman Pipeline & DQ 15 cek. Catatan jujur: delta YoY tampil "–" pada rentang bawaan (tidak ada data tahun sebelumnya); Vite memperingatkan chunk > 500 kB (utama 748,93 kB; TrendChartCanvas lazy 560,68 kB; peta/atlas 107,78 kB). Belum terbukti/diketahui: tidak ada perbandingan otomatis dengan prototipe desain pemilik (tangkapan layar hanya dilihat mata); cacat kosmetik yang sengaja dibiarkan (warna Berisiko dan Champions mirip; peta heksagon: negara kecil dan garis callout bersilang; di ponsel callout peta tumpang tindih dan nama podium terpotong); tata letak filter bar pada 1440 px belum dicek ulang sesudah input tanggal diganti tombol pemilih (sebelumnya membungkus dua baris karena lebar input bawaan); pembagian `ntile` RFM memecah pelanggan dengan jumlah order sama ke bucket F berbeda (lihat spec Overview v4); mode gelap kini punya tombol di header (zustand persist, kunci `retail-bi-color-mode`, default mengikuti `prefers-color-scheme`; belum dicek kontras tiap komponen di mode gelap); pesan Telegram sungguhan. 
BI irisan 3 sebagian dibuat (HEAD sesudah commit ini): halaman **Analytics** (`/analytics`; `/insight` dialihkan) dengan kartu Keranjang belanja (pasangan produk, support/confidence/lift; filter tanggal berlaku, negara tidak), Prakiraan sisa tahun (rasio musiman satu tahun basis; berlabel perkiraan, pita lebar), Jembatan pertumbuhan YoY (dekomposisi LMDI eksak pada minggu sama) dan Transisi segmen RFM antar kuartal; drill-down "Sering dibeli bersama" di Produk Teratas Overview; toggle "Bandingkan tahun lalu" dihapus (seri LY selalu tampil). Mart dbt baru: `weekly_sales`, `customer_rfm_quarterly`, `basket_product_weekly`, `basket_pair_weekly` (300 produk teratas, 153 MB). Terverifikasi: `make dbt-build` hijau; `make api-test` lulus; web 689 tes, typecheck bersih; angka API dicocokkan dengan psql (jembatan, keranjang, transisi); dicek di browser (1440 px gelap/terang, 390 px tanpa overflow oleh agen). Belum diverifikasi: UI bahasa Inggris dan keadaan galat Analytics hanya lewat tes unit; kontrak ODCS untuk mart irisan 3 belum ditulis; model churn belum ada. Prakiraan hanya punya satu tahun basis (TR 2010), jadi jangan dibaca sebagai janji.
Halaman **Negara** (`/countries`, HEAD sesudah commit ini) dibuat: sorotan portofolio (konsentrasi, pertumbuhan, AOV, loyalitas, data tipis), revenue per benua (seed `country_continent` -> `dim_country.continent` -> `CountryStat.continent`; tombol Tanpa UK), klaster negara (K-Means deterministik di browser atas log revenue, log AOV, pesanan per pelanggan; k 2-5 dipilih silhouette; negara < 10 pelanggan tidak diklasterkan), tabel perbandingan yang dapat diurutkan dan difilter benua, dan profil satu negara (KPI, tren, produk teratas lewat `filter.countries`). Terverifikasi: `make dbt-build` PASS=238; `make api-test` lulus; web 718 tes, typecheck bersih; dicek di browser (gelap, 1440 px). Belum: segmen RFM per negara (skor RFM global), prakiraan/jembatan/keranjang per negara, UI bahasa Inggris dan 390 px halaman Negara hanya lewat tes unit/belum dilihat, klaster dihitung di web (bukan mart yang dapat direproduksi), kontrak ODCS `country_continent`. Semua uang dalam GBP (£), mata uang sumber dataset.
Irisan 3 sisanya (halaman Produk/Pelanggan terpisah, Calendar, Data Catalog) dan irisan 4 BI **belum dibuat** (halaman Produk/Pelanggan terpisah, Calendar, Data Catalog, klaster pelanggan); jangan menulis seolah-olah fiturnya ada.

Konektor MCP (`docs/mcp.md`; label tanggal proyek 2026-11-29; dijalankan sesudah run DQ 2026-11-24): server MCP read-only (BYOK) dengan 17 tool, resource glossary, dan prompt di atas API BI; HTTP (bearer, Origin, batas laju per proses, loopback; `MCP_AUTH=none` untuk tanpa token, hanya host loopback) dan stdio. Terbukti pada data asli (diukur pada working tree sebelum commit: HEAD 1840292 + perubahan MCP yang belum di-commit) lewat klien MCP sekali pakai: `get_kpis` revenue = 17068582.72 = `sum(revenue)` di `marts.fact_sales` (776579 baris); `get_top_countries(revenue,3)` = psql (UK 14288773.50, EIRE 586626.08, Netherlands 549773.41); `get_data_quality` 15 PASS = `ops.dq_results`; 17 dari 17 tool sukses tanpa galat kompleksitas; `make api-test` hijau pada semua paket tanpa SKIP, `go test ./internal/mcp ./cmd/mcp -race -count=1` ok, 117 fungsi Test tingkat atas di api/internal/mcp + api/cmd/mcp, web 724 tes (diukur sebelumnya); dicoba dari Claude Code 2.1.332 (tiga pertanyaan, tool terpanggil benar). Belum: Claude Desktop, ChatGPT/Claude.ai, URL publik/tunnel, OAuth, klaster/insight negara lewat MCP, halaman Connect di web; percobaan token gagal tidak dibatasi laju; token hanya diperiksa panjangnya (>= 16 karakter), bukan entropi; pemakaian dari browser/CORS di luar lingkup.
Konektor MCP, irisan label tanggal proyek 2026-11-30 (`docs/mcp.md`, Bukti 6; working tree sebelum commit): 21 tool (tambahan `get_new_customers`, `compare_periods`, `get_country_retention`, `get_rejects_by_reason`; perluasan `get_top_products` sort/orders/customers/bulkDriven, `get_top_countries` metric customers, `get_data_coverage` rfmSnapshots). Menambah mart dbt `customer_first_country`, `customer_acquisition_monthly`, `country_retention`, `country_rfm_segments` (dengan kontrak ODCS), tabel `ops.reject_reasons` (`sql/006_reject_reasons.sql`; `make db-bi-role` mungkin perlu dijalankan ulang agar `bi_readonly` bisa membacanya; database yang dibuat sebelum irisan ini perlu `make db-init` (atau `make up`) untuk membuat tabel itu sebelum `make run` berikutnya, karena tanpa tabel itu `stage_clean` gagal), dan query API `newCustomers`, `countryRetention`, `rejectReasons`, `productComparison`. Terbukti pada data asli lewat klien MCP sekali pakai (API dibangun ulang dari kode baru): 21 dari 21 tool sukses; pelanggan baru 5852 = `count(*)` `marts.customer_summary`; UK kuartal 2010-10-01 = 707 baru / 1752 returning = psql; `compare_periods` produk UK 2010 vs 2011 (B sampai 2011-12-31) untuk 23843, 85123A, 22502 = psql (juga B sampai 2011-11-30); top produk menurut orders dan customers, top negara menurut customers, retensi Germany (107 / 84 / 78,5%), dan `get_rejects_by_reason` (290792 = 1067371 - 776579, enam alasan) = psql; 23843 `bulkDriven` true (80995 unit, 1 order). Pengungkapan: `ops.reject_reasons` untuk `run-20261124T072552-570b5a` adalah BACKFILL dari eksekusi langkah clean yang berjalan kemudian atas raw immutable yang sama (dijalankan sekali dengan id ad-hoc, barisnya dipindahkan ke run nyata terbaru); run lama tidak punya rincian (`detailRecorded` false). Performa: `topProducts` dengan orders/customers/maxOrderUnits/bulkDriven atau sort ORDERS/CUSTOMERS terukur sekitar 1,8 s dari klien MCP pada data penuh tanpa cache (sekitar 1,7 s menurut pengukuran API sebelumnya; pilihan field web tetap sekitar 0,7 s), `productComparison` 0,3-1,6 s; pernyataan "<= 1,4 s" di atas hanya berlaku untuk query irisan 2 yang lebih lama, bukan jalur baru ini. Empat kontrak mart baru lulus `datacontract` pada `make run` `run-20261125T215142-a09ce5` (semua tahap SUCCESS; alert Telegram gagal karena token bot kosong, tidak menghentikan run; `validate_contract_marts` 13 kontrak, rekonsiliasi 15 PASS, `ops.reject_reasons` 6 baris = 290792). Belum: kontrak ODCS `ops.reject_reasons`; empat mart baru belum masuk tes integrasi `test_contracts_marts.py`; klaster/insight negara lewat MCP; halaman Connect, OAuth, URL publik, Claude Desktop/ChatGPT; 21 tool belum dicoba dari Claude Code; halaman Pipeline menampilkan raw/processed/rejected kosong untuk task selain clean (rancangan API). Jumlah tes MCP: 169 fungsi Test tingkat atas di api/internal/mcp + api/cmd/mcp (working tree sebelum commit). Verifikasi akhir (gelombang perbaikan review akhir, working tree sebelum commit): `make api-test` 348 PASS / 0 FAIL / 0 SKIP (hitungan termasuk subtes); `make test-integration` 34 passed (termasuk `test_idempotency_two_runs_identical`) lalu `make dbt-build` PASS=274, kalender mart berakhir 2012-01-28, 0 baris bulan fiktif; Python unit 81 passed; `make run` `run-20261125T215142-a09ce5` SUCCESS dengan 13 kontrak mart; `make web-test` 724 lulus (verifikasi sebelumnya, web tidak berubah).

Halaman **Docs** (`/docs`, label tanggal proyek 2026-11-30): dokumentasi di web; isi duduk langsung di atas kanvas (tanpa kartu), menu aktif berlatar biru lembut dengan teks biru (accent.subtle/accent.fg, gaya slate), judul bagian berchip ikon Tabler (`@tabler/icons-react` 3.53.0), tabel bergaya dokumentasi tenang (tanpa bingkai, kepala tebal bergaris, kode dalam chip `tint.*`/`chipFg.*`: abu slate dengan teks hitam-slate di mode terang, berwarna di mode gelap), blok kode berwarna sintaks (token code.*), dan tombol Sebelumnya/Berikutnya di dasar halaman mengikuti urutan baca di `web/src/docs/order.ts` (5 halaman tetap lalu 21 tool). Tiga artikel dwibahasa dari `web/src/docs/articles.ts` (Tentang produk di `/docs`, Yang kita bangun di `/docs/platform`, Data dan definisi di `/docs/data`; angkanya dari data asli: revenue 17068582.72, 1067371 = 776579 + 290792, enam alasan penolakan; dijaga `articles.test.ts`: struktur id/en sama dan alasan berjumlah 290792; isinya ditulis tangan, jadi bisa usang bila proyek berubah) dan dokumentasi konektor MCP. Sidebar bertingkat (Pengantar: tiga artikel; Konektor MCP: Ringkasan `/docs/mcp`, Sambungkan; Tool MCP: enam grup berisi 21 tool), halaman tiap tool (bilah `tools/call`, contoh permintaan JSON-RPC dengan tab json/respons, nomor baris, tombol salin, tabel argumen), id/en, mode gelap Tokyo Night dan terang. Isi tool (nama, deskripsi, skema argumen) DIBANGKITKAN dari `tools/list` server MCP sungguhan oleh `web/scripts/gen-mcp-catalog.mjs` (`make docs-gen`) ke `web/src/docs/mcpCatalog.ts`; hanya pengelompokan dan contoh argumen yang ditulis tangan, dan skrip gagal bila server dan pengelompokan tidak cocok. Terverifikasi: typecheck bersih, web 807 tes lulus (termasuk kontras token `code.*` dan integritas katalog), dicek di browser (1440 px gelap, 390 px tanpa overflow pada kelima rute Docs). Belum: contoh "respons" hanya bentuk amplop (bukan angka nyata); deskripsi tool dan argumen di UI bahasa Inggris adalah terjemahan tulis tangan di `web/scripts/mcp-catalog-en.mjs` (server hanya mengembalikan teks Indonesia; skrip pembangkit gagal bila ada tool atau argumen tanpa terjemahan, dan tes menjaga tidak ada kata Indonesia tersisa); di ponsel sidebar tampil bertumpuk di atas isi (tanpa menu lipat); katalog harus dibangkitkan ulang bila tool berubah; halaman Negara sudah overflow horizontal di 390 px (539 px) sebelum Docs, tidak diperbaiki.

Navigasi web bertingkat (label tanggal proyek 2026-11-30; belum di-commit saat ditulis): navbar atas berisi empat kelompok (Dashboard, Jelajahi, Data, Docs) dari `web/src/app/nav.ts`; bilah tab kelompok aktif (`SectionTabs`) tampil di atas isi halaman bila kelompok punya >= 2 tab (kini hanya Dashboard: Overview dan Analytics). Tiap tab tetap rute sendiri, jadi tautan dan query string filter lama tidak berubah. Menambah halaman = menambah satu tab di `nav.ts`. Terverifikasi: typecheck bersih, web 814 tes lulus, dicek di browser (1440 px gelap/terang, 390 px tanpa overflow). Belum ada: halaman Produk, Pelanggan, Kalender, Katalog Data (kelompok Jelajahi dan Data masih satu tab, jadi bilah tab belum tampil di sana); tab dan item navbar memakai gaya pil yang sama sehingga hierarkinya masih mirip.

Port lokal khusus proyek ini (semua di 127.0.0.1, bisa diubah di `.env`): Postgres 15432, MinIO 19000/19001, API BI 28090, konektor MCP 28091, web dev 25173,
Airflow 28088.

## Stack

Python 3.12 + `uv` (extract, clean, load) · MinIO · PostgreSQL 16 · dbt-postgres · ODCS +
`datacontract-cli` · Airflow 2.x · Go + gqlgen (GraphQL) · React + TypeScript + Vite · Docker Compose ·
alerting Telegram (Slack opsional).

## Struktur (target, lihat PLAN.md bagian 4)

```
pipeline/   Python: extract, clean, load, quality, notifier
contracts/  kontrak ODCS (*.odcs.yaml)
dbt/        staging, intermediate, marts, retail calendar
api/        Go GraphQL
web/        React BI
airflow/    DAG
diagrams/   diagram Archify (architecture, dataflow, workflow)
```

## Perintah

Sudah tersedia: `make data` (unduh zip UCI, ekstrak xlsx, konversi ke CSV; langkah yang keluarannya ada dilewati) · `make up` (role `bi_readonly` dilewati dengan peringatan bila `BI_DB_PASSWORD` kosong; `make db-bi-role` membuatnya) · `make run` · `make dbt-build` · `make airflow-up` · `make test` / `cd pipeline && uv run pytest -q` · `make bi-up` (API BI di container, profile `bi`, http://127.0.0.1:28090) · `make bi-down` · `make api-test` (tes fixture memakai run_id `bi-test-*`, disapu sebelum dan sesudah suite store) · `make api-gen` (regenerasi gqlgen; struct `Resolver` di `api/internal/graph/deps.go` tidak ditimpa) · `make web-dev` (Vite di http://localhost:25173) · `make web-test` · `make mcp-run` (konektor MCP HTTP di http://127.0.0.1:28091/mcp, butuh `MCP_TOKEN` >= 16 karakter; lihat `docs/mcp.md`).

Date picker retail dan i18n (HEAD 8603e0d): (a) pemilih rentang kalender retail (desain pemilik "Retail Date Picker Minimal") dibangun dan menggantikan dua input tanggal bawaan. Mesin kalender TypeScript `web/src/lib/retailCalendar.ts` dilintas-cek dengan `marts.dim_retail_calendar` untuk 36 periode tahun retail 2009-2011; FY2012 (53 minggu) hanya dicek terhadap batas yang diberikan pemilik karena dim berakhir 2012-01-28. Popover dua panel bulan dengan nomor minggu, mode minggu, tampilan bulanan/tahunan, pola 4-4-5/4-5-4/5-4-4, batas data, satu rentang kontigu. (b) UI dwibahasa Indonesia/Inggris: default Indonesia, tombol `ID | EN` di header, pilihan disimpan lewat zustand `persist` di `localStorage` (kunci `retail-bi-lang`), tanpa parameter URL; angka mengikuti bahasa; pesan galat API dipetakan per kode ke teks lokal. (c) Baris ketiga Overview: Ringkasan Segmen dan Peta masing-masing selebar halaman, bertumpuk. (d) Terverifikasi di HEAD 8603e0d: web `npx vitest run` 44 berkas / 514 tes lulus, `tsc --noEmit` bersih, build berhasil (chunk utama 863,28 kB, gzip 255,13 kB), penjaga warna literal bersih; backend tidak berubah sejak 4e8d121. Belum dibuktikan: bentuk jamak "1 product/1 customer" tidak terlihat di UI nyata (hanya tes unit); pemetaan galat jaringan hanya diuji dengan tiruan, dan dengan server nyata hanya untuk kode galat.

Perilaku baru (Wave T): "Bandingkan tahun lalu" aktif secara bawaan seperti desain pemilik; param URL `yoy` dihilangkan saat aktif, `yoy=0` mematikan, nilai sampah kembali ke aktif (tautan irisan 1 tanpa param dulu berarti mati, kini berarti aktif). Sebelum pemilih retail, input tanggal menampilkan batas data bila rentang belum diatur.

Baru di irisan 2: query GraphQL `countrySummary`, `topProducts`, `rfmSegments`, field `kpis.yoy`, grain `QUARTER`; mart dbt `customer_rfm` (dibangun oleh `make dbt-build`).

Belum tersedia: fitur BI irisan 3–4.

## Catatan operasional

- **PENTING:** `make test` hanya menjalankan tes tanpa marker `integration`. Tes integrasi Python (`make test-integration`, atau `pytest` penuh tanpa filter) memuat bulan **fiktif** (2098/2099, di `test_load.py` dan `test_idempotency.py`) ke `raw_lake.sales` yang **hidup**; fixture menghapus baris fiktif itu saat teardown. Teramati (irisan 2): setelah `pytest` penuh (termasuk tes integrasi), `marts.dim_retail_calendar` memanjang sampai 2099 dan tes tren API gagal; `make dbt-build` memulihkannya. Dugaan penyebab (belum direproduksi): marts terbangun saat bulan fiktif masih ada di `raw_lake.sales`, dan tidak dibangun ulang setelah barisnya dihapus. `make test-integration` (Makefile) kini selalu menjalankan `make dbt-build` sesudahnya dan mempertahankan exit code pytest (build ulang yang gagal juga menggagalkan target), jadi marts pulih otomatis. Menjalankan `pytest` langsung (di luar make) tetap perlu `make dbt-build` lalu `make api-test` manual.

- **Token warna web:** token semantik yang namanya sama dengan bawaan Chakra (`bg.subtle`, `bg.panel`, `fg.muted`, `border.subtle`, dst.) memakai kondisi `_light` di bawaan Chakra, yang lebih spesifik daripada `base`. Karena itu helper `v()` di `web/src/theme/tokens.ts` mengisi `base` DAN `_light`; tanpa itu nilai terang kita kalah diam-diam (teramati: `border.subtle` terang tampil `#fafafa`, bukan nilai di tokens.ts, sampai diperbaiki).

## Aturan data (penting)

- **Pipeline tidak membaca xlsx.** Xlsx dikonversi sekali ke CSV (semua kolom sebagai teks), pipeline hanya memakai CSV.
- Zona `raw/` **immutable**: tidak pernah diubah atau ditimpa dengan isi berbeda. Simpan SHA-256.
- Satu baris ditolak hanya dengan **satu** `reject_reason` (alasan pertama yang cocok), supaya rekonsiliasi tidak menghitung ganda.
- Normalisasi `StockCode` (`UPPER(TRIM(...))`) **sebelum** dedup dan agregasi.
- Revenue memakai `NUMERIC(14,2)`, bukan float.
- Semua tahap harus **idempotent**: path deterministik, `DELETE` + `INSERT` per partisi bulan dalam satu transaksi. Menjalankan dua kali harus menghasilkan data identik.
- Setiap tahap harus bisa direkonsiliasi: `raw = processed + rejected`, dan total revenue cocok antar tahap.
- Kontrak ODCS ditulis **lebih dulu** (contract-first). Perubahan yang menghapus kolom atau mengubah tipe adalah breaking change dan menaikkan versi mayor.
- Pemodelan analitik (dimensi, fakta, curated, retail calendar) dikerjakan **dbt**, bukan Python.
- Dua konsep waktu terpisah: **fiscal year** berbasis bulan di `dim_date` (prefix `fiscal_*`, dikonfigurasi lewat objek var dbt `fiscal_settings: {start_month, start_day}`, default 1 April) dan **retail calendar** NRF 4-5-4 di `dim_retail_calendar` (prefix `retail_*`). Jangan mencampur nama kolomnya.
- Retail calendar: pola configurable. Tahun 53 minggu harus punya unit test walau tidak ada di data.
- Data hanya 2009-12-01 s/d 2011-12-09: tandai periode parsial, jangan disembunyikan.

## Keamanan

- Token dan kredensial (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SLACK_WEBHOOK_URL`, password Postgres/MinIO) hanya di `.env` atau Airflow Connection. `.env.example` hanya berisi nama variabel.
- API BI memakai role Postgres **read-only** pada schema `marts` dan `ops`.
- Pesan alert tidak boleh memuat Customer ID atau data baris; hanya angka agregat.
- `data/` dan `.env` jangan pernah di-commit.

## Konvensi

- Dokumen, komentar rencana, dan teks diagram berbahasa **Indonesia**; teks UI web dwibahasa (id default, en) lewat katalog di `web/src/i18n/messages/`; kode, nama kolom, dan identifier berbahasa Inggris (`snake_case`).
- Jangan menambah fitur di luar `PLAN.md` tanpa mengubah rencananya lebih dulu.
- Setiap fase selesai hanya bila kriteria di tabel roadmap `PLAN.md` terpenuhi dan terbukti (tes atau output), bukan karena kodenya sudah ditulis.

## Diagram

Dibuat dengan skill **archify** dari spec JSON di `diagrams/<tipe>/<tipe>.json`.

1. `archify validate <tipe> <spec> --quality showcase` lalu `archify deliver ...`
2. `archify visual-check <html>`, lalu **hapus** berkas `*.visual-check.*` yang dihasilkannya. Di `diagrams/<tipe>/` hanya disimpan `<tipe>.json` dan `<tipe>.html`.

## Git

- Commit atau push **hanya jika diminta**.
- Setiap commit **wajib** diakhiri trailer co-author ini, persis:

  ```
  Co-Authored-By: Group 1 DE Advanced <kelompok-1>
  ```

  Bagian dalam `<...>` sengaja hanya username grup (`kelompok-1`), bukan alamat email lengkap.
- Pesan commit singkat dan menjelaskan alasan perubahan. Trailer co-author ada di baris paling akhir, dipisah satu baris kosong dari isi pesan.
- Jangan commit file dari `data/` atau `.env`.
- Deskripsi pull request tidak memakai atribusi lain kecuali diminta.
