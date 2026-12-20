# Konektor MCP (BYOK)

Server MCP read-only yang membungkus API GraphQL BI (`http://127.0.0.1:28090/query`) sebagai 25 tool (termasuk `search` dan `fetch` untuk konektor ChatGPT), 1 resource
(glossary), dan prompt. Pengguna menyambungkannya ke klien MCP (Claude Code, dst.) **memakai akun/token LLM milik
sendiri**: sisi kita tidak menerima, menyimpan, atau menagih kunci LLM. Rancangan: `docs/superpowers/specs/2026-11-29-mcp-connector-design.md`.
Kode: `api/cmd/mcp`, `api/internal/mcp`. Semua uang dalam GBP; setiap hasil sukses memuat `provenance` (mata uang, sumber,
penanda periode parsial, data tipis bila ada). Rentang `from`/`to` diisi pada tool penjualan, negara, dan keranjang (filter
bila diberikan, selain itu batas data dari API) serta pada transisi segmen (tanggal potret); tool potret statis (RFM),
jembatan, prakiraan, run pipeline, dan DQ tidak membawa rentang.

> **Catatan nama (medallion, 2026-12-10).** Lapisan data kini bernama bronze/silver/gold: MinIO `raw/`, `processed/`, `rejected/`
> menjadi `bronze/`, `silver/sales/`, `quarantine/sales/`; schema Postgres `raw_lake`/`staging`/`marts` menjadi `silver`/`gold`;
> field GraphQL/MCP `raw`/`processed`/`rejected` menjadi `bronze`/`silver`/`quarantine`; task `clean_to_processed` menjadi
> `build_silver`. Bagian **Bukti** di bawah adalah catatan historis dan sengaja memakai nama lama yang berlaku saat itu.

## Variabel `.env` (nama saja; nilai jangan di-commit)

| Variabel | Arti |
|---|---|
| `MCP_AUTH` | Mode autentikasi HTTP: `token` (bawaan) atau `none`. `none` = tanpa token, **hanya** bila `MCP_HOST` loopback (`127.0.0.1`, `::1`, `localhost`); dengan host lain server menolak start. Nilai lain ditolak. |
| `MCP_TOKEN` | Wajib untuk mode HTTP (kecuali `MCP_AUTH=none`), minimal 16 karakter. Buat dengan `openssl rand -hex 32`. Server hanya memeriksa PANJANG (>= 16 karakter; `aaaaaaaaaaaaaaaa` pun diterima), bukan entropi. |
| `MCP_PORT` | Port HTTP, bawaan 28091. |
| `MCP_HOST` | Alamat dengar, bawaan `127.0.0.1`. |
| `MCP_API_URL` | URL GraphQL API BI; kosong berarti `http://127.0.0.1:28090/query`. |
| `MCP_ALLOWED_ORIGINS` | Daftar Origin yang diizinkan (dipisah koma); kosong berarti permintaan ber-Origin ditolak. `*` ditolak. `make mcp-tunnel` selalu menambahkan `https://chatgpt.com`. |
| `MCP_PATH` | Path HTTP yang dilayani, bawaan `/mcp`. Path lain dianggap **rahasia**: wajib >= 32 karakter `[A-Za-z0-9_-/]` sesudah `/`, tidak pernah dicetak ke log, dan path lain (termasuk `/mcp`) dijawab 404. |
| `MCP_TUNNEL_PATH` | Opsional untuk `make mcp-tunnel`: path rahasia tetap; kosong berarti path acak baru (`/mcp/<48 hex>`) tiap sesi. |
| `MCP_TUNNEL_HOSTNAME` | Opsional: hostname tetap untuk `make mcp-tunnel` lewat Cloudflare named tunnel (mis. `mcp-retail.catetin.ai`); kosong berarti quick tunnel `trycloudflare.com` acak. |
| `MCP_TUNNEL_NAME` | Nama named tunnel MCP, bawaan `retail-mcp`. |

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

### Per klien (Claude Code dan Codex CLI sudah dicoba; sisanya BELUM dicoba dari aplikasinya)

Tanpa token (`MCP_AUTH=none`, hanya loopback), alamat `http://127.0.0.1:28091/mcp`. Disusun dari dokumentasi tiap klien
(diperiksa 2026-11-27), bukan dari percobaan. Bila server memakai token, tambahkan header `Authorization: Bearer ...` di klien.

- **VS Code**, `.vscode/mcp.json`: `{"servers":{"retail-bi":{"type":"http","url":"http://127.0.0.1:28091/mcp"}}}`
- **Codex CLI**: `codex mcp add retail-bi --url http://127.0.0.1:28091/mcp`
  (setara `[mcp_servers.retail-bi]` dengan `url` di `~/.codex/config.toml`).
- **Gemini CLI**, `~/.gemini/settings.json`: `{"mcpServers":{"retail-bi":{"httpUrl":"http://127.0.0.1:28091/mcp"}}}`

