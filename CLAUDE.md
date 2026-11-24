# CLAUDE.md

Capstone Advanced Data Engineering, **Group 1 DE Advanced**. Pipeline data lake penjualan ritel online
dari dataset UCI Online Retail II. Rencana lengkap ada di [`PLAN.md`](PLAN.md); baca itu dulu
sebelum mengubah arsitektur atau urutan fase.

## Status

Fase 0–9 selesai dan terbukti pada data asli (pipeline Python, dbt, kontrak ODCS, DQ dan rekonsiliasi, Airflow,
alert Telegram/Slack). Satu hal belum terbukti: pesan Telegram sungguhan (butuh token bot). BI irisan 1 (API Go
GraphQL read-only + web React: halaman Overview dan Pipeline & DQ) selesai dan terbukti pada data asli (revenue API
= `sum(revenue)` di `marts.fact_sales` = 17068582.72, tes Go dan web lulus, dicek di browser). BI irisan 2 (Overview v4: header + filter bar, KPI dengan delta tahun lalu, tren dengan grain Bulanan/Kuartal/Tahunan, segmentasi RFM, revenue per negara, produk teratas, peta heksagon; tema Chakra tanpa warna hardcode) selesai dan terbukti pada data asli: revenue API = `sum(revenue)` di `marts.fact_sales` = 17068582.72; delta YoY rentang 2011-01-01..2011-11-30 cocok dengan psql sampai 4 desimal; RFM 5852 pelanggan (Champions 1463); semua query baru <= 1,4 s (terukur); dicek di browser (desktop, 390 px, mode gelap lewat kelas `dark`). Tes diverifikasi pada HEAD 4e8d121: Go `make api-test` 113 tes tingkat atas lulus (+4 subtes), 0 gagal, 0 SKIP; web 331 tes di 36 berkas, typecheck dan build bersih; Python unit 78 lulus (34 ditandai integration, tidak dijalankan di `make test`); tes integrasi 34 lulus, lalu `make dbt-build` otomatis (PASS=203, kalender kembali 2009-02-01..2012-01-28, fact_sales 776579 baris / 17068582.72); dokumen dashboard penuh (7 pilihan) diterima API dalam 1,33 s, 150 alias `countrySummary` dan 60 alias `pipelineRuns` ditolak dengan galat kompleksitas generik; browser: desktop 1440 px, scrollWidth 390 px, `?yoy=0`, negara di luar delapan teratas tetap terlihat, 60 parameter negara dibatasi 50, halaman Pipeline & DQ 15 cek. Catatan jujur: delta YoY tampil "–" pada rentang bawaan (tidak ada data tahun sebelumnya); Vite memperingatkan chunk > 500 kB (utama 748,93 kB; TrendChartCanvas lazy 560,68 kB; peta/atlas 107,78 kB). Belum terbukti/diketahui: tidak ada perbandingan otomatis dengan prototipe desain pemilik (tangkapan layar hanya dilihat mata); cacat kosmetik yang sengaja dibiarkan (warna Berisiko dan Champions mirip; peta heksagon: negara kecil dan garis callout bersilang; di ponsel callout peta tumpang tindih dan nama podium terpotong); filter bar membungkus jadi dua baris pada 1440 px (chip RFM dan toggle bandingkan di baris kedua) karena lebar input tanggal bawaan, menunggu desain date picker; pembagian `ntile` RFM memecah pelanggan dengan jumlah order sama ke bucket F berbeda (lihat spec Overview v4); mode gelap tanpa tombol pengalih; pesan Telegram sungguhan. 
Irisan 3–4 BI **belum dibuat** (halaman Produk/Negara/Pelanggan terpisah, Calendar, Data Catalog); date picker masih `<input type="date">` bawaan menunggu desain pemilik; jangan menulis seolah-olah fiturnya ada.

Port lokal khusus proyek ini (semua di 127.0.0.1, bisa diubah di `.env`): Postgres 15432, MinIO 19000/19001, API BI 28090, web dev 25173,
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

Sudah tersedia: `make data` (unduh zip UCI, ekstrak xlsx, konversi ke CSV; langkah yang keluarannya ada dilewati) · `make up` (role `bi_readonly` dilewati dengan peringatan bila `BI_DB_PASSWORD` kosong; `make db-bi-role` membuatnya) · `make run` · `make dbt-build` · `make airflow-up` · `make test` / `cd pipeline && uv run pytest -q` · `make bi-up` (API BI di container, profile `bi`, http://127.0.0.1:28090) · `make bi-down` · `make api-test` (tes fixture memakai run_id `bi-test-*`, disapu sebelum dan sesudah suite store) · `make api-gen` (regenerasi gqlgen; struct `Resolver` di `api/internal/graph/deps.go` tidak ditimpa) · `make web-dev` (Vite di http://localhost:25173) · `make web-test`.

Perilaku baru (Wave T): "Bandingkan tahun lalu" aktif secara bawaan seperti desain pemilik; param URL `yoy` dihilangkan saat aktif, `yoy=0` mematikan, nilai sampah kembali ke aktif (tautan irisan 1 tanpa param dulu berarti mati, kini berarti aktif). Input tanggal menampilkan batas data bila rentang belum diatur.

Baru di irisan 2: query GraphQL `countrySummary`, `topProducts`, `rfmSegments`, field `kpis.yoy`, grain `QUARTER`; mart dbt `customer_rfm` (dibangun oleh `make dbt-build`).

Belum tersedia: fitur BI irisan 3–4.

## Catatan operasional

- **PENTING:** `make test` hanya menjalankan tes tanpa marker `integration`. Tes integrasi Python (`make test-integration`, atau `pytest` penuh tanpa filter) memuat bulan **fiktif** (2098/2099, di `test_load.py` dan `test_idempotency.py`) ke `raw_lake.sales` yang **hidup**; fixture menghapus baris fiktif itu saat teardown. Teramati (irisan 2): setelah `pytest` penuh (termasuk tes integrasi), `marts.dim_retail_calendar` memanjang sampai 2099 dan tes tren API gagal; `make dbt-build` memulihkannya. Dugaan penyebab (belum direproduksi): marts terbangun saat bulan fiktif masih ada di `raw_lake.sales`, dan tidak dibangun ulang setelah barisnya dihapus. `make test-integration` (Makefile) kini selalu menjalankan `make dbt-build` sesudahnya dan mempertahankan exit code pytest (build ulang yang gagal juga menggagalkan target), jadi marts pulih otomatis. Menjalankan `pytest` langsung (di luar make) tetap perlu `make dbt-build` lalu `make api-test` manual.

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

- Dokumen dan teks diagram berbahasa **Indonesia**; kode, nama kolom, dan identifier berbahasa Inggris (`snake_case`).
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
