# Data Platform Penjualan Ritel Online

Capstone Advanced Data Engineering, kelompok Group 1 DE Advanced (Aji, Fahmi, Nurochman, Farid).

Repositori ini memuat pipeline data penjualan ritel online dari dataset [UCI Online Retail II](https://archive.ics.uci.edu/dataset/502/online+retail+ii). Data mentah dibersihkan, disimpan sebagai Parquet, dimuat ke PostgreSQL, lalu dimodelkan dengan dbt. Hasilnya dibaca oleh dashboard web dan oleh agen AI lewat konektor MCP.

## Data

| | |
|---|---|
| Rentang | 2009-12-01 sampai 2011-12-09 (Desember 2011 parsial) |
| Baris mentah | 1.067.371 |
| Lolos pembersihan (silver) | 776.579 |
| Ditolak (quarantine) | 290.792 |
| Total revenue | £17.068.582,72 |

Satu baris ditolak dengan satu alasan saja, yaitu alasan pertama yang cocok: pelanggan tanpa ID, baris duplikat, faktur batal, jumlah atau harga tidak positif, dan kode non-produk. Jumlahnya selalu harus cocok: bronze = silver + quarantine.

## Arsitektur

```
BRONZE  CSV mentah -> bronze/ (MinIO, immutable)
SILVER  -> clean -> silver/sales/ dan quarantine/sales/ (Parquet per bulan)
        -> silver.sales (PostgreSQL) -> dbt: view stg_sales
GOLD    -> dbt: schema gold (dimensi, fakta, tabel analitik)
        -> API GraphQL (Go) -> web (React)
                            -> konektor MCP (Go) -> agen AI, ChatGPT lewat tunnel (make mcp-tunnel)
```

Airflow menjalankan sembilan tahap secara berurutan: `ingest_bronze`, `build_silver`, `validate_silver`, `load_silver_to_pg`, `build_gold`, `score_customers`, `validate_gold`, `reconcile`, dan `notify_run`. Setiap tahap bersifat idempotent, sehingga menjalankannya dua kali menghasilkan data yang sama.

Beberapa aturan yang dipegang di seluruh pipeline:

- Zona `bronze/` tidak pernah diubah, dan SHA-256 file sumber disimpan.
- Kontrak data (ODCS) ditulis lebih dulu. Saat ini ada 27 kontrak: `bronze_sales_raw`, `silver_sales`, `silver_quarantine`, dan 24 kontrak `gold_*`.
- Ketiga tier juga ada sebagai schema Postgres untuk penelusuran SQL: `bronze.sales_raw` (salinan CSV apa adanya), `silver.sales` dan `silver.quarantine` (baris lolos dan ditolak), dan `gold.*`. Berkas di MinIO tetap sumber kebenaran.
- Revenue memakai `NUMERIC(14,2)`, bukan float.
- Pemodelan analitik dikerjakan di dbt, bukan di Python.
- API BI memakai role Postgres read-only pada schema `gold` dan `ops`.
- Alert dikirim ke Discord (embed hijau sukses, kuning peringatan, merah gagal), hanya angka agregat.

## Isi repositori

| Folder | Isi |
|---|---|
| `pipeline/` | Python (polars, pyarrow): extract, clean, load, kualitas data, notifikasi, model ML |
| `contracts/` | Kontrak ODCS (`*.odcs.yaml`) |
| `dbt/` | Model silver (`stg_sales`) dan gold, kalender fiscal dan retail (NRF 4-5-4) |
| `sql/` | DDL schema `silver`/`gold`/`ops`, migrasi medallion (`000`) dan nama task (`008`) |
| `airflow/` | DAG `online_retail` dan tesnya |
| `api/` | API GraphQL (Go) dan konektor MCP |
| `web/` | Dashboard React, dwibahasa (id/en), terang dan gelap |
| `slides/` | Presentasi Slidev |
| `diagrams/`, `docs/` | Diagram arsitektur, ERD, dokumentasi MCP, dan rancangan |

Rencana lengkap ada di [`PLAN.md`](PLAN.md). Catatan status dan angka hasil verifikasi per bagian ada di [`CLAUDE.md`](CLAUDE.md).

## Prasyarat

Docker (atau, tanpa Docker: PostgreSQL lokal dengan `psql`, MinIO lokal, dan `mc`; lihat "Tanpa Docker"), `make`, [`uv`](https://docs.astral.sh/uv/), Go, Node.js dengan npm, `cloudflared` (hanya untuk `make mcp-tunnel`), dan pnpm (hanya untuk slide).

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

### Tanpa Docker (`RUNTIME=local`)

Postgres, MinIO, API BI, dan Airflow juga bisa jalan langsung di host. Isi `RUNTIME=local` di `.env`, arahkan
`POSTGRES_*`/`POSTGRES_DSN` ke Postgres lokal (terbukti pada Postgres.app 18.7 di `127.0.0.1:5432`; stack aslinya 16) dan
`MINIO_ENDPOINT` ke MinIO lokal (terbukti pada MinIO Homebrew di `:9001`). Butuh `psql` (Postgres.app ikut menyediakan)
dan `mc` (`brew install minio-mc`).

```bash
make up                     # buat role/database proyek, bucket + user MinIO khusus proyek, DDL, role bi_readonly
make run                    # pipeline penuh (sama seperti Docker)
make local-api              # API GraphQL di http://127.0.0.1:28090 (go run, Ctrl-C untuk berhenti)
make local-airflow-setup    # sekali: Airflow 2.10.5 di airflow/.venv + venv pipeline
make local-airflow          # UI di http://localhost:28088 (login airflow / airflow bila tidak diisi)
make local-airflow-dag-test # satu DAG run penuh tanpa scheduler
make local-airflow-test     # tes DAG
```

- `make up` lokal tidak memakai superuser untuk pipeline: role `POSTGRES_USER` dibuat `LOGIN CREATEROLE` dan memiliki
  database proyek; user MinIO `MINIO_ACCESS_KEY` hanya boleh mengakses bucket `MINIO_BUCKET` (diperiksa otomatis).
- Kredensial admin MinIO dibaca dari `MINIO_ADMIN_USER`/`MINIO_ADMIN_PASSWORD` di environment atau dari LaunchAgent
  macOS (`~/Library/LaunchAgents/com.local.minio.plist`), hanya untuk sekali jalan, tidak disimpan.
- Airflow memakai dua venv seperti di image Docker: `airflow/.venv` (Airflow + notifier) dan `pipeline/.venv` (tahap
  pipeline, lewat `PIPELINE_PYTHON`). Traceback `No module named 'pendulum'` di log task adalah probe Airflow ke venv
  pipeline dan tidak menggagalkan task.
- `make down` di mode lokal tidak menghentikan Postgres/MinIO (dikelola di luar proyek).

Login Airflow dapat diganti lewat `AIRFLOW_ADMIN_USER` dan `AIRFLOW_ADMIN_PASSWORD` di `.env`. Jika kosong, dipakai airflow / airflow. UI hanya terbuka di `127.0.0.1`.

Untuk mencoba konektor di mesin sendiri tanpa token, jalankan dengan `MCP_AUTH=none`. Mode ini hanya boleh dipakai di alamat loopback. Cara menyambungkannya ke klien MCP ada di [`docs/mcp.md`](docs/mcp.md) dan di halaman Docs pada dashboard.

Slide presentasi:

```bash
cd slides && pnpm install && pnpm dev      # English (default), http://localhost:25174
pnpm dev:id                                # Indonesian version, http://localhost:25175
```

## Pengujian

```bash
make test               # tes Python tanpa marker integration (termasuk white-box Discord)
make test-discord       # black-box: kirim pesan SUNGGUHAN ke DISCORD_WEBHOOK_URL
make test-integration   # tes integrasi, lalu make dbt-build otomatis
make api-test           # tes Go (API dan MCP)
make web-test           # tes web
make airflow-test       # tes DAG di dalam container
```

Perhatian: tes integrasi memuat bulan fiktif (2098 dan 2099) ke `silver.sales` yang hidup, lalu membersihkannya. `make test-integration` membangun ulang gold sesudahnya. Jika `pytest` dijalankan langsung, jalankan `make dbt-build` sendiri.

## Fitur utama

- **Dashboard**: Overview, Analytics (keranjang belanja, prakiraan musiman, jembatan pertumbuhan), Negara, Produk, Pelanggan, Kalender, Katalog Data, Pipeline & DQ, dan Docs.
- **Klaster dan churn**: K-Means (k = 4) dan regresi logistik dengan scikit-learn. AUC churn 0,800 pada potret uji.
- **Konektor MCP**: 25 tool read-only atas API BI (termasuk `search`/`fetch` untuk ChatGPT), lewat Streamable HTTP atau stdio.
- **Katalog Data**: dibangkitkan dari kontrak ODCS (`make catalog-gen`). Katalog tool MCP dibangkitkan dari server MCP (`make docs-gen`).

## Export

Tabel yang tampil di dashboard bisa diunduh lewat tombol **Export**:

- **Format**: CSV (UTF-8 dengan BOM, pemisah koma, angka dengan titik desimal), Excel `.xlsx` (sheet `Data` dan `Info`, angka bertipe angka), dan PDF tabel (teks bisa diseleksi). Satu tombol Download PDF di deretan filter (Overview, Analytics, Produk, Negara, Pelanggan) mengunduh seluruh halaman sebagai gambar, termasuk grafik.
- **Halaman**: Overview (produk teratas dan revenue per negara), Produk, Negara, Pelanggan (pelanggan baru dan retensi, masing-masing satu tombol), Pipeline & DQ, dan Katalog Data (kolom tabel yang dipilih).
- **Isi**: sama dengan yang tampil, termasuk filter dan urutan aktif. Filter, rentang data, mata uang, dan catatan periode parsial dicatat di sheet `Info` (Excel) dan kepala PDF. CSV hanya berisi tabel.
- **Customer ID tidak pernah di-export.** Yang di-export hanya agregat.
- Berkas dibuat di browser dari data yang sudah dimuat halaman. Pustaka Excel dan PDF dimuat saat format itu dipilih, tidak ikut chunk utama.

## Keterbatasan

- Datanya hanya mencakup dua tahun. Periode parsial ditandai, tidak disembunyikan.
- Prakiraan sisa tahun memakai rasio musiman dari satu tahun basis, bukan model ML.
- Churn pada potret sesudah Oktober tinggi karena musim Natal. Probabilitasnya perlu dibaca sebagai perkiraan, bukan kepastian.
- Alert Discord baru diuji white-box; tes black-box (`make test-discord`) belum dijalankan dengan webhook sungguhan.
- Konektor MCP dicoba dari Claude Code, Codex CLI, dan aplikasi ChatGPT lewat tunnel HTTPS publik (tanpa auth, khusus demo). OAuth (untuk Claude.ai atau pemakaian di luar demo) belum ada.
- DAG baru dijalankan lewat `airflow dags test`, belum lewat scheduler.