Windsurf dan Cursor tidak dimasukkan. Claude.ai (web) butuh URL HTTPS publik dan OAuth, yang belum ada. ChatGPT bisa
memakai mode tunnel tanpa auth di bawah (khusus demo).

### ChatGPT (developer mode, tunnel publik, TANPA auth, khusus demo)

ChatGPT hanya bisa menjangkau URL HTTPS publik. `make mcp-tunnel` (`scripts/mcp_tunnel.sh`) menyiapkannya:

1. Memastikan API BI hidup (`make bi-up`) dan `cloudflared` terpasang.
2. Menjalankan server MCP dengan `MCP_AUTH=none`, `MCP_HOST=127.0.0.1`, dan `MCP_PATH=/mcp/<48 hex acak>` (atau `MCP_TUNNEL_PATH`).
   Server tetap bind loopback; `MCP_AUTH=none` di host non-loopback tetap ditolak.
3. Membuka cloudflared quick tunnel `--http-host-header localhost`, sehingga proteksi DNS-rebinding go-sdk (Host
   non-localhost ditolak 403) tetap aktif tanpa dimatikan.
4. Mencetak URL `https://<acak>.trycloudflare.com/mcp/<rahasia>` sekali di terminal. Ctrl-C menghentikan tunnel dan server.

Di ChatGPT: **Settings → Apps & Connectors → Advanced settings → Developer mode** (aktif), lalu **Create** konektor:
isi URL di atas, **Authentication: No authentication**. Konektor memakai semua 25 tool; `search` dan `fetch` mengikuti bentuk
yang diharapkan konektor ChatGPT/deep research (`{"results":[{id,title,url}]}` dan `{id,title,text,url,metadata}`; tanpa envelope).

**Mode stateless (wajib untuk ChatGPT).** ChatGPT (`openai-mcp/1.0.0`) memakai protokol MCP **2026-07-28** (SEP-2575):
tanpa `initialize` dan tanpa sesi, diawali `server/discover`, tiap panggilan membawa header `MCP-Protocol-Version`,
`Mcp-Method` (dan `Mcp-Name` untuk `tools/call`). go-sdk v1.8.0 hanya melayani versi itu bila handler HTTP **stateless**;
server stateful menjawab `server/discover` tanpa 2026-07-28 dan ChatGPT berhenti dengan "The server couldn't complete MCP
setup" (teramati 2026-12-11 lewat log akses: satu `POST mcp -> 200` lalu tidak ada permintaan lagi). Karena itu handler kini
`Stateless: true`: tanpa `Mcp-Session-Id`, GET/DELETE 405. Aman untuk 25 tool (read-only, tanpa state, tanpa permintaan
server->klien); klien lama (2024-11-05 s/d 2025-11-25, mis. Claude Code) tetap jalan lewat `initialize` per permintaan.
Dijaga `internal/mcp/protocol_test.go` (klien gaya ChatGPT tanpa fallback; tes itu gagal bila stateless dimatikan).

**Daftar tool disederhanakan (`internal/mcp/toolscompat.go`).** Sesudah mode stateless, ChatGPT berhasil membuat konektor
tetapi chat gagal ("something seems to have gone wrong") tanpa satu pun `tools/call` sampai ke server; log akses hanya
menunjukkan `server/discover` dan `tools/list`. Dugaan kuat (tidak bisa dibuktikan dari sisi kita): skema bawaan go-sdk
memuat subskema boolean (`"data": true`) dan tipe ["null", X] yang tidak didukung pengubah skema klien. Middleware
`tools/list` kini menghapus `outputSchema` (opsional di MCP; hasil tetap membawa teks JSON dan `structuredContent`),
mengganti subskema boolean dengan `{}`, dan menjadikan ["null", X] menjadi X. Validasi argumen di server tetap memakai
skema asli; urutan argumen tetap (PropertyOrder). Dijaga `TestToolsListIsSimplifiedForChatGPT`.

**URL tetap lewat Cloudflare named tunnel (opsional).** Quick tunnel memberi hostname acak tiap sesi, jadi URL konektor
ChatGPT harus diisi ulang. Dengan domain di Cloudflare (untuk demo proyek ini: `https://mcp-retail.catetin.ai`; alamat lengkap
ditambah `MCP_TUNNEL_PATH` rahasia dari `.env`, yang tidak ditulis di dokumen ini):

```bash
cloudflared tunnel login          # sekali, pilih zona domain (cert.pem di ~/.cloudflared)
# .env: MCP_TUNNEL_HOSTNAME=mcp-retail.catetin.ai
make mcp-tunnel-setup             # sekali: tunnel retail-mcp + CNAME; MCP_TUNNEL_PATH acak ditulis ke .env (tidak dicetak)
make mcp-tunnel                   # tiap demo: URL sama, https://<MCP_TUNNEL_HOSTNAME><MCP_TUNNEL_PATH>
```

