---
theme: dracula
title: Data Platform Penjualan Ritel Online
info: |
  Capstone Advanced Data Engineering, Group 1 DE Advanced.
  Demo teknis. Slide demo berisi tautan ke aplikasi di http://127.0.0.1:25173 (jalankan server dulu).
transition: slide-left
mdc: true
colorSchema: dark
layout: cover
---

# Data Platform Penjualan Ritel Online

Dari CSV mentah sampai dashboard BI, konektor MCP, dan model churn

<div class="mt-8 opacity-80">
<b>Group 1 DE Advanced</b><br>
Aji · Fahmi · Nurochman · Farid
</div>

<div class="mt-4 opacity-60 text-sm">
Capstone Advanced Data Engineering · dataset UCI Online Retail II · demo teknis
</div>

<!--
Platform data end-to-end: dari CSV mentah, lapisan data, mart dbt, sampai dashboard dan konektor MCP.
-->

---
hide: true
---

# Agenda

<v-clicks>

1. Latar belakang, masalah, profil dataset, alur bisnis, dan kamus data
2. Tech stack
3. Arsitektur dan alur data
4. Zona data, cleansing, DDL, dan idempotensi
5. Kontrak ODCS dan data quality
6. Pemodelan dbt dan ERD
7. Orkestrasi Airflow dan alert
8. API GraphQL, klaster pelanggan, dan model churn
9. Konektor MCP
10. Export data (CSV, Excel, PDF)
11. Sesi demo
12. Rekonsiliasi angka dan keterbatasan data

</v-clicks>

---

# Latar belakang: tiga tim, satu sumber data

<div class="st-note">Skenario ilustrasi. Kebutuhannya diturunkan dari halaman dashboard yang dibangun.</div>

<div class="st-cards">
<div class="st-card">
<div class="st-who">Tim Finance</div>
<div class="st-q">"Berapa revenue kita, dan naik atau turun dari tahun lalu?"</div>
<ul><li>Revenue, order, pelanggan</li><li>Perbandingan tahun lalu (YoY)</li><li>Revenue per negara</li></ul>
<div class="st-where">Overview, Negara</div>
</div>
<div class="st-card">
<div class="st-who">Tim Produk</div>
<div class="st-q">"Produk apa yang laku, dan apa yang cocok dipaketkan?"</div>
<ul><li>Produk teratas</li><li>Produk yang dibeli bersama</li><li>Pembelian massal</li></ul>
<div class="st-where">Produk, Analytics</div>
</div>
<div class="st-card">
<div class="st-who">Tim CRM</div>
<div class="st-q">"Pelanggan mana yang setia, dan mana yang akan pergi?"</div>
<ul><li>Segmen RFM</li><li>Pelanggan baru vs returning</li><li>Risiko churn</li></ul>
<div class="st-where">Pelanggan</div>
</div>
</div>

<div class="st-src">Sumber yang sama untuk ketiganya: transaksi UCI Online Retail II, <b>1.067.371 baris</b> mentah.</div>

