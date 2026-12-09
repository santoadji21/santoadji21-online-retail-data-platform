# BI Sendiri (Go GraphQL + React) — Desain

Status: disetujui pemilik pada 2026-11-24 ("okay lets work on this branch", lalu "go ahead"). Melengkapi `PLAN.md` bagian 13 dan mengubah beberapa keputusannya (lihat "Perubahan terhadap PLAN.md").

## Maksud dan alasan

Data platform (fase 0–9) sudah menghasilkan star schema, 6 tabel curated, kalender retail NRF 4-5-4, fiscal year, dan tabel `ops` untuk run, DQ, kontrak, dan alert. BI ini membuat hasil itu bisa dilihat dan dipakai orang: angka penjualan yang benar, periode parsial yang jujur, dan bukti bahwa pipeline sehat dan terekonsiliasi.

Pembaca dan tujuan yang diasumsikan (**asumsi saya, belum dikonfirmasi**): penilai atau pembimbing capstone dan anggota grup. Dalam lima menit pertama mereka harus bisa menyimpulkan (1) berapa penjualan dan bagaimana trennya, termasuk dibanding tahun lalu menurut kalender retail, dan (2) bahwa data itu bisa dipercaya karena pipeline lolos rekonsiliasi dan kontrak. Bila pembaca sebenarnya lain, urutan halaman di bawah yang paling mungkin berubah.

## Tujuan

- Dashboard yang menampilkan KPI, tren dengan grain berbeda, dan perbandingan tahun lalu yang memakai `dim_retail_calendar` (bukan hitungan di frontend).
- Halaman Pipeline & DQ yang menampilkan run terakhir, hasil rekonsiliasi, dan status kontrak langsung dari `ops`.
- Periode parsial (awal dan akhir rentang data, tahun fiskal/retail yang tidak penuh) selalu diberi penanda visual, tidak disembunyikan.
- API read-only yang aman: role Postgres hanya `SELECT` pada `marts` dan `ops`, tanpa mutation data bisnis.

## Bukan tujuan

- Tidak mengubah data atau memicu pipeline dari BI.
- Tidak ada autentikasi pengguna, multi-tenant, atau peran (dashboard lokal untuk demo).
- Mobile-friendly cukup (layout tidak rusak), bukan prioritas.
- Bukan alat query bebas: hanya query yang ada di skema.
- Segmentasi RFM, Playwright, dan CI ada di daftar stretch `PLAN.md`, di luar desain ini.

## Anti-tujuan (dianggap gagal walau fungsinya jalan)

- Angka di BI tidak cocok dengan `fact_sales`/tabel curated (revenue total harus 17.068.582,72 pada data saat ini).
- Menjumlahkan `customers` antar periode. Jumlah pelanggan distinct tidak boleh dijumlahkan.
- Perbandingan tahun lalu dihitung di frontend atau dengan aturan yang berbeda dari `ly_date = date - 364`.
- Token, kredensial, atau data baris (Customer ID) bocor lewat API, log, atau pesan error.

## Batasan

- Tumpukan ditetapkan: Go (gqlgen, pgx, sqlc), React + TypeScript + Vite, React Query, Chakra UI, Zustand, dayjs.
- Terhubung ke Postgres proyek (host 127.0.0.1, port dari `.env`, saat ini 15432); semua port milik proyek terikat ke 127.0.0.1.
- Port baru: API 28090, dev server web 25173 (sudah dicek bebas), dapat diubah lewat `.env`.
- Kode dan identifier berbahasa Inggris (`snake_case` untuk kolom), dokumen dan teks UI berbahasa Indonesia.
- Revenue `NUMERIC(14,2)`: API mengirim sebagai string desimal (scalar `Decimal`), bukan float. Frontend memformat tanpa menghitung ulang.
- Data hanya 2009-12-01 s/d 2011-12-09.

## Pendekatan yang dipertimbangkan

1. **Irisan vertikal bertahap (dipilih).** API kecil dan halaman pertama dibangun dan diuji ujung ke ujung, lalu diperlebar per irisan. Menguji seluruh tumpukan (role read-only, codegen, React Query, Chakra, Zustand) sejak awal; risiko integrasi ketahuan murah. Kekurangan: skema GraphQL tumbuh bertahap, sehingga perlu codegen dijalankan tiap irisan.
2. **API lengkap dulu, frontend sesudahnya.** Skema final di awal, tetapi tidak ada yang bisa dilihat sampai belakangan dan salah paham kontrak baru ketahuan lambat.
3. **Frontend dulu dengan data tiruan.** Cepat terlihat, tetapi angka palsu mudah lolos dan mengaburkan anti-tujuan "angka harus cocok".