Tunnel memakai config sementara milik proyek (`scripts/cf_tunnel_run.sh`); `~/.cloudflared/config.yml` tidak dibaca maupun
diubah. Hanya path rahasia yang diteruskan (`ingress.path`); path lain di hostname itu dijawab 404 oleh Cloudflare sebelum
sampai ke mesin ini. Karena URL tetap, path rahasia berlaku sampai diganti: bila bocor, hapus baris `MCP_TUNNEL_PATH` di
`.env`, jalankan ulang `make mcp-tunnel-setup`, lalu ganti URL di ChatGPT. Data hanya terjangkau selama `make mcp-tunnel` hidup.

**Dashboard lewat tunnel (opsional).** `make web-tunnel-setup` (sekali; `WEB_TUNNEL_HOSTNAME`, mis. `retail.catetin.ai`,
tunnel `retail-web` terpisah) lalu `make web-tunnel` (`scripts/web_tunnel.sh`): web dibangun dengan `VITE_API_URL=/query`,
disajikan `vite preview` di 127.0.0.1:25174, dan `/query` diteruskan ke API BI lokal (read-only), jadi pengunjung tidak perlu
menjangkau 127.0.0.1:28090. Dashboard dibuka browser, jadi hostname-nya **harus** dilindungi Cloudflare Access (Zero Trust →
Access → Applications → Self-hosted, hostname dashboard, policy Allow untuk email tertentu, login One-time PIN); tanpa itu
siapa pun yang tahu URL bisa membuka dashboard selama tunnel hidup. Hostname MCP tidak bisa dilindungi Access (ChatGPT
tidak bisa login Access), jadi tetap memakai path rahasia.

**UI Airflow dan konsol MinIO lewat tunnel (opsional, khusus demo).** `make airflow-tunnel-setup` / `make minio-tunnel-setup`
sekali (`AIRFLOW_TUNNEL_HOSTNAME`, `MINIO_TUNNEL_HOSTNAME`), lalu `make airflow-tunnel` / `make minio-tunnel`
(`scripts/ui_tunnel.sh`). Tanpa Cloudflare Access: halaman login terbuka untuk publik selama tunnel hidup, jadi
`AIRFLOW_ADMIN_PASSWORD` harus kuat (bukan `airflow`) dan konsol MinIO dilindungi password akun MinIO-nya sendiri.

**Membongkar tunnel sesudah demo.** Hentikan `make mcp-tunnel` dan `make web-tunnel` (Ctrl-C), lalu
`cloudflared tunnel delete -f` untuk `retail-mcp`, `retail-web`, `retail-airflow`, dan `retail-minio`. Perintah itu tidak menghapus DNS:
hapus juga CNAME keempat hostname di Cloudflare → DNS, lalu kosongkan `MCP_TUNNEL_HOSTNAME`, `MCP_TUNNEL_PATH`, dan
`WEB_TUNNEL_HOSTNAME` di `.env` (`make mcp-tunnel` kembali ke quick tunnel acak).

**Diagnosis klien:** `MCP_ACCESS_LOG=1 make mcp-tunnel` mencatat satu baris per permintaan (metode, status, Origin, Accept,
versi protokol, ada/tidaknya sesi, User-Agent) ke berkas yang lokasinya dicetak skrip. Path rahasia, header Authorization,
dan body tidak pernah dicatat.

Risiko yang diterima untuk demo: tanpa auth, **path rahasia adalah satu-satunya penghalang**. Siapa pun yang tahu URL lengkap
dapat membaca data agregat (tanpa Customer ID) selama tunnel hidup. Jangan tempel URL ke chat, issue, atau commit; matikan
tunnel setelah demo; jalankan ulang (path baru) bila URL bocor. Batas laju tetap per proses (bukan per klien). OAuth belum ada.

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

Konfigurasi ini hanya diuji lewat pipa stdio manual (initialize + tools/list, 17 tool; belum diulang dengan 23 tool), bukan lewat aplikasi Claude Desktop.

## 25 tool

