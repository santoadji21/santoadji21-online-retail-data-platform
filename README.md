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

Airflow menjalankan sebelas tahap secara berurutan: `ingest_bronze`, `build_silver`, `validate_silver`, `publish_silver`, `load_silver_to_pg`, `build_gold`, `score_customers`, `validate_gold`, `reconcile`, `publish_gold`, dan `notify_run`. Setiap tahap bersifat idempotent, sehingga menjalankannya dua kali menghasilkan data yang sama.

Silver dan gold memakai **write-audit-publish**: data baru ditulis ke staging (`silver_next/`, `quarantine_next/`, schema `gold_next`), diperiksa di sana (kontrak, tes dbt, rekonsiliasi), dan baru dipublikasikan oleh `publish_silver` dan `publish_gold` bila semua gerbang lulus. Bila satu gerbang gagal, dashboard, API, dan ChatGPT tetap melihat data terakhir yang lulus.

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

Docker (atau, tanpa Docker: PostgreSQL lokal dengan `psql`, MinIO lokal, dan `mc`; lihat "Tanpa Docker"), `make`, [`uv`](https://docs.astral.sh/uv/), Go, Node.js dengan pnpm (`web/` dan `slides/`; `corepack enable` memasang versi dari `packageManager`), `cloudflared` (hanya untuk `make mcp-tunnel` dan `make web-tunnel`), dan pnpm (hanya untuk slide).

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
(cd web && pnpm install)   # sekali; web memakai pnpm, bukan npm
make web-dev   # web di http://localhost:25173
```

URL publik tetap lewat Cloudflare named tunnel (opsional, domain di Cloudflare; detail di `docs/mcp.md`):

```bash
cloudflared tunnel login                     # sekali
make mcp-tunnel-setup && make mcp-tunnel     # MCP untuk ChatGPT di MCP_TUNNEL_HOSTNAME (URL sama tiap sesi)
make web-tunnel-setup && make web-tunnel     # dashboard di WEB_TUNNEL_HOSTNAME; lindungi dengan Cloudflare Access
make airflow-tunnel-setup && make airflow-tunnel  # UI Airflow di AIRFLOW_TUNNEL_HOSTNAME (demo; login publik, pakai password kuat)
make minio-tunnel-setup && make minio-tunnel      # konsol MinIO di MINIO_TUNNEL_HOSTNAME (demo; login publik)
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
- `make reset` menghapus container dan volume Docker (database dan lake hilang; `data/` dan `.env` tetap) setelah bertanya konfirmasi; `make reset YES=1` tanpa bertanya. Sesudahnya `make up` lalu `make run`. Di mode lokal tidak melakukan apa pun.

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
make simulate           # simulasi kegagalan end-to-end di sandbox, alert Discord SUNGGUHAN berawalan [SIM]
make test-integration   # tes integrasi, lalu make dbt-build otomatis
make api-test           # tes Go (API dan MCP)
make web-test           # tes web
make airflow-test       # tes DAG di dalam container
```

### Simulasi kegagalan (`make simulate`)

Pipeline dijalankan utuh lima kali di **sandbox** terpisah (database `retail_sim`, bucket `retail-lake-sim`; `make sim-up` membuatnya), dengan CSV yang sengaja dirusak dan alert Discord sungguhan berjudul `[SIM] ...`. Data hidup, CSV asli, dan bronze asli tidak disentuh; modul menolak jalan bila database bukan `*_sim` atau bucket bukan `*-sim`. Sandbox direset tiap kali.

| Skenario | Yang terjadi | Hasil yang diharapkan |
|---|---|---|
| `baseline` | CSV asli | SUCCESS, 1067371 = 776579 + 290792, pesan hijau |
| `changed_file` | CSV lain untuk `ingest_date` yang sudah dimuat | `ingest_bronze` gagal (bronze immutable), pesan merah |
| `gold_sabotage` | `gold_next` dirusak +£1 sebelum `reconcile` | `reconcile` gagal, gold hidup tidak berubah, pesan merah |
| `dirty_rows` | + 16 baris kotor (tujuh alasan penolakan) | SUCCESS, quarantine naik tepat per alasan, pesan hijau |
| `out_of_range` | + baris valid bertanggal 2013 | `validate_silver` gagal, silver dan gold hidup tidak berubah, pesan merah |

Tiap skenario diperiksa otomatis (status, tahap gagal, angka, data hidup sebelum/sesudah, dan pesan Discord dibaca balik: judul, warna, dan alasannya). Pesan gagal memuat **Penyebab**, **Arti**, **Dampak** ke data hidup, **Tindakan**, serta kontrak atau cek yang gagal; pesan sukses memuat **Kenapa sukses** (gerbang yang lulus) dan jumlah baris quarantine per alasan. Laporan di `data/sim/report.json`; exit code bukan nol bila ada yang tidak sesuai.

### Batas kegagalan

Gerbang yang gagal tidak membuat loop tanpa akhir: tiap task Airflow punya `execution_timeout` 30 menit dan satu DAG run dibatasi 2 jam; gerbang deterministik (`validate_silver`, `validate_gold`, `reconcile`) tidak di-retry (task lain 2 kali); DAG dijeda sendiri sesudah 3 run gagal berturut-turut; satu perintah dbt dibatasi `DBT_TIMEOUT_S` (bawaan 20 menit), juga untuk `make run`.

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
- Alert Discord terbukti pada webhook sungguhan: `make test-discord` 7 dari 7 (2026-12-11) dan `make simulate` 5 dari 5 skenario (2026-12-12).
- Konektor MCP dicoba dari Claude Code, Codex CLI, dan aplikasi ChatGPT lewat tunnel HTTPS publik (tanpa auth, khusus demo). OAuth (untuk Claude.ai atau pemakaian di luar demo) belum ada.
- DAG baru dijalankan lewat `airflow dags test`, belum lewat scheduler.