Dipilih: 1. Keputusan ini diambil bersama pemilik proyek ("go ahead" atas usulan irisan vertikal).

## Keputusan desain

Tercantum sebagai **keputusan pemilik** bila datang dari pemilik proyek, dan **pilihan saya** bila saya yang menentukan.

Keputusan pemilik: Go GraphQL; React Query, Chakra UI, Zustand, dayjs atau luxon; irisan vertikal.

Pilihan saya (silakan koreksi):

- **Klien data:** `graphql-request` + GraphQL Codegen (`typescript-react-query`), jadi hook bertipe dari skema Go.
- **Grafik:** ECharts (Chakra tidak punya grafik; perlu overlay tahun lalu dan penanda parsial).
- **dayjs**, bukan luxon: data berupa tanggal tanpa zona waktu. Perhitungan pekan/periode retail tetap dari `dim_retail_calendar`.
- **Filter global di Zustand** (rentang tanggal, grain, negara, bandingkan tahun lalu) dan disinkronkan ke query string URL.
- **Scalar kustom** `Date` (ISO `YYYY-MM-DD`) dan `Decimal` (string).
- **Role Postgres:** `bi_readonly` dibuat lewat `sql/005_bi_readonly.sql`; kata sandi dari `.env` (`BI_DB_PASSWORD`), `GRANT USAGE` + `SELECT` hanya pada `marts` dan `ops`, `default_transaction_read_only = on`.
- **Data Catalog:** API membaca `contracts/*.odcs.yaml` (dimount read-only ke container API) dan menggabungkan hasil validasi terbaru dari `ops.contract_results`. Tidak ada tabel baru untuk metadata kontrak.
- **Batas keamanan API:** limit kedalaman dan kompleksitas query, timeout per request, CORS hanya untuk origin dev web, pesan error generik ke klien (detail hanya ke log server, tanpa data baris).
- **Cache:** in-memory TTL 60 detik pada agregat; dibuang saat `pipeline_run_log` menunjukkan run sukses baru.
- **Pelanggan:** paginasi cursor, tanpa menampilkan data selain `customer_id` dan agregat (bukan nama/alamat; data tidak memilikinya).
- **Pekerjaan voucher (`GIFT_*`):** keputusan dibuang atau tidak adalah keputusan di dbt, bukan di BI. BI menampilkan apa yang ada di marts.

## Skema GraphQL (kontrak antara API dan web)

Mengikuti sketsa `PLAN.md` 13.1. Irisan 1 hanya mengimplementasikan `kpis`, `salesTrend`, `pipelineRuns`, `dataQuality`; sisanya menyusul sesuai irisan. `TrendPoint` memuat `period` (label), `periodStart`, `periodEnd`, `revenue`, `orders`, `units`, `lastYearRevenue`, `yoyPct`, `isPartial`. Kontrak antar-irisan: nama dan tipe di sketsa tidak berubah antar irisan (hanya menambah).

## Irisan pengerjaan

| Irisan | Isi | Selesai bila |
|---|---|---|
| 1 | Role `bi_readonly`; API: `kpis`, `salesTrend` (DAY, WEEK_RETAIL, PERIOD_RETAIL, MONTH, YEAR), `pipelineRuns`, `dataQuality`; web: shell Chakra, filter Zustand, Overview, Pipeline & DQ | Angka Overview sama dengan `fact_sales` (uji otomatis); `go test` dan `vitest` lulus; halaman dapat dibuka dan menampilkan data asli |
| 2 | API: `topProducts`, `countrySummary`, `customers` (cursor); halaman Produk, Negara, Pelanggan | Total per negara dan produk cocok dengan tabel curated |
| 3 | API: `retailCalendar`, `fiscalYears`, `dataContracts`; halaman Calendar (4-5-4, pekan sejajar) dan Data Catalog | Kalender tampil benar untuk tahun 52 dan 53 minggu; kontrak tampil dengan status terakhir |
| 4 | Dokumentasi (fase 13): README, data dictionary, `dbt docs`, catatan masalah, perbaikan teks `PLAN.md` | Orang lain dapat menjalankan dari nol dengan `make` |

Setiap irisan mendapat rencana implementasinya sendiri; rencana pertama mencakup irisan 1.

## Tes