| Tool | Isi |
|---|---|
| `get_data_coverage` | rentang data, periode parsial, daftar potret RFM (`rfmSnapshots`) |
| `get_kpis` | revenue, order, unit, pelanggan, AOV, YoY |
| `get_sales_trend` | tren per grain MONTH/QUARTER/YEAR/WEEK_RETAIL |
| `get_top_products` | produk teratas; `sort` revenue/units/orders/customers; memuat orders, customers, maxOrderUnits, bulkDriven |
| `list_countries` | semua negara (filter benua) |
| `get_top_countries` | negara teratas per revenue/orders/aov/growth/customers |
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
| `get_new_customers` | pelanggan baru vs returning per periode (`grain` month/quarter, `country`, `from`/`to`); negara = negara transaksi pertama |
| `compare_periods` | bandingkan dua jendela tanggal (`entity` product/country, `a_from`/`a_to`/`b_from`/`b_to`, `country` hanya untuk product, `limit` 1-100, `sort` diff/pct/revenue_b/rank_change) |
| `get_country_retention` | retensi statis per negara: pelanggan, repeat, repeat rate, order per pelanggan, segmen RFM (`country` opsional) |
| `get_rejects_by_reason` | baris yang ditolak per alasan untuk satu run (`run_id` kosong = run terbaru yang punya rincian) |
| `get_churn_overview` | model churn run terbaru: metrik uji (AUC, presisi, recall, baseRate), jumlah pelanggan diskor, sebaran pita risiko LOW/MEDIUM/HIGH; tanpa argumen, tanpa Customer ID |
| `search` | cari dokumen: negara, 50 produk teratas, ringkasan KPI, RFM, status pipeline; keluaran `{results:[{id,title,url}]}` (konektor ChatGPT) |
| `fetch` | isi lengkap satu dokumen dari `search` (mis. `country:Germany`, `product:85123A`, `overview:kpis`); keluaran `{id,title,text,url,metadata}` |
| `get_customer_clusters` | klaster pelanggan K-Means run terbaru: k, silhouette, per klaster label/pelanggan/porsi/rata-rata recency, pesanan, revenue; tanpa argumen, tanpa Customer ID |

Definisi dan batas yang dibawa konektor (juga ada di `glossary://caveats`):

- Pelanggan baru = order pertama jatuh di periode itu; returning = sudah pernah membeli sebelum periode itu dan membeli lagi di
  periode itu. Negara pelanggan = negara transaksi pertama (tepat satu negara per pelanggan). Tidak ada baris untuk periode/negara
  tanpa pelanggan baru maupun returning (berarti 0). "Unspecified" adalah negara semu. 2009-12 mencakup pelanggan yang pertama
  terlihat pada hari pertama data. Returning tidak dapat dijumlahkan antar baris atau antar grain.
- `compare_periods`: produk yang hanya ada di satu jendela punya rank kosong, `pctChange` kosong bila A = 0. Urutan `diff`, `pct`,
  `rank_change` memakai perubahan absolut. `partialPeriods` = parsial(A) atau parsial(B) untuk kedua entity; entity product memakai satu dokumen ringan `PeriodsPartial` (dua `kpis` beralias, biaya 102).
- `get_churn_overview` / `get_customer_clusters`: agregat saja (tanpa Customer ID). Churn = tanpa pesanan 90 hari sesudah potret 2011-12-09;
  pita risiko adalah probabilitas model, bukan kepastian; data sekitar 2 tahun dan tersensor di kanan. Label klaster berasal dari aturan atas
  rata-rata klaster (bukan temuan model) dan k dipilih silhouette. Model belum dilatih = `data` null dengan catatan (bukan galat).
- `bulkDriven`: satu invoice menyumbang >= 50% unit produk.
- `get_country_retention`: statis, atas seluruh data, tersensor di kanan (data berakhir 2011-12-09).
- `get_rejects_by_reason`: rincian hanya ada untuk run yang merekamnya; run tanpa rincian ditandai `detailRecorded=false`
  dengan catatan. Satu run tanpa penolakan tampak sama dengan "belum direkam".

## Model keamanan

- Hanya loopback (`127.0.0.1`) secara bawaan; tanpa TLS. URL publik hanya lewat `make mcp-tunnel` (TLS di Cloudflare, tanpa auth, path rahasia; lihat bagian ChatGPT).
- Bearer token wajib (kecuali `MCP_AUTH=none`, hanya untuk host loopback; lihat di atas), dibandingkan waktu-konstan (hash SHA-256); 401 selalu berbody `Unauthorized`.
- Header Origin diperiksa terhadap `MCP_ALLOWED_ORIGINS` (Origin asing 403, tanpa Origin lolos dan tetap butuh bearer).
- Batas laju token bucket 20/s, burst 40, **per proses (bukan per klien)**. Percobaan token yang gagal (401) **tidak** dibatasi laju
  (ditolak sebelum limiter, supaya banjir tanpa token tidak membuat klien sah kena 429). Token minimal 16 karakter.
- Body maksimal 64 KiB (413), hanya satu path (`MCP_PATH`, bawaan `/mcp`; lainnya 404 yang sama), API BI dipanggil read-only.
- Token dan path rahasia tidak dicatat di log (log start menulis `/<MCP_PATH rahasia>`); galat konfigurasi `MCP_PATH` tidak memuat nilainya.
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
  tools/                           25 tool: envelope, result, args, summary, country, analytics, countrystats, periods + periodscalc, acquisition, retention, rejects, ml (churn + klaster), search (search + fetch untuk ChatGPT)
  mcptest/                         API GraphQL palsu untuk tes (fakeapi.go)
