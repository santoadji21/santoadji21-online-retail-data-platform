# Halaman lanjutan: Kalender, Katalog Data, Pelanggan, klaster, dan churn

Melanjutkan `2026-11-30-navigasi-bertingkat-design.md`. Permintaan pemilik: halaman Pelanggan, Kalender, Katalog Data, klaster
pelanggan, dan model churn ("go ahead wire more agents max 3"). Tanda "diputuskan controller" = belum dikonfirmasi pemilik.

## Irisan A: tiga halaman lepas (dikerjakan paralel, berkas saling lepas)
- **Kalender** (`/calendar`, tab Data): hanya web. Memakai mesin `web/src/lib/retailCalendar.ts` yang sudah dilintas-cek dengan
  `marts.dim_retail_calendar` (tanpa query API baru): tahun retail 2009-2011, pola 4-5-4/4-4-5/5-4-4, minggu, penanda batas data
  (2009-12-01..2011-12-09, minggu parsial), dan penjelasan TR vs FY.
- **Katalog Data** (`/catalog`, tab Data): katalog DIBANGKITKAN dari `contracts/*.odcs.yaml` (+ daftar mart tanpa kontrak dari
  `dbt/models/marts/schema.yml`) oleh skrip (`make catalog-gen`), seperti katalog tool Docs. Tanpa query API, tanpa hitungan baris
  (angka baris tidak dikarang). Tabel, kolom, tipe, aturan kualitas, versi kontrak, dan alur lapisan data.
- **Pelanggan** v1 (`/customers`, tab Jelajahi): memakai API yang sudah ada (`newCustomers`, `countryRetention`, `rfmSegments`):
  pelanggan baru vs returning per periode, retensi per negara, dan ringkasan segmen RFM. Tanpa Customer ID di mana pun.

## Irisan B: klaster pelanggan dan churn (SESUDAH A; backend lebih dulu, perlu dbt/Python/Go)
- Keputusan (diputuskan controller; jawaban pemilik atas "dilatih atau aturan" belum ada): model churn **benar-benar dilatih dan diuji**
  (Python, scikit-learn, seed tetap), bukan skor aturan. Label: pelanggan "churn" pada titik T bila tidak ada pesanan 90 hari
  sesudah T; fitur dari riwayat sebelum T (recency, frekuensi, monetary, umur pelanggan, jeda rata-rata). Pemisahan menurut waktu
  (latih pada potret lebih awal, uji pada yang lebih akhir); metrik (AUC, presisi, recall) disimpan di `ops` dan ditampilkan apa adanya,
  termasuk keterbatasan (dua tahun data, sensor kanan). Hasil per pelanggan hanya di mart; API dan UI hanya agregat (pita risiko,
  metrik), tanpa Customer ID.
- Klaster: K-Means deterministik atas fitur RFM log di pipeline (mart `customer_cluster_summary` agregat); bukan di browser.
- Perlu perubahan PLAN (fitur di luar PLAN asli) dan kontrak ODCS lebih dulu.

## Aturan umum
Tanpa warna literal (token), teks id/en, tes, label tanggal proyek 2026-11-30, tanpa commit/push oleh agen, tanpa menyentuh berkas
bersama (nav, rute, indeks i18n, tokens, hooks.ts, generated.ts); kebutuhan token baru dilaporkan ke controller.

## Bukti
Irisan A: typecheck bersih, tes web hijau, angka di UI cocok dengan sumbernya (API/kontrak/mesin kalender), dicek di browser oleh controller.