- Go: `go test` terhadap Postgres sungguhan (container proyek, schema `marts`/`ops` yang sudah terisi) untuk resolver KPI dan YoY; uji bahwa role `bi_readonly` gagal untuk `INSERT`/`UPDATE`/`DROP`; uji batas kompleksitas query; uji bahwa pesan error tidak memuat data baris.
- Rekonsiliasi API: total `kpis.revenue` sama dengan `SUM(fact_sales.revenue)` dan jumlah per grain sama dengan total.
- Web: Vitest untuk komponen kunci (penanda parsial, format Decimal, sinkron filter-URL); smoke manual di browser untuk halaman irisan.
- `customers` tidak pernah dijumlahkan lintas periode (uji di API).

## Perubahan terhadap PLAN.md

Dilakukan saat irisan 4 (atau saat rencana disetujui bila lebih awal): bagian 3 (tech stack: React Query, Chakra UI, Zustand, dayjs, ECharts), bagian 13.2 (klien dan UI), keputusan terbuka #5 dan #6 ditutup, dan roadmap fase 10–13 dipecah menjadi 4 irisan di atas.

## Keputusan tambahan (pilihan saya setelah pembacaan oleh pembangun)

Semua di bawah ini adalah **pilihan saya**, bukan kesepakatan; koreksi bila perlu.