api/cmd/mcp/main.go                titik masuk (flag --transport http|stdio)
```

`httpauth.go` sengaja tetap di paket induk (keputusan pemilik), bukan dipindah ke subpaket.
Daftar tool diuji di `api/internal/mcp/server_test.go`.

## Belum ada di irisan ini

Klaster/insight negara lewat MCP (klaster pelanggan dan churn kini ada), halaman Connect di web, OAuth, serta Claude.ai
(belum dicoba). ChatGPT: terbukti dari aplikasi ChatGPT lewat tunnel tanpa auth (Bukti 8 dan 9). Claude Desktop belum dicoba. Kontrak ODCS untuk `ops.reject_reasons` belum ditulis. Empat kontrak mart baru (`customer_first_country`,
`customer_acquisition_monthly`, `country_retention`, `country_rfm_segments`) lulus `datacontract` pada `make run`
`run-20261125T215142-a09ce5` (tahap `validate_gold`, 13 kontrak), tetapi belum masuk parametrisasi tes integrasi
`test_contracts_marts.py` (masih 9 mart). Catatan UX: halaman Pipeline menampilkan raw/processed/rejected kosong untuk task selain clean, oleh rancangan API.
Empat tool baru dan perluasan `get_top_products`/`get_top_countries`/`get_data_coverage` dibuktikan lewat klien MCP sekali pakai, belum lewat Claude Code (lihat Bukti 6). Pemakaian dari browser/CORS di luar lingkup: `MCP_ALLOWED_ORIGINS` hanya menolak Origin asing, server tidak mengirim header CORS dan preflight tidak membawa bearer, jadi klien browser tidak bisa bekerja. Token hanya diperiksa panjangnya (tidak ada pengukuran entropi). Irisan label tanggal proyek 2026-11-30 menambah empat mart dbt, tabel `ops.reject_reasons` (`sql/006_reject_reasons.sql`), dan kontrak mart; `make db-bi-role` mungkin perlu dijalankan ulang agar `bi_readonly` bisa membaca objek baru (pada mesin ini pembacaan sudah berjalan). Database yang dibuat sebelum irisan ini perlu `make db-init` (atau `make up`) untuk membuat `ops.reject_reasons` sebelum `make run` berikutnya; tanpa itu tahap `build_silver` gagal karena tabelnya tidak ada.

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
> **Pipeline run yang sama:** `build_gold`, `validate_gold`, dan `reconcile` semuanya SUCCESS. Total durasinya sekitar 37 detik.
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

### 6. Irisan 2026-11-30: 4 tool baru dan perluasan, pada data asli

Label tanggal proyek 2026-11-30; working tree sebelum commit; API BI dibangun ulang dari kode baru (`docker compose --profile bi up -d --build bi-api`),
konektor `MCP_AUTH=none` di port 28191, klien MCP sekali pakai (SDK Go, Streamable HTTP) di luar repo. Run DQ/pipeline terbaru `run-20261124T072552-570b5a`.

**Semua 21 tool dipanggil sekali: 21 dari 21 sukses (`isError` false, tanpa galat protokol).** Tool baru dan yang diperluas dipanggil
dengan argumen nyata; yang lama dengan argumen biasa (`get_sales_trend` QUARTER, `get_country_profile` Germany, `compare_countries` Germany/France/EIRE,
`get_product_companions` 85123A, dst.). Satu panggilan galat sengaja: `compare_periods` dengan `a_from` > `a_to` mengembalikan
`Masukan tidak valid: a_from tidak boleh sesudah a_to.` (`isError`, tanpa panggilan API).

| # | Cek | Hasil MCP | psql |
|---|---|---|---|
| 1 | `get_new_customers` month, tanpa filter | `totals.newCustomers` 5852 (541 baris); `partialPeriods` true | `select count(*) from marts.customer_summary` = 5852 |
| 2 | `get_new_customers` United Kingdom quarter, baris 2010-10-01 | 707 baru / 1752 returning | `select grain,period_start,country,new_customers,returning_customers from marts.customer_acquisition_monthly where country='United Kingdom' and grain='quarter' and period_start='2010-10-01'` = `quarter|2010-10-01|United Kingdom|707|1752` |
| 2b | provenance parsial | jendela 2010-01-01..2010-12-31: `partialPeriods` false (total baru 3075); 2011-01-01..2011-12-09: true (1357) | jendela dalam 2010 tidak menyentuh tepi data |
| 3 | `compare_periods` product, UK, A=2010-01-01..2010-12-31, B=2011-01-01..2011-12-31 (limit 10, diff) | 23843: A 0.00, B 168469.60, rankA null, rankB 1; 85123A: 127327.55 -> 85684.25, rank 2 -> 3; 22502: 7322.50 -> 45848.50, rank 203 -> 8; `partialPeriods` true | CTE `fact_sales` x `dim_product` x `dim_country` (UK) per jendela, `row_number() over (order by sum(revenue) desc, stock_code)`: 23843 0/168469.60 null/1; 85123A 127327.55/85684.25 2/3; 22502 7322.50/45848.50 203/8 (sama) |
| 3b | sama dengan B berakhir 2011-11-30 (jendela yang diminta semula) | 23843 tidak muncul (satu-satunya order-nya 2011-12-09, di luar jendela); 85123A 127327.55 -> 83823.16 rank 2 -> 2; 22502 7322.50 -> 45848.50 rank 203 -> 7; `partialPeriods` false | query yang sama dengan B sampai 2011-11-30: 85123A 83823.16 (2/2), 22502 45848.50 (203/7), 23843 tidak ada (sama) |
| 3c | `compare_periods` country, A=2010, B=2011-01-01..2011-11-30, limit 5, diff | United Kingdom A 6933431.41 B 6277356.69 diff -656074.72; Australia 30390.45 -> 137138.46 (+106748.01); EIRE 320959.63 -> 241670.32; France 128257.84 -> 168732.71; Denmark 48983.19 -> 16922.94; `thinCountries` [Australia, Denmark, EIRE] | `select c.country, sum(revenue)` per jendela dengan `full join`, urut `abs(diff)`: nilai yang sama |
| 4 | `get_top_products` sort orders (limit 5) | 85123A (4895), 22423 (3317), 85099B (3260), 84879 (2652), 20725 (2579) | `count(distinct invoice)` per `stock_code`: urutan dan angka sama |
| 4b | `get_top_products` sort customers (limit 5) | 85123A (1490), 22423 (1314), 22138, 21212, 84879 | `count(distinct customer_key)`: 85123A 1490, 22423 1314, 22138 1137, 21212 1115, 84879 1010 (urutan sama) |
| 4c | `get_top_products` bawaan: 23843 PAPER CRAFT , LITTLE BIRDIE | `bulkDriven` true, `maxOrderUnits` 80995, `orders` 1 (23166 juga bulkDriven, maxOrderUnits 74215) | `23843|1|80995|80995` (invoice, jumlah unit, maks unit) |
| 5 | `get_top_countries` metric customers (limit 8) | United Kingdom 5334, Germany 107, France 93, Spain 38, Belgium 29, Portugal 23, Netherlands 22, Switzerland 22 | `count(distinct customer_key)` per negara: nilai yang sama |
| 6 | `get_data_coverage` `rfmSnapshots` | 9 potret: 2010-01-30, 2010-05-01, 2010-07-31, 2010-10-30, 2011-01-29, 2011-04-30, 2011-07-30, 2011-10-29, 2011-12-09 | - |
| 6b | `get_segment_transitions` 2011-07-30 -> 2011-10-29 | label 2011 Q2 -> 2011 Q3, 25 aliran (mis. Champions -> Champions 914, Lost -> Lost 1172) | - (tidak dicocokkan dengan psql) |
| 7 | `get_country_retention` tanpa argumen | 41 negara, jumlah `customers` 5852 | `select sum(customers) from marts.country_retention` = 5852 (41 baris) |
| 7b | Germany | customers 107, repeatCustomers 84, repeatRatePct 78.5, ordersPerCustomer 7.05 | CTE negara transaksi pertama (`distinct on (customer_key) ... order by invoice_ts, invoice`) dan `count(distinct invoice) >= 2`: `Germany|107|84|78.5` |
| 8 | `get_rejects_by_reason` bawaan | run `run-20261124T072552-570b5a`, raw 1067371, processed 776579, rejected 290792; enam alasan: missing_customer_id 238800, duplicate_row 26125, cancelled_invoice 19494, non_positive_quantity 3457, non_product_code 2846, non_positive_price 70 (jumlah 290792 = raw - processed); `detailRecorded` true | `select sum(rows), count(*) from ops.reject_reasons where run_id='run-20261124T072552-570b5a'` = `290792|6` |
| 8b | run lama `run-20261123T131108-80400d` | raw 1067371, processed 776579, rejected 290792, `reasons` kosong, `detailRecorded` false, catatan "Rincian penolakan belum direkam untuk run ini (jalankan ulang tahap clean)" | run itu ada di `ops.pipeline_run_log` dan tidak punya baris di `ops.reject_reasons` |

**Temuan pencocokan:** ekspektasi awal tugas (tiga produk 23843/85123A/22502 dengan B = 168469.60 / 85684.25 / peringkat 3 dan 8) cocok dengan psql
dan API hanya untuk jendela B yang berakhir 2011-12-31; dengan B berakhir 2011-11-30 (seperti yang diminta) produk 23843 memang tidak ada
di jendela B dan angka 85123A/22502 berbeda (baris 3 dan 3b di atas). Keduanya cocok dengan psql.

**Pengungkapan data (backfill):** `ops.reject_reasons` untuk `run-20261124T072552-570b5a` adalah hasil BACKFILL dari eksekusi
langkah clean yang berjalan kemudian atas data raw immutable yang sama: langkah clean dijalankan sekali dengan id ad-hoc, lalu baris-barisnya
dipindahkan ke run nyata terbaru. Run yang lebih lama tidak punya rincian. Hasil clean-nya identik karena inputnya sama, tetapi rincian itu
bukan direkam oleh run itu sendiri.

**Waktu respons** (dari klien MCP; termasuk handshake satu proses klien, kira-kira 0,1 s; tanpa cache API untuk argumen yang berbeda-beda; satu pengukuran tiap angka, bukan rata-rata):

| Panggilan | Waktu |
|---|---|
| `get_top_products` bawaan (revenue, limit 8) | 1,80 s |
| `get_top_products` limit 9 / limit 10 | 1,79 s / 1,77 s |
| `get_top_products` sort orders, limit 5 / limit 11 | 1,77 s / 1,79 s |
| `compare_periods` product (semua negara), limit 11 | 1,57 s |
| `compare_periods` product UK, jendela berubah (2010-02-01 awal) | 1,09 s |
| `compare_periods` product Germany | 0,32 s |
| `compare_periods` product UK, panggilan pertama | 1,27 s; pengulangan argumen sama 0,13 s (cache) |
| `compare_periods` country | 1,63 s (panggilan pertama) |

Koreksi performa: `topProducts` dengan `orders`/`customers`/`maxOrderUnits`/`bulkDriven` atau `sort` ORDERS/CUSTOMERS memakan sekitar
1,7-1,8 s pada data penuh tanpa cache (diukur dari klien MCP; angka itu termasuk handshake); pilihan field web (Overview) tetap sekitar 0,7 s karena resolver memakai query lama bila
field baru tidak diminta (dari laporan P3, tidak diukur ulang di sini). `productComparison` terukur 0,3-1,6 s, bergantung negara dan jendela (UK/semua negara lebih lambat).
Pernyataan "<= 1,4 s" di `CLAUDE.md` hanya berlaku untuk query irisan 2-3 yang lebih lama, bukan untuk jalur baru ini.

**Jumlah tes:** 169 fungsi `Test` tingkat atas di `api/internal/mcp` + `api/cmd/mcp` (`grep -c '^func Test'`, working tree sebelum commit).
**Verifikasi akhir (gelombang perbaikan review akhir, working tree sebelum commit):** `make api-test GOFLAGS=-v` hijau pada semua paket (cmd/mcp, config, graph, mcp,
mcp/apiclient, mcp/tools, store): 348 PASS, 0 FAIL, 0 SKIP (hitungan `--- PASS` termasuk subtes; `TestRejectReasonsRealRun` memakai run baru
`run-20261125T215142-a09ce5`). `make test-integration`: 34 passed, 81 deselected (termasuk `test_idempotency_two_runs_identical`, kini dengan
teardown `ops.reject_reasons` dan `ops.dq_results`), lalu `make dbt-build` PASS=274; sesudahnya 0 baris bulan fiktif di `raw_lake.sales`,
kalender berakhir 2012-01-28, dan tidak ada baris `test-idem-%` baru di `ops.dq_results` (300 baris lama dihapus). `make run`:
`run-20261125T215142-a09ce5` SUCCESS (alert Telegram gagal karena token bot kosong; tidak menghentikan run), semua tahap SUCCESS, `validate_gold` 13 kontrak, dbt 274 node, rekonsiliasi 15 PASS,
`ops.reject_reasons` 6 baris berjumlah 290792 (baris backfill `run-20261124T072552-570b5a` tetap ada). Pipeline Python unit: 81 passed.
Verifikasi controller sebelumnya: 346 PASS. Satu run sebelumnya gagal pada `TestTopProductsMatchesFact` (`statement timeout`, 234 s) saat beban mesin 20-30+; tes itu lulus dalam 4,3 s
bila dijalankan sendiri dan run penuh berikutnya hijau, jadi kegagalan itu diperlakukan sebagai efek beban mesin, bukan cacat kode (bukan bukti
bahwa query produk cepat di bawah beban). `make web-test`: 724 lulus (tidak dijalankan ulang; web tidak berubah). `make dbt-build`: PASS=274, 0 error; `marts.dim_retail_calendar` berakhir 2012-01-28;
`fact_sales` 776579 baris / 17068582.72.
Tes mengganti `TestToolsListHas17ReadOnly` menjadi `TestToolsListHas21ReadOnly` (21 nama, semua `ReadOnlyHint` true dan deskripsi tidak kosong).

**Belum dibuktikan:** panggilan dari Claude Code/Claude Desktop/ChatGPT pada 21 tool; `get_segment_transitions` tidak dicocokkan dengan psql pada irisan ini;
konsistensi `thinCountries` pada `compare_periods` country hanya dilihat pada satu panggilan; kontrak ODCS `ops.reject_reasons`; perbaikan
(perbaikan `partialPeriods` sudah dicoba lewat klien MCP sekali pakai pada API hidup: `get_new_customers` kuartal 2011-01-01..2011-11-30 true,
bulan 2010 false, kuartal dari 2009-12-01 true; `compare_periods` B sampai 2011-11-30 false dan sampai 2011-12-09 true untuk product maupun country).

### 7. Irisan 2026-11-30 (label tanggal proyek): `get_churn_overview` dan `get_customer_clusters`

Dua tool baru (jumlah tool akhir 23), hanya agregat, tanpa Customer ID. Diukur pada working tree sebelum commit, lewat server MCP stdio
(`MCP_AUTH=none`) yang dibangun dari kode baru dan API BI yang sudah berjalan (kode API tidak berubah). Tes: `go test ./internal/mcp/... ./cmd/mcp/...`
174 fungsi Test tingkat atas, 0 gagal, 0 SKIP; `make api-test` hijau pada semua paket; dokumen GraphQL kedua tool divalidasi terhadap skema nyata dan
kompleksitasnya <= 400. Katalog docs web dibangkitkan ulang (`make docs-gen`, 23 tool).

| Cek | Tool | psql |
|---|---|---|
| metrik churn | auc 0,80024; presisi 0,76383; recall 0,848619; baseRate 0,617699; scoredCustomers 5852; train 41665, uji 15357 | `ops.model_runs.metrics` run `airflow-manual__2011-12-09...` sama persis |
| k klaster | k=4, silhouette 0,365244 | k=4 (`customer_cluster_summary`: high_value 1110, at_risk 1468, new 1220, dormant 2054) |

**Tidak cocok dan tidak diperbaiki di irisan ini:** pada saat pengukuran, `bands` churn = 0 pelanggan dan `clusters` kosong (di tool maupun GraphQL langsung).
Penyebabnya keadaan data, bukan tool: baris terbaru `ops.model_runs` (`airflow-manual__2011-12-09T00_00_00_00_00`, 2026-11-29) tidak punya baris
di `marts.customer_churn_score` / `customer_cluster_summary`, yang kini berisi `model_run_id` `test-idem-877f9538` (5852 pelanggan: HIGH 2421, LOW 1551, MEDIUM 1880),
yaitu sisa tes idempotensi. Angka psql itu sama dengan hasil lama (2421/1551/1880), tetapi belum terbukti lewat tool; menjalankan ulang tahap `score_customers` akan menyelaraskannya.
Catatan: algoritma churn yang tercatat `logistic_regression`.

### 8. Tunnel publik untuk ChatGPT (`make mcp-tunnel`, 2026-12-10)

Medallion sudah diterapkan (run `run-20261210T014329-efd4d2`: `build_silver` bronze 1067371 / silver 776579 / quarantine 290792,
`gold.fact_sales` 776579 baris / 17068582.72). API BI dari image baru (`make bi-up`), lalu `make mcp-tunnel`; klien `curl` JSON-RPC
(Streamable HTTP) memanggil URL `https://<acak>.trycloudflare.com/mcp/<rahasia>` lewat internet, dengan header `Origin: https://chatgpt.com`:

