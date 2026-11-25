# Konektor MCP: perluasan tool analitik (pelanggan baru, perbandingan periode, retensi, penolakan)

Menambah empat tool dan memperluas dua tool pada konektor MCP (`docs/superpowers/specs/2026-11-29-mcp-connector-design.md`),
berdasarkan kebutuhan yang muncul saat konektor dipakai untuk analisis nyata. Total tool: 17 -> 21.

## Kebutuhan (dari pemakai konektor, urut prioritas)
1. `get_new_customers`: pelanggan baru per negara dan per bulan/kuartal, terpisah dari pelanggan lama (returning).
2. `compare_periods` untuk produk dan negara: revenue, selisih, persen, peringkat lama dan baru, dihitung di server.
3. Metrik `customers` pada `get_top_countries`.
4. Tanggal potret RFM bisa ditemukan (untuk `get_segment_transitions`).
5. Produk dengan `orders`, `customers`, opsi urut, dan penanda pembelian massal tunggal.
6. Retensi per negara: repeat rate dan RFM per negara.
7. `get_rejects_by_reason`: rincian baris ditolak per alasan (mengapa 1.067.371 baris menjadi 776.579).

## Keputusan desain (kebijakan; tanda "diputuskan controller" = belum dikonfirmasi pemilik)
- **Negara pelanggan = negara transaksi pertama** (pemilik menyebut ini untuk butir 1; diterapkan juga ke butir 6 supaya
  konsisten). Seri pada tanggal yang sama dipecah deterministik: invoice terkecil, lalu nama negara A-Z.
- **Pelanggan baru** pada periode P = pelanggan teridentifikasi dengan `first_order` di dalam P. **Returning** pada P =
  pelanggan teridentifikasi yang punya >= 1 pesanan di P dan `first_order` sebelum awal P. Kedua hitungan diatribusikan ke
  negara transaksi pertama pelanggan. Periode = bulan kalender atau kuartal kalender (bukan kalender retail; dicatat di
  dokumen). Returning kuartal dihitung langsung (COUNT DISTINCT di kuartal), bukan jumlah bulan. Pelanggan tanpa ID tidak ikut.
- **Pembelian massal (`bulkDriven`)**: pada jendela filter, `maxOrderUnits` = unit terbesar dalam satu invoice untuk produk
  itu; `bulkDriven` = `2 * maxOrderUnits >= units` (satu invoice menyumbang setengah atau lebih dari seluruh unit).
  `maxOrderUnitsSharePct` ikut dikembalikan. Ambang 50% diputuskan controller.
- **Perbandingan periode produk** dihitung di SQL (API baru) atas SELURUH produk di kedua jendela, bukan dua daftar
  top-50: peringkat revenue dihitung per jendela atas semua produk (kode layanan dikecualikan bila diminta), baris diurutkan
  dan dipotong sesudahnya. Perbandingan negara memakai dua panggilan `countrySummary` (sudah memuat semua negara) dan
  hitungan di lapisan MCP. `pctChange` null bila revenue periode A = 0; `rankChange = rankA - rankB` (positif = naik);
  peringkat null bila entitas tidak ada di jendela itu.
- **Penolakan per alasan** disimpan oleh pipeline ke tabel baru `ops.reject_reasons(run_id, reason, rows, quantity,
  revenue)`; API membaca dari sana. Run lama tidak punya rinciannya sampai tahap clean dijalankan ulang (idempotent).
  Bila kolom raw/processed/rejected pada `pipeline_run_log` untuk tugas reconcile memang kosong karena cacat penulisan,
  pelaksana memperbaikinya hanya bila perbaikannya kecil dan terbukti; kalau tidak, dilaporkan.
- **Retensi per negara** statis (seluruh data, tanpa filter tanggal; sama seperti `rfmSegments`) dan memakai segmen RFM
  yang sudah ada (`customer_rfm`) per negara transaksi pertama pelanggan. `repeatRatePct` = pelanggan dengan >= 2 pesanan /
  pelanggan x 100.
- Tool tetap read-only, hanya agregat (tanpa Customer ID), uang string desimal GBP, provenance di setiap hasil, batas
  argumen dicek sebelum memanggil API, seperti 17 tool pertama.

## Perubahan per lapisan
- **dbt (marts baru, kontrak ODCS lebih dulu):** `customer_first_country`, `customer_acquisition_monthly` (kolom
  `grain` month|quarter), `country_retention`, `country_rfm_segments`; tes dbt (not null, unik pada grain, tes rekonsiliasi:
  jumlah pelanggan baru seluruh periode = jumlah pelanggan teridentifikasi di `customer_summary`).
- **pipeline/ops:** `sql/006_reject_reasons.sql`, penulisan rinciannya oleh tahap clean (idempotent per `run_id`),
  pemberian `SELECT` ke `bi_readonly` (jalankan `make db-bi-role` ulang).
- **API (GraphQL, read-only):** `ProductStat` + `orders`, `customers`, `maxOrderUnits`, `maxOrderUnitsSharePct`,
  `bulkDriven`; `topProducts(sort: ProductSort)`; `productComparison`; `newCustomers`; `countryRetention`;
  `rejectReasons`. Bobot kompleksitas query baru ditetapkan dan diuji (alias banjir tetap ditolak).
- **MCP:** tool baru `get_new_customers`, `compare_periods`, `get_country_retention`, `get_rejects_by_reason`; perluasan
  `get_top_countries` (metrik `customers`), `get_data_coverage` (daftar potret RFM), `get_top_products` (`sort`, `orders`,
  `customers`, `bulkDriven`).

## Bukan tujuan
Kalender retail untuk periode pelanggan baru; retensi berbasis kohort bulanan; klaster; perubahan web (UI Pelanggan/Negara
tidak berubah di irisan ini); URL publik/OAuth/halaman Connect.

## Anti-tujuan
Angka yang tidak bisa dicocokkan dengan SQL pada data asli; "pelanggan aktif" yang terbaca sebagai "pelanggan baru".

## Pendekatan yang dipertimbangkan
1. **Mart dbt + query API + tool tipis (dipilih):** seperti irisan sebelumnya, hitungan berat di SQL yang dapat diuji dan
   dicocokkan dengan psql.
2. Hitung di lapisan MCP dari daftar yang ada: ditolak untuk produk (top-50 memotong produk) dan pelanggan baru (tak ada
   negara per pelanggan di API).
3. Query SQL mentah di MCP: ditolak, melewati batas API dan role.

## Bukti (kriteria selesai)
`make dbt-build` hijau dengan tes rekonsiliasi baru; `make api-test` hijau; tes MCP hijau (21 tool; dokumen GraphQL baru
lolos validasi gqlparser dan batas kompleksitas); pada data asli: pelanggan baru seluruh periode = 5852 (pelanggan
teridentifikasi), jumlah per negara = psql, perbandingan produk UK 2010 vs 2011 = psql, total alasan penolakan =
raw - processed, dan PAPER CRAFT, LITTLE BIRDIE ditandai `bulkDriven`. Dokumen: `docs/mcp.md`, `CLAUDE.md`, `PLAN.md`.