1. **Sumber data untuk query berfilter.** Tabel curated tidak punya kolom negara dan tidak ada tabel mingguan/periode retail. Karena itu: jalur tanpa filter memakai tabel curated (`daily_sales`, `monthly_sales`, `yearly_sales`); semua query dengan filter negara, rentang bebas, atau grain `WEEK_RETAIL`/`PERIOD_RETAIL` dihitung dari `marts.fact_sales` yang digabung dengan `dim_date`/`dim_retail_calendar`. `customers` selalu `COUNT(DISTINCT customer_key)` atas baris fakta yang terfilter pada tiap titik, tidak pernah dijumlahkan. Tidak ada mart dbt baru dan tidak ada kontrak baru di irisan 1 (data 776 ribu baris; cukup cepat). Uji: hasil jalur fakta sama dengan hasil curated pada query yang sama tanpa filter.
2. **YoY dan parsial.** `lastYearRevenue` dan `yoyPct` bertipe nullable sejak irisan 1. Keduanya diisi hanya bila periode tahun lalu (`ly_date` sepanjang titik) seluruhnya berada dalam rentang data; selain itu `null` (UI menampilkan "tidak tersedia", bukan 0). `isPartial` benar bila periode titik tersebut tidak seluruhnya berada dalam rentang data (memakai bendera di `dim_retail_calendar`/`dim_date`/`monthly_sales`/`yearly_sales` sesuai grain; untuk rentang bebas, dihitung dari batas data). YoY dimatikan (null) untuk periode parsial.
3. **`Kpis`.** Berisi `revenue`, `orders`, `units`, `customers`, `avgOrderValue`, plus `dataFrom`/`dataTo` (rentang data) dan `isPartial`. KPI retur/pembatalan **tidak** ada di irisan 1: `rejected/` tidak ada di marts/ops, dan jumlahnya (raw/processed/rejected) cukup ditampilkan pada halaman Pipeline & DQ dari `details` run terakhir di `ops.pipeline_run_log`. Angka 17.068.582,72 adalah `SUM(fact_sales.revenue)` tanpa filter pada data saat ini; uji membandingkan dengan nilai yang dihitung langsung dari fakta, bukan konstanta.
4. **`ops`.** `PipelineRun` memetakan 1:1 `ops.pipeline_run_log` (run_id, task, status, started_at, finished_at, ringkasan agregat dari `details`); `DqResult` memetakan 1:1 `ops.dq_results` (rekonsiliasi adalah baris DQ, bukan view). Cache menyertakan `run_id` sukses terbaru dalam kuncinya, dicek per request lewat satu query ringan; bila ada run berstatus `RUNNING`, cache dilewati (marts bisa setengah ditulis).
5. **Lingkungan uji dan role.** Uji Go berjalan terhadap Postgres proyek yang sudah terisi (`make up` dan `make run` adalah prasyarat; uji otomatis dilewati dengan pesan jelas bila `marts.fact_sales` kosong). Role dibuat oleh target Make `db-bi-role` yang idempotent (membuat atau memperbarui `bi_readonly` dengan kata sandi dari `.env` lewat variabel psql), dan dipanggil oleh `make up`; `sql/005_bi_readonly.sql` berisi hak akses dan memakai variabel tersebut.
6. **Enum `TimeGrain`.** Seluruh delapan nilai dideklarasikan sejak irisan 1. Irisan 1 mengimplementasikan `DAY`, `WEEK_RETAIL`, `PERIOD_RETAIL`, `MONTH`, `YEAR`, `RETAIL_YEAR`; nilai lain mengembalikan error GraphQL `NOT_IMPLEMENTED` dan toggle di UI hanya menampilkan yang tersedia.
7. **Filter.** `fiscalYear` dan `retailYear` digabung (irisan) dengan `from`/`to`, bukan menimpanya.
8. **Penerapan.** API ikut Docker Compose (profil `bi`) dengan target `make bi-up`; web dijalankan dengan `npm run dev` di port 25173.
9. **Titik tren yang terpotong filter.** Bila rentang `from`/`to` memotong sebuah periode (mis. bulan yang hanya sebagian masuk rentang), titik itu tetap ditampilkan dengan penjualan yang masuk rentang saja, ditandai `isPartial`, dan `lastYearRevenue`/`yoyPct` bernilai `null`. Alasan: membandingkan periode yang terpotong dengan periode tahun lalu yang penuh menyesatkan, sedangkan membuang titiknya menyembunyikan penjualan yang memang masuk filter.
10. **Aturan `isPartial` pada `Kpis`.** Satu aturan (`ResolvedFilter.IsPartial` di `api/internal/store/sales_filter.go`), dievaluasi atas rentang efektif hasil irisan semua filter: (a) benar bila rentang efektif keluar dari rentang data `[dataFrom, dataTo]`; (b) bila ada filter `fiscalYear`/`retailYear`: benar bila rentang efektif tidak persis sama dengan batas penuh setiap tahun yang diberikan (terpotong `from`/`to` atau oleh tahun lain), selain itu salah; (c) tanpa filter tahun: benar bila `from` bukan tanggal 1 atau `to` bukan hari terakhir bulan. Akibatnya tanpa filter sama sekali KPI parsial (data berakhir 2011-12-09), dan rentang di tengah bulan tetap terbaca "parsial" walaupun seluruh harinya tercakup data. Alasan: aturan sederhana berbasis bulan cocok dengan grain bulanan yang paling sering dipakai; kartu KPI tidak berusaha menilai kelengkapan rentang bebas per hari.
11. **Cache dan run yang mati.** Baris `RUNNING` yang `started_at`-nya lebih tua dari 6 jam dianggap run yang mati, bukan run aktif, sehingga tidak lagi mematikan cache. Alasan: run yang crash tanpa menulis status akhir tidak boleh mematikan cache selamanya. Selain itu, setelah memuat dari DB, status run dibaca ulang dan hasil hanya disimpan bila sama persis dengan sebelum memuat (token sukses terbaru, ada/tidaknya `RUNNING`, dan penanda run: jumlah baris serta `started_at`/`finished_at` maksimum, status apa pun). Alasan: run yang mulai, selesai, atau gagal selama query berjalan bisa membuat hasil setengah tertulis.
12. **Codegen web.** Memakai `typescript-operations` + `typed-document-node` dan hook React Query yang ditulis tangan (`web/src/gql/hooks.ts`). Alasan: plugin `typescript-react-query` tidak kompatibel dengan `graphql-request` v7.
13. **Desember 2009.** Pada grain `MONTH`, Desember 2009 **tidak** parsial karena data dimulai 2009-12-01 sehingga seluruh bulan tercakup. Pada grain `YEAR` dan `RETAIL_YEAR`, tahun 2009 parsial karena hanya Desember yang ada di data.
14. **`DateRangePicker`.** Komponen terpisah yang memakai `<input type="date">` bawaan browser, sementara menunggu desain dari pemilik; penggantinya cukup mengganti komponen itu tanpa mengubah state filter.
15. **Jendela YoY.** Periode tahun lalu adalah periode titik yang digeser 364 hari (`ly_date` dari `dim_retail_calendar`, kalender retail), bukan tahun kalender sebelumnya. Contoh: "tahun lalu" untuk Desember 2010 pada grain bulanan adalah 2009-12-02 s/d 2010-01-01. Alasan: geseran 52 minggu menjaga hari dalam minggu tetap sama, sesuai kalender retail NRF 4-5-4.

## Diserahkan kepada pembangun

Struktur paket Go dan komponen React; pemilihan versi library (dipin); tata letak visual Chakra (tema, spacing); format label sumbu dan warna grafik selama periode parsial tetap terlihat berbeda; pemilihan query sqlc versus `pgx` langsung untuk agregat dinamis per grain; strategi seed data uji.