| Pemeriksaan | Hasil |
|---|---|
| `POST /mcp` (tanpa path rahasia) dan `POST /` | 404 |
| `initialize` di path rahasia | sesi dibuat, `serverInfo` `retail-bi` 0.1.0 |
| `tools/list` | 25 tool, termasuk `search` dan `fetch` |
| `get_kpis` tanpa filter | `revenue` `17068582.72`, `isError` false |
| `search {"query":"germany"}` | `[{"id":"country:Germany","title":"Profil negara Germany (Europe)","url":"retail-bi://country/Germany"}]` |
| `fetch {"id":"country:Germany"}` | `kpis.revenue` `383289.00`, metadata GBP / 2009-12-01..2011-12-09 |
| `get_pipeline_runs {"last":20}` | `build_silver` untuk run baru dan run lama yang dimigrasi: 1067371 / 776579 / 290792 |
| Origin `https://evil.example` | 403 |

Tunnel dan server dihentikan sesudahnya; URL tidak disimpan.

### 9. Dari aplikasi ChatGPT (2026-12-11)

ChatGPT (Plus, developer mode, konektor kustom "Online Retail II", No authentication) lewat `make mcp-tunnel`. Dua perbaikan
diperlukan, keduanya ditemukan lewat log akses (`MCP_ACCESS_LOG=1`):

1. Pembuatan konektor gagal ("The server couldn't complete MCP setup"): ChatGPT (`openai-mcp/1.0.0`) memakai protokol
   **2026-07-28**; server stateful menjawab `server/discover` tanpa versi itu. Diperbaiki dengan `Stateless: true`.
2. Chat gagal ("something seems to have gone wrong") tanpa `tools/call` sampai ke server. Diperbaiki dengan
   penyederhanaan daftar tool (`toolscompat.go`: tanpa `outputSchema`, tanpa subskema boolean, tanpa tipe ["null", X]).

Sesudah keduanya, pemilik mengonfirmasi ChatGPT menjawab pertanyaan lewat konektor; log akses mencatat 13 `POST mcp -> 200`
dengan protokol `2026-07-28` (discover, daftar tool, dan pemanggilan tool) dan tidak ada galat. GET dari browser ke URL itu
dijawab 405 (stateless) dan path lain 404. Belum: OAuth, Claude.ai, Claude Desktop.