<style>
.st-note { font-size: 13px; opacity: .6; margin: 2px 0 14px; }
.st-cards { display: flex; gap: 14px; }
.st-card { flex: 1; padding: 14px 16px; border-radius: 14px; background: rgba(189,147,249,.10); border: 1px solid rgba(189,147,249,.45); }
.st-who { font-size: 19px; font-weight: 800; color: #bd93f9; margin-bottom: 6px; }
.st-q { font-size: 14px; font-style: italic; line-height: 1.4; margin-bottom: 8px; min-height: 58px; }
.st-card ul { margin: 0 0 8px; padding-left: 18px; font-size: 14px; line-height: 1.5; }
.st-where { font-size: 12px; opacity: .7; }
.st-src { margin-top: 16px; font-size: 15px; }
</style>

---

# Masalahnya: data mentah belum siap dianalisis

Dari 1.067.371 baris, **290.792 (27,2%)** tidak bisa dipakai apa adanya:

<div class="st-prob">
<div class="st-bars">
<div class="st-r"><code>missing_customer_id</code><div class="st-t"><div class="st-b" style="width:82.1%"></div></div><span>238.800</span></div>
<div class="st-r"><code>duplicate_row</code><div class="st-t"><div class="st-b" style="width:9%"></div></div><span>26.125</span></div>
<div class="st-r"><code>cancelled_invoice</code><div class="st-t"><div class="st-b" style="width:6.7%"></div></div><span>19.494</span></div>
<div class="st-r"><code>non_positive_quantity</code><div class="st-t"><div class="st-b" style="width:1.2%"></div></div><span>3.457</span></div>
<div class="st-r"><code>non_product_code</code><div class="st-t"><div class="st-b" style="width:1%"></div></div><span>2.846</span></div>
<div class="st-r"><code>non_positive_price</code><div class="st-t"><div class="st-b" style="width:0.6%"></div></div><span>70</span></div>
</div>
<div class="st-eff">
<div><b>Finance</b>: faktur batal dan biaya ikut terhitung di revenue jika tidak dipisahkan</div>
<div><b>Produk</b>: kode ongkir dan diskon tampil sebagai "produk"</div>
<div><b>CRM</b>: transaksi tanpa Customer ID tidak bisa disegmentasi</div>
</div>
</div>

<style>
.st-prob { display: flex; gap: 28px; align-items: flex-start; margin-top: 10px; }
.st-bars { flex: 1.2; }
.st-r { display: grid; grid-template-columns: 175px 1fr 64px; align-items: center; gap: 10px; margin: 6px 0; font-size: 14px; }
.st-r code { font-size: 12px; }
.st-t { height: 10px; border-radius: 99px; background: rgba(255,255,255,.07); overflow: hidden; }
.st-b { height: 100%; border-radius: 99px; background: #ffb86c; min-width: 4px; }
.st-r span { text-align: right; font-weight: 700; color: #ffb86c; font-variant-numeric: tabular-nums; }
.st-eff { flex: 1; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.45; }
.st-eff div { padding: 10px 14px; border-radius: 10px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,184,108,.35); }
</style>

---

# Jawabannya: pipeline end to end

Data mentah diubah jadi data **siap analitik**, dan tiap tim membaca dari satu sumber yang sama.

<div class="st-flow">
<div class="st-step"><b>Kumpulkan</b><span>CSV mentah disimpan apa adanya di <code>bronze</code> (1.067.371)</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Bersihkan</b><span>Baris valid ke <code>silver</code> (776.579), sisanya ke <code>quarantine</code> (290.792) dengan satu alasan</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Modelkan</b><span>dbt membangun <code>gold</code>: star schema dan mart analitik, diuji terhadap kontrak</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Sajikan</b><span>Dashboard web, export, dan konektor MCP</span></div>
</div>

<div class="st-out">
<div><b>Finance</b> membaca revenue yang sama di database, API, web, dan MCP: 17.068.582,72</div>
<div><b>Produk</b> membaca produk teratas tanpa kode ongkir dan diskon</div>
<div><b>CRM</b> membaca segmen dan risiko churn per pelanggan teridentifikasi (5.852)</div>
</div>

<style>
.st-flow { display: flex; align-items: stretch; gap: 8px; margin: 18px 0 16px; }
.st-step { flex: 1; padding: 12px 14px; border-radius: 12px; background: rgba(189,147,249,.10); border: 1px solid rgba(189,147,249,.45); display: flex; flex-direction: column; gap: 6px; }
.st-step b { font-size: 17px; color: #bd93f9; }
.st-step span { font-size: 13px; line-height: 1.45; opacity: .9; }
.st-arrow { align-self: center; font-size: 24px; color: #bd93f9; }
.st-out { display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
.st-out div { padding: 8px 14px; border-radius: 10px; background: rgba(80,250,123,.08); border: 1px solid rgba(80,250,123,.35); }
</style>
---
hide: true
---

# Profil dataset: tugas analitik yang didukung

Transaksi ritel online dengan banyak fitur dan urutan waktu (**multivariate**), mendukung klasifikasi, clustering, dan regresi.

<div class="tech text-[15px]">

| Karakteristik UCI | Nilai | Penerapan di data ini |
|---|---|---|
| Dataset Characteristics | Multivariate, Sequential, Time-Series, Text | 8 kolom per baris (faktur, produk, deskripsi, jumlah, waktu, harga, pelanggan, negara), berurutan waktu 2 tahun |
| Feature Type | Integer, Real | `quantity` dan `customer_id` integer, `price` desimal |
| Associated Tasks | **Classification** | Churn pelanggan: regresi logistik, AUC 0,800 |
| | **Clustering** | Segmen pelanggan: K-Means, k = 4 |
| | Regression | Belum ada model regresi; prakiraan memakai rasio musiman, bukan ML |

</div>

<div class="text-xs opacity-60 mt-2">Sumber karakteristik: halaman dataset UCI Online Retail II.</div>

<style>
.tech td, .tech th { padding: 3px 10px !important; }
</style>

---
hide: true
---

# Sumber data

**UCI Online Retail II**: transaksi toko ritel online di Inggris.
<a href="https://archive.ics.uci.edu/dataset/502/online+retail+ii" target="_blank" rel="noopener">archive.ics.uci.edu/dataset/502/online+retail+ii ↗</a>

| | |
|---|---|
| Rentang | 2009-12-01 s/d 2011-12-09 (Desember 2011 parsial) |
| Baris mentah | 1.067.371 |
| Mata uang | GBP (£) |
| Format asli | xlsx, dikonversi **sekali** ke CSV (semua kolom teks) |

<v-click>

Pipeline **tidak pernah membaca xlsx**: semua kolom CSV dibaca sebagai teks. Zona `bronze/` immutable dan menyimpan SHA-256.

</v-click>

---
hide: true
---

# Alur bisnis di balik data

<div class="bz">

<div class="bz-steps">
<div class="bz-step"><div class="bz-n">1</div><div class="bz-t">Pelanggan memesan</div><div class="bz-d">Toko gift-ware online di Inggris; banyak pelanggan grosir (menurut UCI)</div></div>
<div class="bz-ar">→</div>
<div class="bz-step"><div class="bz-n">2</div><div class="bz-t">Faktur terbit</div><div class="bz-d"><code>Invoice</code>: satu nomor untuk satu transaksi</div></div>
<div class="bz-ar">→</div>
<div class="bz-step"><div class="bz-n">3</div><div class="bz-t">Baris faktur</div><div class="bz-d">Satu baris per produk:<br><code>StockCode</code> × <code>Quantity</code> × <code>Price</code></div></div>
</div>

<div class="bz-cap">Yang ikut tercatat di sumber tetapi bukan penjualan produk</div>

<div class="bz-ex">
<div class="bz-e"><div class="bz-en">19.494</div><div class="bz-et">Pembatalan</div><div class="bz-ed"><code>Invoice</code> berawalan <code>C</code>, jumlah negatif</div></div>
<div class="bz-e"><div class="bz-en">2.846</div><div class="bz-et">Baris non-produk</div><div class="bz-ed"><code>POST</code> ongkir, <code>D</code> diskon, <code>M</code> manual, <code>BANK CHARGES</code></div></div>
<div class="bz-e"><div class="bz-en">238.800</div><div class="bz-et">Tanpa Customer ID</div><div class="bz-ed">Tidak terkait pelanggan yang teridentifikasi</div></div>
</div>

<div class="bz-foot">Baris-baris ini masuk zona <b>quarantine</b>, sisanya ke <b>silver</b>.</div>

</div>

<style>
.bz-steps { display: flex; align-items: stretch; gap: 10px; margin-top: 10px; }
.bz-step { flex: 1; padding: 16px 18px; border-radius: 14px; background: rgba(189,147,249,.10); border: 1px solid rgba(189,147,249,.45); }
.bz-n { width: 30px; height: 30px; border-radius: 99px; background: #bd93f9; color: #282a36; font-weight: 800; display: flex; align-items: center; justify-content: center; margin-bottom: 10px; }
.bz-t { font-size: 20px; font-weight: 700; margin-bottom: 6px; }
.bz-d { font-size: 14px; opacity: .8; line-height: 1.45; }
.bz-ar { align-self: center; font-size: 28px; color: #bd93f9; }
.bz-cap { margin: 26px 0 10px; font-size: 14px; opacity: .65; }
.bz-ex { display: flex; gap: 12px; }
.bz-e { flex: 1; padding: 14px 18px; border-radius: 14px; background: rgba(255,184,108,.08); border: 1px solid rgba(255,184,108,.5); }
.bz-en { font-size: 34px; font-weight: 800; color: #ffb86c; line-height: 1.1; font-variant-numeric: tabular-nums; }
.bz-et { font-size: 17px; font-weight: 700; margin: 4px 0; }
.bz-ed { font-size: 13px; opacity: .75; line-height: 1.4; }
.bz-foot { margin-top: 18px; font-size: 15px; opacity: .85; }
</style>

---
hide: true
---

# Kamus data: wajib atau tidak

<div class="kd-wrap">
<div class="kd kh"><span>Kolom sumber</span><span>Arti</span><span>Di silver</span><span>Ditolak bila</span><span class="kn">Baris</span></div>
<div class="kd"><code class="kc">Invoice</code><span class="km">Nomor faktur</span><span class="pill req">Wajib</span><span class="kr">berawalan <code>C</code> → <code>cancelled_invoice</code></span><span class="kn">19.494</span></div>
<div class="kd"><code class="kc">StockCode</code><span class="km">Kode produk</span><span class="pill req">Wajib</span><span class="kr">kode non-produk → <code>non_product_code</code></span><span class="kn">2.846</span></div>
<div class="kd"><code class="kc">Description</code><span class="km">Nama produk</span><span class="pill opt">Opsional</span><span class="kr">boleh kosong</span><span class="kn"></span></div>
<div class="kd"><code class="kc">Quantity</code><span class="km">Jumlah unit</span><span class="pill req">Wajib &gt; 0</span><span class="kr">jumlah &lt;= 0 → <code>non_positive_quantity</code></span><span class="kn">3.457</span></div>
<div class="kd"><code class="kc">InvoiceDate</code><span class="km">Waktu faktur</span><span class="pill req">Wajib</span><span class="kr">tidak terbaca → <code>unparseable_row</code></span><span class="kn"></span></div>
<div class="kd"><code class="kc">Price</code><span class="km">Harga satuan (GBP)</span><span class="pill req">Wajib &gt; 0</span><span class="kr">harga &lt;= 0 → <code>non_positive_price</code></span><span class="kn">70</span></div>
<div class="kd"><code class="kc">Customer ID</code><span class="km">ID pelanggan</span><span class="pill req">Wajib</span><span class="kr">kosong → <code>missing_customer_id</code></span><span class="kn">238.800</span></div>
<div class="kd"><code class="kc">Country</code><span class="km">Negara pelanggan</span><span class="pill req">Wajib</span><span class="kr dim">tidak ada aturan tolak</span><span class="kn"></span></div>
</div>

<div class="kd-foot">Baris dengan seluruh kolom identik ditolak sebagai <code>duplicate_row</code> (26.125). Status wajib/opsional dari kontrak ODCS <code>silver_sales</code>.</div>

<style>
.kd-wrap { margin-top: 8px; }
.kd { display: grid; grid-template-columns: 150px 170px 110px 1fr 70px; gap: 12px; align-items: center; padding: 7px 4px; border-bottom: 1px solid rgba(255,255,255,.08); font-size: 15px; }
.kh { font-size: 12px; opacity: .6; border-bottom: 1px solid rgba(255,255,255,.25); }
.kc { font-size: 14px; }
.km { opacity: .85; }
.pill { display: inline-block; text-align: center; padding: 2px 10px; border-radius: 99px; font-size: 13px; font-weight: 700; }
.pill.req { background: rgba(189,147,249,.18); color: #bd93f9; }
.pill.opt { background: rgba(255,255,255,.08); color: #bd93f9; border: 1px dashed rgba(189,147,249,.6); }
.kr { font-size: 14px; opacity: .85; }
.kr code { font-size: 12px; }
.kr.dim { opacity: .4; }
.kn { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; color: #ffb86c; }
.kd-foot { margin-top: 12px; font-size: 13px; opacity: .7; }
</style>

---
layout: default
---

# Tech stack

<div class="tech text-[15px]">

| Lapisan | Teknologi |
|---|---|
| Ekstrak, bersihkan, muat | <span class="tis"><img class="ti" src="/icons/python.svg" alt="python"/><img class="ti" src="/icons/uv.svg" alt="uv"/><img class="ti" src="/icons/polars.svg" alt="polars"/><img class="ti" src="/icons/apache-parquet.svg" alt="apache-parquet"/></span>Python 3.12 + `uv`, polars, Parquet |
| Data lake | <span class="tis"><img class="ti" src="/icons/minio.svg" alt="minio"/></span>MinIO medallion (bronze / silver / quarantine), gold di PostgreSQL |
| Warehouse | <span class="tis"><img class="ti" src="/icons/postgresql.svg" alt="postgresql"/></span>PostgreSQL 16 (schema `bronze`, `silver`, `gold`, `ops`) |
| Transformasi | <span class="tis"><img class="ti" src="/icons/dbt.svg" alt="dbt"/></span>dbt-postgres |
| Kontrak | <span class="tis"><img class="ti" src="/icons/datacontract.svg" alt="datacontract"/></span>ODCS + `datacontract-cli` |
| Orkestrasi | <span class="tis"><img class="ti" src="/icons/apache-airflow.svg" alt="apache-airflow"/></span>Airflow 2.x |
| ML | <span class="tis"><img class="ti" src="/icons/scikit-learn.svg" alt="scikit-learn"/></span>scikit-learn (K-Means, regresi logistik) |
| API | <span class="tis"><img class="ti" src="/icons/go.svg" alt="go"/><img class="ti" src="/icons/graphql.svg" alt="graphql"/></span>Go + gqlgen (GraphQL) |
| Web | <span class="tis"><img class="ti" src="/icons/react.svg" alt="react"/><img class="ti" src="/icons/vite.svg" alt="vite"/><img class="ti" src="/icons/chakra-ui.svg" alt="chakra-ui"/><img class="ti" src="/icons/apache-echarts.svg" alt="apache-echarts"/></span>React 19, Vite, Chakra UI v3, ECharts (id/en, terang/gelap) |
| Agen | <span class="tis"><img class="ti" src="/icons/model-context-protocol.svg" alt="model-context-protocol"/></span>MCP (Go), 25 tool |
| Alert | <span class="tis"><img class="ti" src="/icons/discord.svg" alt="discord"/></span>Discord (incoming webhook) |
| Infra | <span class="tis"><img class="ti" src="/icons/docker.svg" alt="docker"/></span>Docker Compose (bawaan) atau `RUNTIME=local` tanpa Docker |

</div>

<style>
.tech .ti { height: 17px; width: auto; display: inline-block; margin: 0 5px 0 0; vertical-align: -3px; }
.tech .tis { display: inline-block; margin-right: 6px; white-space: nowrap; }
.tech td, .tech th { padding: 3px 10px !important; }
</style>

---

# Arsitektur

<DiagramFrame src="/diagrams/architecture.html" :height="400" />

<div class="text-sm opacity-60 mt-2">Diagram interaktif dibuat dengan Archify (sumber: diagrams/architecture).</div>

---
---

# Alur data

<DiagramFrame src="/diagrams/dataflow.html" :height="400" />

---

# Zona data dan rekonsiliasi

<div class="zona">

<div class="zcards">
<div class="zc"><div class="zl">bronze</div><div class="zv">1.067.371</div><div class="zs">CSV, immutable, SHA-256</div></div>
<div class="zop">=</div>
<div class="zc zok"><div class="zl">silver</div><div class="zv">776.579</div><div class="zs">Parquet per bulan · 72,8%</div></div>
<div class="zop">+</div>
<div class="zc zbad"><div class="zl">quarantine</div><div class="zv">290.792</div><div class="zs">Parquet per bulan · 27,2%</div></div>
</div>

<div class="zh">Alasan penolakan (satu baris, satu alasan)</div>
<div class="zr"><code>missing_customer_id</code><div class="zt"><div class="zb" style="width:82.1%"></div></div><span class="zn">238.800</span><span class="zp">82,1%</span></div>
<div class="zr"><code>duplicate_row</code><div class="zt"><div class="zb" style="width:9.0%"></div></div><span class="zn">26.125</span><span class="zp">9,0%</span></div>
<div class="zr"><code>cancelled_invoice</code><div class="zt"><div class="zb" style="width:6.7%"></div></div><span class="zn">19.494</span><span class="zp">6,7%</span></div>
<div class="zr"><code>non_positive_quantity</code><div class="zt"><div class="zb" style="width:1.2%"></div></div><span class="zn">3.457</span><span class="zp">1,2%</span></div>
<div class="zr"><code>non_product_code</code><div class="zt"><div class="zb" style="width:1.0%"></div></div><span class="zn">2.846</span><span class="zp">1,0%</span></div>
<div class="zr"><code>non_positive_price</code><div class="zt"><div class="zb" style="width:0.6%"></div></div><span class="zn">70</span><span class="zp">0,0%</span></div>

<div class="zf">Baris, jumlah unit, dan total revenue dicocokkan antar zona. Rincian per alasan di <code>ops.reject_reasons</code>.</div>

</div>

<style>
.zona { font-size: 14px; }
.zcards { display: flex; align-items: stretch; gap: 10px; margin: 6px 0 14px; }
.zc { flex: 1; padding: 8px 14px; border-radius: 10px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.12); }
.zok { border-color: #50fa7b; }
.zbad { border-color: #ffb86c; }
.zl { font-size: 12px; opacity: .7; font-family: monospace; }
.zv { font-size: 26px; font-weight: 700; line-height: 1.15; }
.zok .zv { color: #50fa7b; }
.zbad .zv { color: #ffb86c; }
.zs { font-size: 11px; opacity: .65; }
.zop { align-self: center; font-size: 26px; opacity: .6; }
.zh { font-size: 12px; opacity: .65; margin-bottom: 4px; }
.zr { display: grid; grid-template-columns: 190px 1fr 70px 52px; align-items: center; gap: 10px; margin: 3px 0; }
.zr code { font-size: 12px; }
.zt { height: 10px; border-radius: 99px; background: rgba(255,255,255,.07); overflow: hidden; }
.zb { height: 100%; border-radius: 99px; background: #ffb86c; }
.zn { text-align: right; font-variant-numeric: tabular-nums; }
.zp { text-align: right; opacity: .65; font-size: 12px; font-variant-numeric: tabular-nums; }
.zf { margin-top: 10px; font-size: 12px; opacity: .6; }
</style>

---
hide: true
---

# Cleansing: satu baris, satu alasan

<div class="cleansing">

Python + **polars**: semua kolom teks, dinormalisasi, lalu diberi `reject_reason`.

```python
norm = df.select(
    s("Invoice").str.strip_chars().alias("invoice"),
    s("StockCode").str.strip_chars().str.to_uppercase().alias("stock_code"),
    ...
)
typed = norm.with_columns(
    s("qty_txt").cast(pl.Int64, strict=False).alias("quantity"),
    s("price_txt").cast(pl.Decimal(18, 6), strict=False).alias("price_exact"),
    (pl.int_range(pl.len()).over(text_cols) > 0).alias("is_dup"),
)
reason = pl.coalesce(                      # alasan PERTAMA yang cocok saja
    pl.when(unparseable).then(pl.lit("unparseable_row")),
    pl.when(s("invoice").str.starts_with("C")).then(pl.lit("cancelled_invoice")),
    pl.when(s("quantity") <= 0).then(pl.lit("non_positive_quantity")),
    pl.when(s("customer_id").is_null()).then(pl.lit("missing_customer_id")),
    pl.when(s("is_dup")).then(pl.lit("duplicate_row")),
    pl.when(s("price_exact") <= 0).then(pl.lit("non_positive_price")),
    pl.when(s("stock_code").is_in(NON_PRODUCT_CODES)).then(pl.lit("non_product_code")),
)
```

<v-clicks>

- `StockCode` di-`UPPER(TRIM)` **sebelum** dedup dan agregasi
- Harga dibaca sebagai `Decimal`, bukan float; hasil disimpan `NUMERIC`
- `coalesce` membuat satu baris hanya punya **satu** alasan, jadi `bronze = silver + quarantine` tidak pernah hitung ganda

</v-clicks>

</div>

<div class="text-xs opacity-60 mt-2">Ringkasan dari pipeline/src/retail_pipeline/clean.py (clean_frame); beberapa baris dipadatkan.</div>

<style>
.cleansing .slidev-code { font-size: 10px !important; line-height: 1.25 !important; }
.cleansing .slidev-code-wrapper { margin: 4px 0 !important; }
.cleansing p { margin: 4px 0 !important; }
.cleansing li { margin: 0 !important; font-size: 14px; line-height: 1.5; }
</style>

---
hide: true
---

# DDL: tabel pemuatan silver.sales

```sql
CREATE TABLE IF NOT EXISTS silver.sales (
    invoice       text          NOT NULL,
    stock_code    text          NOT NULL,
    description   text,
    quantity      integer       NOT NULL,
    invoice_ts    timestamp     NOT NULL,
    price         numeric(10,2) NOT NULL,
    customer_id   integer,
    country       text,
    invoice_month char(7)       NOT NULL,
    run_id        text          NOT NULL,
    loaded_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sales_invoice_month_idx ON silver.sales (invoice_month);
```

<v-clicks>

- Tipe kuat: bila Parquet tidak cocok dengan tipe kolom, pemuatan gagal
- `price` `numeric(10,2)`, bukan float; `invoice_ts` tanpa zona waktu
- `invoice_month` dipakai `DELETE` + `INSERT` per partisi bulan; `run_id` mencatat run yang memuat
- Skema `silver`, `gold`, `ops` dibuat di `sql/001_schemas.sql` dan `sql/002_ops.sql`; data lama dimigrasi oleh `sql/000_medallion_migration.sql`

</v-clicks>

---
---

# Idempotensi

<v-clicks>

- Path deterministik di MinIO
- Muat ke Postgres per **partisi bulan**: `DELETE` + `INSERT` dalam satu transaksi
- Menjalankan dua kali menghasilkan data **identik** (dites: `test_idempotency_two_runs_identical`)
- Tabel fakta memakai surrogate key deterministik (md5 delapan kolom sumber)

</v-clicks>

<div v-click class="mt-6 p-4 rounded bg-yellow-500/10">
Catatan: tes integrasi memuat bulan fiktif ke tabel hidup lalu membersihkannya. Target <code>make test-integration</code> otomatis menjalankan <code>make dbt-build</code> sesudahnya agar marts pulih.
</div>

---

# Kontrak data: ODCS, contract-first

<v-clicks>

- Kontrak ditulis **lebih dulu**, lalu kode mengikuti
- 27 kontrak ODCS (`bronze_sales_raw`, `silver_sales`, `silver_quarantine` + 24 `gold_*`) divalidasi `datacontract-cli` pada data asli
- Menghapus kolom atau mengubah tipe = **breaking change**, versi mayor naik
- Katalog Data di web **dibangkitkan** dari kontrak (`make catalog-gen`)

</v-clicks>

<v-click>

Katalog Data: 27 tabel bersertifikat (1 bronze, 2 silver, 24 gold), 0 tanpa kontrak.

</v-click>

---

# Data quality dan rekonsiliasi

<v-clicks>

- **18 cek DQ** lulus pada run terbaru, hasilnya di `ops.dq_results`
- Rekonsiliasi antar tahap: jumlah baris dan **total revenue** harus cocok
- Revenue `gold.fact_sales` = **17.068.582,72** = revenue API = revenue di web
- Hasil DQ tampil di halaman Pipeline & DQ, dengan cincin skor dan filter Lulus/Gagal

</v-clicks>

<div v-click class="mt-6 text-sm opacity-70">
Semua run nyata berstatus SUCCESS; status FAIL/RUNNING hanya ada di fixture tes.
</div>

---
---

# Pemodelan dbt

<v-clicks>

- Dimensi, fakta, dan mart ditulis di **dbt**, bukan Python
- Star schema: `fact_sales` (776.579 baris) dengan `dim_date`, `dim_retail_calendar`, `dim_product`, `dim_customer`, `dim_country`
- Mart analitik: `monthly_sales`, `yearly_sales`, `customer_rfm`, `country_retention`, keranjang belanja, fitur churn, dll.
- `make dbt-build`: ratusan tes dbt lulus

</v-clicks>

<div v-click class="mt-6 p-4 rounded bg-blue-500/10">
<b>Dua konsep waktu terpisah</b>: <i>fiscal year</i> berbasis bulan (<code>fiscal_*</code>, default mulai 1 April) dan <i>retail calendar</i> NRF 4-5-4 (<code>retail_*</code>). Pola retail bisa dikonfigurasi; tahun 53 minggu punya unit test.
</div>

---

# Star schema: ERD

<DiagramFrame src="/diagrams/erd.html" :height="400" :scale="0.46" />

<div class="text-xs opacity-60">Schema <code>gold</code>. Grain fact_sales: satu baris per baris faktur valid. Kunci dimensi = md5 dari kunci alami. Dibuat dengan Archify (diagrams/erd). Klik Layar penuh untuk melihat semua kolom.</div>

---

# Orkestrasi dan alert

<DiagramFrame src="/diagrams/workflow.html" :height="300" :scale="0.5" />

<div class="text-xs mt-1">

Airflow 2.x menjalankan 11 task: `ingest_bronze` → `build_silver` → `validate_silver` → `publish_silver` → `load_silver_to_pg` → `build_gold` → `score_customers` → `validate_gold` → `reconcile` → `publish_gold` → `notify_run`. Silver dan gold memakai **write-audit-publish**: data baru dibangun di staging dan baru dipublikasikan bila semua gerbang lulus, jadi run yang gagal tidak pernah sampai ke dashboard. Alert Discord hanya memuat **angka agregat**, tidak pernah Customer ID.

</div>

<div class="text-[11px] opacity-70 mt-1">
Alert Discord: tes white-box (<code>make test</code>) dan black-box ke webhook asli (<code>make test-discord</code>, 2026-12-11: 7 dari 7). DAG penuh lewat <code>airflow dags test</code>: 9 dari 9 task SUCCESS, revenue 17.068.582,72. Lewat scheduler belum.
Simulasi kegagalan (<code>make simulate</code>, 2026-12-12): 5 dari 5 skenario di sandbox terpisah dengan alert Discord <code>[SIM]</code> sungguhan: berkas bronze berubah, gold disabotase, baris kotor, dan tanggal di luar cakupan tertangkap di gerbang yang benar, dan data hidup tetap identik. Batas: 30 menit per task, 2 jam per run, gerbang tanpa retry, DAG dijeda sesudah 3 run gagal.
</div>

---
---

# API BI: Go + GraphQL, read-only

<v-clicks>

- Role Postgres **`bi_readonly`** hanya membaca schema `gold` dan `ops`
- Batas kompleksitas query: 150 alias `countrySummary` ditolak dengan galat generik
- Query utama: `kpis` (dengan YoY), `trend`, `topProducts`, `rfmSegments`, `newCustomers`, `countryRetention`, `churnOverview`, `customerClusters`
- Angka dicocokkan dengan psql sampai 4 desimal (delta YoY, jembatan, keranjang, transisi)
- `make api-test`: 348 PASS, 0 FAIL, 0 SKIP

</v-clicks>

---
---

# Klaster pelanggan dan model churn

Tahap pipeline `score_customers` (scikit-learn 1.9.1, seed tetap, setelah `build_gold`).

| | Model | Hasil |
|---|---|---|
| Churn | Regresi logistik atas fitur RFM | AUC **0,800**, presisi 0,764, recall 0,849 (ambang 0,5) |
| Klaster | K-Means, k dipilih silhouette | k = 4, silhouette **0,365** |

<v-clicks>

- Uji = potret 2011-06-30..2011-08-31; latih sampai 2011-03-31 dengan purge 90 hari
- 5.852 pelanggan diskor; menjalankan ulang tahap (termasuk di Airflow) memberi angka identik
- Metrik disimpan di `ops.model_runs`; API hanya mengembalikan agregat, **tanpa Customer ID**

</v-clicks>

<div v-click class="text-sm opacity-70 mt-2">
Catatan data: churn tinggi pada potret sesudah Oktober (musiman Natal); hanya dua tahun data; probabilitas bukan kepastian; label klaster dari aturan atas rata-rata.
</div>

---

# Konektor MCP

Server MCP **read-only** di atas API BI, agar agen AI bisa bertanya ke data.

<div class="text-sm">Docs: <a href="http://127.0.0.1:25173/docs/mcp" target="_blank" rel="noopener">http://127.0.0.1:25173/docs/mcp ↗</a> · Sambungkan: <a href="http://127.0.0.1:25173/docs/connect" target="_blank" rel="noopener">http://127.0.0.1:25173/docs/connect ↗</a></div>

<v-clicks>

- **25 tool** (KPI, tren, produk, negara, RFM, retensi, pelanggan baru, bandingkan periode, alasan reject, cakupan data, churn, klaster, `search`, `fetch`) + resource glossary + prompt
- Transport: Streamable HTTP (`http://127.0.0.1:28091/mcp`) dan stdio
- Keamanan: bearer token dari `.env`, cek Origin, batas laju; `MCP_AUTH=none` hanya di loopback
- Cek: `get_kpis` revenue = 17.068.582,72 = hasil psql; `get_churn_overview` dan `get_customer_clusters` cocok dengan psql (5.852 pelanggan; LOW 1.551 / MEDIUM 1.880 / HIGH 2.421)
- Klien: **Claude Code**, **Codex CLI**, dan **aplikasi ChatGPT**
- ChatGPT lewat `make mcp-tunnel`: cloudflared, tanpa auth, path rahasia, khusus demo; server stateless untuk protokol 2026-07-28

</v-clicks>

---
layout: default
---

# Export data: CSV, Excel, PDF

Tombol **Export** dan **Download PDF** di halaman Produk, Negara, Pelanggan, Pipeline & DQ, Overview, dan Katalog Data.

<div class="tech text-[15px]">

| Format | Isi |
|---|---|
| CSV | UTF-8 dengan BOM |
| Excel (xlsx) | Sheet `Data` dan `Info`; sel angka bertipe angka, uang berformat £ |
| PDF tabel | Tabel dari data kartu |
| PDF tampilan halaman | Seluruh isi halaman sebagai gambar (`snapdom` + jsPDF) |

</div>

<v-clicks>

- Berkas dibuat **di browser**; pustaka dimuat dinamis saat dipakai, tidak ada di chunk utama
- **Customer ID tidak pernah di-export**
- Cocok dengan database: CSV Produk 50 baris (revenue 3.357.164,09), CSV Negara 41 baris (revenue 17.068.582,72 = `fact_sales`)

</v-clicks>

<style>
.tech td, .tech th { padding: 3px 10px !important; }
</style>


---
layout: default
---

# Kenapa ada tombol export?

<img src="/img/meme-excel.jpg" alt="Meme: Data Engineer dengan modern data stack senilai 200 ribu dolar, sedangkan C-Level bertanya: bisa kirim dalam Excel?" class="h-[400px] mx-auto mt-2 rounded" />
---
layout: default
---

# Sesi demo

Urutan demo langsung (server web dan API sudah menyala):

<v-clicks>

1. **Overview**: filter tanggal retail, KPI, tren, segmentasi RFM, peta negara
2. **Pipeline & DQ**: run terbaru, bronze vs silver vs quarantine, 18 cek kualitas data
3. **Analytics**: keranjang belanja, prakiraan musiman, jembatan pertumbuhan YoY
4. **Pelanggan**: pelanggan baru dan returning, retensi, klaster dan churn
5. **Produk**: tombol Export (CSV, Excel, PDF tabel) dan Download PDF di deretan filter, <code>http://127.0.0.1:25173/products</code>
6. **Dokumentasi MCP**: cara menyambung klien dan katalog 25 tool

</v-clicks>

<div class="text-sm opacity-70 mt-4">Semua halaman dibuka dari <code>http://127.0.0.1:25173</code>.</div>

---
hide: true
layout: default
---

# Demo: Overview

<div class="mt-4"><ul class="mb-6"><li>Filter tanggal kalender retail (pil tahun dan bulan)</li><li>KPI dengan delta tahun lalu, tren, segmentasi RFM</li><li>Revenue per negara dan peta heksagon</li><li>Ganti tema gelap/terang dan bahasa ID/EN</li></ul><a href="http://127.0.0.1:25173/" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Buka dashboard Overview ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/</div></div>


<!--
Tunjukkan: filter tanggal retail (pil tahun dan bulan), KPI dengan delta tahun lalu, tren, segmentasi RFM, peta negara. Ganti tema gelap dan bahasa ID/EN.
-->

---
hide: true
layout: default
---

# Demo: Pipeline & DQ

<div class="mt-4"><ul class="mb-6"><li>Run terbaru: bronze 1.067.371, silver 776.579 (72,8%), quarantine 290.792 (27,2%)</li><li>Riwayat run dan 18 cek kualitas data</li><li>Cincin skor, filter Lulus/Gagal, pencarian cek</li></ul><a href="http://127.0.0.1:25173/pipeline" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Buka Pipeline & DQ ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/pipeline</div></div>

<!--
Run terbaru, bronze vs silver vs quarantine (72,8% / 27,2%), riwayat run, 18 cek DQ.
-->

---
hide: true
layout: default
---

# Demo: Analytics

<div class="mt-4"><ul class="mb-6"><li>Keranjang belanja (support, confidence, lift)</li><li>Prakiraan sisa tahun (rasio musiman, bukan ML)</li><li>Jembatan pertumbuhan YoY dan transisi segmen RFM</li></ul><a href="http://127.0.0.1:25173/analytics" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Buka Analytics ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/analytics</div></div>

<div class="text-sm mt-2">

**Prakiraan sisa tahun**: rasio musiman dari **satu tahun basis** (TR 2010), bukan model ML; ditampilkan sebagai perkiraan dengan pita lebar.

</div>

---
hide: true
layout: default
---

# Demo: Pelanggan

<div class="mt-4"><ul class="mb-6"><li>Pelanggan baru vs returning per periode</li><li>Retensi per negara</li><li>Klaster pelanggan (k=4) dan risiko churn</li></ul><a href="http://127.0.0.1:25173/customers" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Buka halaman Pelanggan ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/customers</div></div>

---
hide: true
layout: default
---

# Demo: dokumentasi MCP

<div class="mt-4"><ul class="mb-6"><li>Cara menyambung dari Claude Code, Codex CLI, ChatGPT (tunnel), VS Code, Gemini CLI</li><li>Tabel status: mana yang sudah dicoba</li><li>Katalog 25 tool dan contoh permintaan JSON-RPC</li></ul><a href="http://127.0.0.1:25173/docs/connect" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Buka dokumentasi MCP ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/docs/connect</div></div>

---
hide: true
---

# Rekonsiliasi angka

<v-clicks>

- Revenue **17.068.582,72**: `gold.fact_sales` = API = web = MCP
- `bronze = silver + quarantine` (juga di dalam database) dan 18 cek DQ PASS
- Idempotent: dua run identik; tahap ML memberi angka identik saat diulang
- Tes: Go `make api-test` 348 PASS; web 980 tes lulus; Python unit 112 lulus (1 dilewati: tes Discord sungguhan, opt-in)
- 27 kontrak ODCS lulus `datacontract` pada data asli
- Export: jumlah revenue CSV Negara = 17.068.582,72

</v-clicks>

---
hide: true
---

# Keterbatasan data dan sistem

<v-clicks>

- Data hanya 2009-12-01 s/d 2011-12-09; periode parsial **ditandai** di tabel dan UI
- Prakiraan = rasio musiman satu tahun basis, bukan ML
- Churn: dua tahun data, musiman Natal, probabilitas bukan kepastian
- DAG belum dijalankan lewat scheduler (hanya `airflow dags test`)
- Berkas export belum dibuka di Excel dan penampil PDF sungguhan; PDF halaman berupa gambar dan baru diuji di Chromium

</v-clicks>

---
layout: center
class: text-center
---

# Terima kasih

Ada pertanyaan?

<img src="/img/meme-questions.png" alt="Meme: selesai presentasi, sekarang harus menjawab pertanyaan" class="h-60 mx-auto mt-4 rounded" />

<div class="mt-4 opacity-60 text-sm">
Group 1 DE Advanced · Capstone Advanced Data Engineering
</div>
