# Data Platform Penjualan Ritel Online

Capstone Advanced Data Engineering, kelompok Group 1 DE Advanced (Aji, Fahmi, Nurochman, Farid).

Repositori ini memuat pipeline data penjualan ritel online dari dataset [UCI Online Retail II](https://archive.ics.uci.edu/dataset/502/online+retail+ii). Data mentah dibersihkan, disimpan sebagai Parquet, dimuat ke PostgreSQL, lalu dimodelkan dengan dbt. Hasilnya dibaca oleh dashboard web dan oleh agen AI lewat konektor MCP.

## Data

| | |
|---|---|
| Rentang | 2009-12-01 sampai 2011-12-09 (Desember 2011 parsial) |
| Baris mentah | 1.067.371 |
| Lolos pembersihan (processed) | 776.579 |
| Ditolak (rejected) | 290.792 |
| Total revenue | £17.068.582,72 |

Satu baris ditolak dengan satu alasan saja, yaitu alasan pertama yang cocok: pelanggan tanpa ID, baris duplikat, faktur batal, jumlah atau harga tidak positif, dan kode non-produk. Jumlahnya selalu harus cocok: raw = processed + rejected.

## Arsitektur

```
CSV mentah -> raw/ (MinIO) -> clean -> processed/ dan rejected/ (Parquet per bulan)
          -> raw_lake.sales (PostgreSQL) -> dbt: staging dan marts
          -> API GraphQL (Go) -> web (React)
                              -> konektor MCP (Go) -> agen AI
```

Airflow menjalankan sembilan tahap secara berurutan: `ingest_bronze`, `build_silver`, `validate_silver`, `load_silver_to_pg`, `build_gold`, `score_customers`, `validate_gold`, `reconcile`, dan `notify_run`. Setiap tahap bersifat idempotent, sehingga menjalankannya dua kali menghasilkan data yang sama.

Beberapa aturan yang dipegang di seluruh pipeline:

- Zona `raw/` tidak pernah diubah, dan SHA-256 file sumber disimpan.
- Kontrak data (ODCS) ditulis lebih dulu. Saat ini ada 25 kontrak untuk `processed_sales` dan semua mart.
- Revenue memakai `NUMERIC(14,2)`, bukan float.
- Pemodelan analitik dikerjakan di dbt, bukan di Python.
- API BI memakai role Postgres read-only pada schema `marts` dan `ops`.

## Isi repositori

| Folder | Isi |
|---|---|
| `pipeline/` | Python (polars, pyarrow): extract, clean, load, kualitas data, notifikasi, model ML |
| `contracts/` | Kontrak ODCS (`*.odcs.yaml`) |
| `dbt/` | Model staging dan marts, kalender fiscal dan retail (NRF 4-5-4) |
| `sql/` | DDL schema, tabel ops, dan tabel `raw_lake` |
| `airflow/` | DAG `online_retail` dan tesnya |
| `api/` | API GraphQL (Go) dan konektor MCP |
| `web/` | Dashboard React, dwibahasa (id/en), terang dan gelap |
| `slides/` | Presentasi Slidev |
| `diagrams/`, `docs/` | Diagram arsitektur, ERD, dokumentasi MCP, dan rancangan |

Rencana lengkap ada di [`PLAN.md`](PLAN.md). Catatan status dan angka hasil verifikasi per bagian ada di [`CLAUDE.md`](CLAUDE.md).

## Prasyarat

Docker, `make`, [`uv`](https://docs.astral.sh/uv/), Go, Node.js dengan npm, dan pnpm (hanya untuk slide).

Salin `.env.example` menjadi `.env`, lalu isi kredensialnya. Berkas `.env` dan folder `data/` tidak boleh di-commit.

## Menjalankan

```bash
make data    # unduh dataset UCI dan ubah xlsx menjadi CSV
make up      # PostgreSQL dan MinIO, termasuk DDL
make run     # jalankan seluruh pipeline satu kali
make dbt-build
```

Dashboard dan API:

```bash
make bi-up     # API GraphQL di http://127.0.0.1:28090
make web-dev   # web di http://localhost:25173
```

Role `bi_readonly` dibuat oleh `make up` jika `BI_DB_PASSWORD` terisi. Jika kosong, isi dulu lalu jalankan `make db-bi-role`.

Konektor MCP dan Airflow:

```bash
make mcp-run      # http://127.0.0.1:28091/mcp, butuh MCP_TOKEN (minimal 16 karakter) di .env
make airflow-up   # UI di http://localhost:28088, login bawaan airflow / airflow
```

Login Airflow dapat diganti lewat `AIRFLOW_ADMIN_USER` dan `AIRFLOW_ADMIN_PASSWORD` di `.env`. Jika kosong, dipakai airflow / airflow. UI hanya terbuka di `127.0.0.1`.

Untuk mencoba konektor di mesin sendiri tanpa token, jalankan dengan `MCP_AUTH=none`. Mode ini hanya boleh dipakai di alamat loopback. Cara menyambungkannya ke klien MCP ada di [`docs/mcp.md`](docs/mcp.md) dan di halaman Docs pada dashboard.

Slide presentasi:

```bash
cd slides && pnpm install && pnpm dev   # http://localhost:25174
```

## Pengujian

```bash
make test               # tes Python tanpa marker integration
make test-integration   # tes integrasi, lalu make dbt-build otomatis
make api-test           # tes Go (API dan MCP)
make web-test           # tes web
make airflow-test       # tes DAG di dalam container
```

Perhatian: tes integrasi memuat bulan fiktif (2098 dan 2099) ke `raw_lake.sales` yang hidup, lalu membersihkannya. `make test-integration` membangun ulang marts sesudahnya. Jika `pytest` dijalankan langsung, jalankan `make dbt-build` sendiri.

## Fitur utama

- **Dashboard**: Overview, Analytics (keranjang belanja, prakiraan musiman, jembatan pertumbuhan), Negara, Produk, Pelanggan, Kalender, Katalog Data, Pipeline & DQ, dan Docs.
- **Klaster dan churn**: K-Means (k = 4) dan regresi logistik dengan scikit-learn. AUC churn 0,800 pada potret uji.
- **Konektor MCP**: 23 tool read-only atas API BI, lewat Streamable HTTP atau stdio.
- **Katalog Data**: dibangkitkan dari kontrak ODCS (`make catalog-gen`). Katalog tool MCP dibangkitkan dari server MCP (`make docs-gen`).

## Ekspor

Tabel yang tampil di dashboard bisa diunduh lewat tombol **Ekspor**:

- **Format**: CSV (UTF-8 dengan BOM, pemisah koma, angka dengan titik desimal), Excel `.xlsx` (sheet `Data` dan `Info`, angka bertipe angka), PDF tabel (teks bisa diseleksi), dan PDF tampilan halaman (gambar seluruh halaman, termasuk grafik).
- **Halaman**: Overview (produk teratas dan revenue per negara), Produk, Negara, Pelanggan (pelanggan baru dan retensi, masing-masing satu tombol), Pipeline & DQ, dan Katalog Data (kolom tabel yang dipilih).
- **Isi**: sama dengan yang tampil, termasuk filter dan urutan aktif. Filter, rentang data, mata uang, dan catatan periode parsial dicatat di sheet `Info` (Excel) dan kepala PDF. CSV hanya berisi tabel.
- **Customer ID tidak pernah diekspor.** Yang diekspor hanya agregat.
- Berkas dibuat di browser dari data yang sudah dimuat halaman. Pustaka Excel dan PDF dimuat saat format itu dipilih, tidak ikut chunk utama.

## Keterbatasan

- Datanya hanya mencakup dua tahun. Periode parsial ditandai, tidak disembunyikan.
- Prakiraan sisa tahun memakai rasio musiman dari satu tahun basis, bukan model ML.
- Churn pada potret sesudah Oktober tinggi karena musim Natal. Probabilitasnya perlu dibaca sebagai perkiraan, bukan kepastian.
- Alert ke Discord dikerjakan anggota tim lain dan belum ada di repositori ini. Kode `notifier` saat ini baru mengenal Telegram dan Slack (`ALERT_CHANNEL`).
- Konektor MCP baru dicoba dari Claude Code dan Codex CLI. Klien web seperti ChatGPT dan Claude.ai butuh HTTPS publik dan OAuth, dan itu belum ada.
- DAG baru dijalankan lewat `airflow dags test`, belum lewat scheduler.
