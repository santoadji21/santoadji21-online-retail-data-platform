---
theme: dracula
title: Online Retail Data Platform
info: |
  Capstone Advanced Data Engineering, Group 1 DE Advanced.
  Technical demo. The demo slides link to the app at http://127.0.0.1:25173 (start the server first).
transition: slide-left
mdc: true
colorSchema: dark
layout: cover
---

# Online Retail Data Platform

From raw CSV to a BI dashboard, an MCP connector, and a churn model

<div class="mt-8 opacity-80">
<b>Group 1 DE Advanced</b><br>
Aji · Fahmi · Nurochman · Farid
</div>

<div class="mt-4 opacity-60 text-sm">
Capstone Advanced Data Engineering · UCI Online Retail II dataset · technical demo
</div>

<!--
An end-to-end data platform: from raw CSV, through the data layers and dbt marts, to the dashboard and the MCP connector.
-->

---
hide: true
---

# Agenda

<v-clicks>

1. Background, problem, dataset profile, business flow, and data dictionary
2. Tech stack
3. Architecture and data flow
4. Data zones, cleansing, DDL, and idempotency
5. ODCS contracts and data quality
6. dbt modeling and ERD
7. Airflow orchestration and alerts
8. GraphQL API, customer clusters, and the churn model
9. MCP connector
10. Data export (CSV, Excel, PDF)
11. Demo session
12. Number reconciliation and data limitations

</v-clicks>

---

# Background: three teams, one data source

<div class="st-note">Illustrative scenario. The needs are derived from the dashboard pages that were built.</div>

<div class="st-cards">
<div class="st-card">
<div class="st-who">Finance team</div>
<div class="st-q">"What is our revenue, and is it up or down from last year?"</div>
<ul><li>Revenue, orders, customers</li><li>Year-over-year comparison (YoY)</li><li>Revenue by country</li></ul>
<div class="st-where">Overview, Countries</div>
</div>
<div class="st-card">
<div class="st-who">Product team</div>
<div class="st-q">"Which products sell, and which ones bundle well?"</div>
<ul><li>Top products</li><li>Products bought together</li><li>Bulk purchases</li></ul>
<div class="st-where">Products, Analytics</div>
</div>
<div class="st-card">
<div class="st-who">CRM team</div>
<div class="st-q">"Which customers are loyal, and which are about to leave?"</div>
<ul><li>RFM segments</li><li>New vs returning customers</li><li>Churn risk</li></ul>
<div class="st-where">Customers</div>
</div>
</div>

<div class="st-src">The same source for all three: UCI Online Retail II transactions, <b>1,067,371 raw rows</b>.</div>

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

# The problem: raw data is not ready for analysis

Of 1,067,371 rows, **290,792 (27.2%)** cannot be used as they are:

<div class="st-prob">
<div class="st-bars">
<div class="st-r"><code>missing_customer_id</code><div class="st-t"><div class="st-b" style="width:82.1%"></div></div><span>238,800</span></div>
<div class="st-r"><code>duplicate_row</code><div class="st-t"><div class="st-b" style="width:9%"></div></div><span>26,125</span></div>
<div class="st-r"><code>cancelled_invoice</code><div class="st-t"><div class="st-b" style="width:6.7%"></div></div><span>19,494</span></div>
<div class="st-r"><code>non_positive_quantity</code><div class="st-t"><div class="st-b" style="width:1.2%"></div></div><span>3,457</span></div>
<div class="st-r"><code>non_product_code</code><div class="st-t"><div class="st-b" style="width:1%"></div></div><span>2,846</span></div>
<div class="st-r"><code>non_positive_price</code><div class="st-t"><div class="st-b" style="width:0.6%"></div></div><span>70</span></div>
</div>
<div class="st-eff">
<div><b>Finance</b>: cancelled invoices and fees are counted in revenue if they are not separated</div>
<div><b>Product</b>: shipping and discount codes show up as "products"</div>
<div><b>CRM</b>: transactions without a Customer ID cannot be segmented</div>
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

# The answer: an end-to-end pipeline

Raw data becomes **analytics-ready** data, and every team reads from the same source.

<div class="st-flow">
<div class="st-step"><b>Collect</b><span>Raw CSV stored as is in <code>bronze</code> (1,067,371)</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Clean</b><span>Valid rows go to <code>silver</code> (776,579), the rest to <code>quarantine</code> (290,792) with one reason each</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Model</b><span>dbt builds <code>gold</code>: star schema and analytics marts, tested against contracts</span></div>
<div class="st-arrow">→</div>
<div class="st-step"><b>Serve</b><span>Web dashboard, export, and the MCP connector</span></div>
</div>

<div class="st-out">
<div><b>Finance</b> reads the same revenue in the database, API, web, and MCP: 17,068,582.72</div>
<div><b>Product</b> reads top products without shipping and discount codes</div>
<div><b>CRM</b> reads segments and churn risk per identified customer (5,852)</div>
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

# Dataset profile: the analytics tasks it supports

Online retail transactions with many features and a time order (**multivariate**), supporting classification, clustering, and regression.

<div class="tech text-[15px]">

| UCI characteristic | Value | How it applies to this data |
|---|---|---|
| Dataset Characteristics | Multivariate, Sequential, Time-Series, Text | 8 columns per row (invoice, product, description, quantity, time, price, customer, country), ordered by time over 2 years |
| Feature Type | Integer, Real | `quantity` and `customer_id` are integers, `price` is a decimal |
| Associated Tasks | **Classification** | Customer churn: logistic regression, AUC 0.800 |
| | **Clustering** | Customer segments: K-Means, k = 4 |
| | Regression | No regression model yet; the forecast uses seasonal ratios, not ML |

</div>

<div class="text-xs opacity-60 mt-2">Source of the characteristics: the UCI Online Retail II dataset page.</div>

<style>
.tech td, .tech th { padding: 3px 10px !important; }
</style>

---
hide: true
---

# Data source

**UCI Online Retail II**: transactions of an online retail store in the UK.
<a href="https://archive.ics.uci.edu/dataset/502/online+retail+ii" target="_blank" rel="noopener">archive.ics.uci.edu/dataset/502/online+retail+ii ↗</a>

| | |
|---|---|
| Range | 2009-12-01 to 2011-12-09 (December 2011 is partial) |
| Raw rows | 1,067,371 |
| Currency | GBP (£) |
| Original format | xlsx, converted **once** to CSV (all columns as text) |

<v-click>

The pipeline **never reads xlsx**: all CSV columns are read as text. The `bronze/` zone is immutable and stores a SHA-256.

</v-click>

---
hide: true
---

# The business flow behind the data

<div class="bz">

<div class="bz-steps">
<div class="bz-step"><div class="bz-n">1</div><div class="bz-t">Customer places an order</div><div class="bz-d">An online gift-ware shop in the UK; many wholesale customers (according to UCI)</div></div>
<div class="bz-ar">→</div>
<div class="bz-step"><div class="bz-n">2</div><div class="bz-t">Invoice is issued</div><div class="bz-d"><code>Invoice</code>: one number per transaction</div></div>
<div class="bz-ar">→</div>
<div class="bz-step"><div class="bz-n">3</div><div class="bz-t">Invoice lines</div><div class="bz-d">One row per product:<br><code>StockCode</code> × <code>Quantity</code> × <code>Price</code></div></div>
</div>

<div class="bz-cap">Also recorded in the source but not product sales</div>

<div class="bz-ex">
<div class="bz-e"><div class="bz-en">19,494</div><div class="bz-et">Cancellations</div><div class="bz-ed"><code>Invoice</code> starting with <code>C</code>, negative quantity</div></div>
<div class="bz-e"><div class="bz-en">2,846</div><div class="bz-et">Non-product rows</div><div class="bz-ed"><code>POST</code> shipping, <code>D</code> discount, <code>M</code> manual, <code>BANK CHARGES</code></div></div>
<div class="bz-e"><div class="bz-en">238,800</div><div class="bz-et">No Customer ID</div><div class="bz-ed">Not linked to an identified customer</div></div>
</div>

<div class="bz-foot">These rows go to the <b>quarantine</b> zone, the rest to <b>silver</b>.</div>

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

# Data dictionary: required or not

<div class="kd-wrap">
<div class="kd kh"><span>Source column</span><span>Meaning</span><span>In silver</span><span>Rejected when</span><span class="kn">Rows</span></div>
<div class="kd"><code class="kc">Invoice</code><span class="km">Invoice number</span><span class="pill req">Required</span><span class="kr">starts with <code>C</code> → <code>cancelled_invoice</code></span><span class="kn">19,494</span></div>
<div class="kd"><code class="kc">StockCode</code><span class="km">Product code</span><span class="pill req">Required</span><span class="kr">non-product code → <code>non_product_code</code></span><span class="kn">2,846</span></div>
<div class="kd"><code class="kc">Description</code><span class="km">Product name</span><span class="pill opt">Optional</span><span class="kr">may be empty</span><span class="kn"></span></div>
<div class="kd"><code class="kc">Quantity</code><span class="km">Unit count</span><span class="pill req">Required &gt; 0</span><span class="kr">quantity &lt;= 0 → <code>non_positive_quantity</code></span><span class="kn">3,457</span></div>
<div class="kd"><code class="kc">InvoiceDate</code><span class="km">Invoice time</span><span class="pill req">Required</span><span class="kr">cannot be parsed → <code>unparseable_row</code></span><span class="kn"></span></div>
<div class="kd"><code class="kc">Price</code><span class="km">Unit price (GBP)</span><span class="pill req">Required &gt; 0</span><span class="kr">price &lt;= 0 → <code>non_positive_price</code></span><span class="kn">70</span></div>
<div class="kd"><code class="kc">Customer ID</code><span class="km">Customer ID</span><span class="pill req">Required</span><span class="kr">empty → <code>missing_customer_id</code></span><span class="kn">238,800</span></div>
<div class="kd"><code class="kc">Country</code><span class="km">Customer country</span><span class="pill req">Required</span><span class="kr dim">no reject rule</span><span class="kn"></span></div>
</div>

<div class="kd-foot">Rows with all columns identical are rejected as <code>duplicate_row</code> (26,125). Required/optional status comes from the ODCS contract <code>silver_sales</code>.</div>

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

| Layer | Technology |
|---|---|
| Extract, clean, load | <span class="tis"><img class="ti" src="/icons/python.svg" alt="python"/><img class="ti" src="/icons/uv.svg" alt="uv"/><img class="ti" src="/icons/polars.svg" alt="polars"/><img class="ti" src="/icons/apache-parquet.svg" alt="apache-parquet"/></span>Python 3.12 + `uv`, polars, Parquet |
| Data lake | <span class="tis"><img class="ti" src="/icons/minio.svg" alt="minio"/></span>MinIO medallion (bronze / silver / quarantine), gold in PostgreSQL |
| Warehouse | <span class="tis"><img class="ti" src="/icons/postgresql.svg" alt="postgresql"/></span>PostgreSQL 16 (schemas `bronze`, `silver`, `gold`, `ops`) |
| Transformation | <span class="tis"><img class="ti" src="/icons/dbt.svg" alt="dbt"/></span>dbt-postgres |
| Contracts | <span class="tis"><img class="ti" src="/icons/datacontract.svg" alt="datacontract"/></span>ODCS + `datacontract-cli` |
| Orchestration | <span class="tis"><img class="ti" src="/icons/apache-airflow.svg" alt="apache-airflow"/></span>Airflow 2.x |
| ML | <span class="tis"><img class="ti" src="/icons/scikit-learn.svg" alt="scikit-learn"/></span>scikit-learn (K-Means, logistic regression) |
| API | <span class="tis"><img class="ti" src="/icons/go.svg" alt="go"/><img class="ti" src="/icons/graphql.svg" alt="graphql"/></span>Go + gqlgen (GraphQL) |
| Web | <span class="tis"><img class="ti" src="/icons/react.svg" alt="react"/><img class="ti" src="/icons/vite.svg" alt="vite"/><img class="ti" src="/icons/chakra-ui.svg" alt="chakra-ui"/><img class="ti" src="/icons/apache-echarts.svg" alt="apache-echarts"/></span>React 19, Vite, Chakra UI v3, ECharts (id/en, light/dark) |
| Agent | <span class="tis"><img class="ti" src="/icons/model-context-protocol.svg" alt="model-context-protocol"/></span>MCP (Go), 25 tools |
| Alerts | <span class="tis"><img class="ti" src="/icons/discord.svg" alt="discord"/></span>Discord (incoming webhook) |
| Infra | <span class="tis"><img class="ti" src="/icons/docker.svg" alt="docker"/></span>Docker Compose (default) or `RUNTIME=local` without Docker |

</div>

<style>
.tech .ti { height: 17px; width: auto; display: inline-block; margin: 0 5px 0 0; vertical-align: -3px; }
.tech .tis { display: inline-block; margin-right: 6px; white-space: nowrap; }
.tech td, .tech th { padding: 3px 10px !important; }
</style>

---

# Architecture

<DiagramFrame src="/diagrams/architecture.html" :height="400" lang="en" />

<div class="text-sm opacity-60 mt-2">Interactive diagram made with Archify (source: diagrams/architecture).</div>

---
---

# Data flow

<DiagramFrame src="/diagrams/dataflow.html" :height="400" lang="en" />

---

# Data zones and reconciliation

<div class="zona">

<div class="zcards">
<div class="zc"><div class="zl">bronze</div><div class="zv">1,067,371</div><div class="zs">CSV, immutable, SHA-256</div></div>
<div class="zop">=</div>
<div class="zc zok"><div class="zl">silver</div><div class="zv">776,579</div><div class="zs">Parquet per month · 72.8%</div></div>
<div class="zop">+</div>
<div class="zc zbad"><div class="zl">quarantine</div><div class="zv">290,792</div><div class="zs">Parquet per month · 27.2%</div></div>
</div>

<div class="zh">Reject reasons (one row, one reason)</div>
<div class="zr"><code>missing_customer_id</code><div class="zt"><div class="zb" style="width:82.1%"></div></div><span class="zn">238,800</span><span class="zp">82.1%</span></div>
<div class="zr"><code>duplicate_row</code><div class="zt"><div class="zb" style="width:9.0%"></div></div><span class="zn">26,125</span><span class="zp">9.0%</span></div>
<div class="zr"><code>cancelled_invoice</code><div class="zt"><div class="zb" style="width:6.7%"></div></div><span class="zn">19,494</span><span class="zp">6.7%</span></div>
<div class="zr"><code>non_positive_quantity</code><div class="zt"><div class="zb" style="width:1.2%"></div></div><span class="zn">3,457</span><span class="zp">1.2%</span></div>
<div class="zr"><code>non_product_code</code><div class="zt"><div class="zb" style="width:1.0%"></div></div><span class="zn">2,846</span><span class="zp">1.0%</span></div>
<div class="zr"><code>non_positive_price</code><div class="zt"><div class="zb" style="width:0.6%"></div></div><span class="zn">70</span><span class="zp">0.0%</span></div>

<div class="zf">Rows, unit counts, and total revenue are matched across zones. Per-reason detail is in <code>ops.reject_reasons</code>.</div>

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

# Cleansing: one row, one reason

<div class="cleansing">

Python + **polars**: all columns as text, normalized, then given a `reject_reason`.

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
reason = pl.coalesce(                      # only the FIRST matching reason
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

- `StockCode` is `UPPER(TRIM)`-ed **before** dedup and aggregation
- Price is read as `Decimal`, not float; the result is stored as `NUMERIC`
- `coalesce` gives each row only **one** reason, so `bronze = silver + quarantine` never double counts

</v-clicks>

</div>

<div class="text-xs opacity-60 mt-2">Summary of pipeline/src/retail_pipeline/clean.py (clean_frame); some lines condensed.</div>

<style>
.cleansing .slidev-code { font-size: 10px !important; line-height: 1.25 !important; }
.cleansing .slidev-code-wrapper { margin: 4px 0 !important; }
.cleansing p { margin: 4px 0 !important; }
.cleansing li { margin: 0 !important; font-size: 14px; line-height: 1.5; }
</style>

---
hide: true
---

# DDL: the silver.sales load table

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

- Strong types: if the Parquet does not match the column types, the load fails
- `price` is `numeric(10,2)`, not float; `invoice_ts` has no time zone
- `invoice_month` drives `DELETE` + `INSERT` per month partition; `run_id` records the run that loaded it
- Schemas `silver`, `gold`, `ops` are created in `sql/001_schemas.sql` and `sql/002_ops.sql`; old data is migrated by `sql/000_medallion_migration.sql`

</v-clicks>

---
---

# Idempotency

<v-clicks>

- Deterministic paths in MinIO
- Load into Postgres per **month partition**: `DELETE` + `INSERT` in one transaction
- Running twice produces **identical** data (tested: `test_idempotency_two_runs_identical`)
- The fact table uses a deterministic surrogate key (md5 of eight source columns)

</v-clicks>

<div v-click class="mt-6 p-4 rounded bg-yellow-500/10">
Note: the integration tests load a fictitious month into the live table and then clean it up. The <code>make test-integration</code> target automatically runs <code>make dbt-build</code> afterwards so the marts recover.
</div>

---

# Data contracts: ODCS, contract-first

<v-clicks>

- Contracts are written **first**, then the code follows
- 27 ODCS contracts (`bronze_sales_raw`, `silver_sales`, `silver_quarantine` + 24 `gold_*`) validated by `datacontract-cli` on real data
- Removing a column or changing a type = **breaking change**, major version bump
- The Data Catalog in the web app is **generated** from the contracts (`make catalog-gen`)

</v-clicks>

<v-click>

Data Catalog: 27 certified tables (1 bronze, 2 silver, 24 gold), 0 without a contract.

</v-click>

---

# Data quality and reconciliation

<v-clicks>

- **18 DQ checks** pass on the latest run, results in `ops.dq_results`
- Reconciliation between stages: row counts and **total revenue** must match
- `gold.fact_sales` revenue = **17,068,582.72** = API revenue = web revenue
- DQ results are shown on the Pipeline & DQ page, with a score ring and a Pass/Fail filter

</v-clicks>

<div v-click class="mt-6 text-sm opacity-70">
All real runs have status SUCCESS; FAIL/RUNNING statuses exist only in test fixtures.
</div>

---
---

# dbt modeling

<v-clicks>

- Dimensions, facts, and marts are written in **dbt**, not Python
- Star schema: `fact_sales` (776,579 rows) with `dim_date`, `dim_retail_calendar`, `dim_product`, `dim_customer`, `dim_country`
- Analytics marts: `monthly_sales`, `yearly_sales`, `customer_rfm`, `country_retention`, market basket, churn features, etc.
- `make dbt-build`: hundreds of dbt tests pass

</v-clicks>

<div v-click class="mt-6 p-4 rounded bg-blue-500/10">
<b>Two separate time concepts</b>: <i>fiscal year</i> based on months (<code>fiscal_*</code>, default start 1 April) and the NRF 4-5-4 <i>retail calendar</i> (<code>retail_*</code>). The retail pattern is configurable; the 53-week year has a unit test.
</div>

---

# Star schema: ERD

<DiagramFrame src="/diagrams/erd.html" :height="400" :scale="0.46" lang="en" />

<div class="text-xs opacity-60">Schema <code>gold</code>. Grain of fact_sales: one row per valid invoice line. Dimension key = md5 of the natural key. Made with Archify (diagrams/erd). Click Fullscreen to see all columns.</div>

---

# Orchestration and alerts

<DiagramFrame src="/diagrams/workflow.html" :height="300" :scale="0.5" lang="en" />

<div class="text-xs mt-1">

Airflow 2.x runs 11 tasks: `ingest_bronze` → `build_silver` → `validate_silver` → `publish_silver` → `load_silver_to_pg` → `build_gold` → `score_customers` → `validate_gold` → `reconcile` → `publish_gold` → `notify_run`. Silver and gold use **write-audit-publish**: new data is built in staging and published only when every gate passes, so a failed run never reaches the dashboard. Discord alerts carry **aggregate numbers only**, never a Customer ID.

</div>

<div class="text-[11px] opacity-70 mt-1">
Discord alerts: white-box tests (<code>make test</code>) and a black-box test against the real webhook (<code>make test-discord</code>, 2026-12-11: 7 of 7). Full DAG via <code>airflow dags test</code>: 9 of 9 tasks SUCCESS, revenue 17,068,582.72. Not yet via the scheduler.
Failure simulation (<code>make simulate</code>, 2026-12-12): 5 of 5 scenarios in an isolated sandbox with real <code>[SIM]</code> Discord alerts: changed bronze file, sabotaged gold, dirty rows, and out-of-range dates are each caught at the right gate, and live data stays identical. Limits: 30 min per task, 2 h per run, no retries on gates, DAG pauses after 3 failed runs.
</div>

---
---

# BI API: Go + GraphQL, read-only

<v-clicks>

- The Postgres role **`bi_readonly`** only reads schemas `gold` and `ops`
- Query complexity limit: 150 `countrySummary` aliases are rejected with a generic error
- Main queries: `kpis` (with YoY), `trend`, `topProducts`, `rfmSegments`, `newCustomers`, `countryRetention`, `churnOverview`, `customerClusters`
- Numbers matched against psql to 4 decimals (YoY delta, bridge, basket, transitions)
- `make api-test`: 348 PASS, 0 FAIL, 0 SKIP

</v-clicks>

---
---

# Customer clusters and the churn model

Pipeline stage `score_customers` (scikit-learn 1.9.1, fixed seed, after `build_gold`).

| | Model | Result |
|---|---|---|
| Churn | Logistic regression on RFM features | AUC **0.800**, precision 0.764, recall 0.849 (threshold 0.5) |
| Clusters | K-Means, k chosen by silhouette | k = 4, silhouette **0.365** |

<v-clicks>

- Test = snapshot 2011-06-30..2011-08-31; training up to 2011-03-31 with a 90-day purge
- 5,852 customers scored; re-running the stage (including in Airflow) gives identical numbers
- Metrics are stored in `ops.model_runs`; the API returns only aggregates, **no Customer ID**

</v-clicks>

<div v-click class="text-sm opacity-70 mt-2">
Data notes: high churn in snapshots after October (Christmas seasonality); only two years of data; a probability is not a certainty; cluster labels come from rules over the averages.
</div>

---

# MCP connector

A **read-only** MCP server on top of the BI API, so AI agents can ask questions of the data.

<div class="text-sm">Docs: <a href="http://127.0.0.1:25173/docs/mcp" target="_blank" rel="noopener">http://127.0.0.1:25173/docs/mcp ↗</a> · Connect: <a href="http://127.0.0.1:25173/docs/connect" target="_blank" rel="noopener">http://127.0.0.1:25173/docs/connect ↗</a></div>

<v-clicks>

- **25 tools** (KPI, trend, products, countries, RFM, retention, new customers, compare periods, reject reasons, data coverage, churn, clusters, `search`, `fetch`) + glossary resource + prompt
- Transport: Streamable HTTP (`http://127.0.0.1:28091/mcp`) and stdio
- Security: bearer token from `.env`, Origin check, rate limit; `MCP_AUTH=none` only on loopback
- Checks: `get_kpis` revenue = 17,068,582.72 = psql result; `get_churn_overview` and `get_customer_clusters` match psql (5,852 customers; LOW 1,551 / MEDIUM 1,880 / HIGH 2,421)
- Clients: **Claude Code**, **Codex CLI**, and the **ChatGPT app**
- ChatGPT via `make mcp-tunnel`: cloudflared, no auth, secret path, demo only; stateless server for protocol 2026-07-28

</v-clicks>

---
layout: default
---

# Data export: CSV, Excel, PDF

The **Export** and **Download PDF** buttons on the Products, Countries, Customers, Pipeline & DQ, Overview, and Data Catalog pages.

<div class="tech text-[15px]">

| Format | Content |
|---|---|
| CSV | UTF-8 with BOM |
| Excel (xlsx) | Sheets `Data` and `Info`; number cells typed as numbers, money formatted as £ |
| Table PDF | A table from the card data |
| Page view PDF | The whole page as an image (`snapdom` + jsPDF) |

</div>

<v-clicks>

- Files are built **in the browser**; libraries are loaded dynamically on use and are not in the main chunk
- **Customer ID is never exported**
- Matches the database: Products CSV 50 rows (revenue 3,357,164.09), Countries CSV 41 rows (revenue 17,068,582.72 = `fact_sales`)

</v-clicks>

<style>
.tech td, .tech th { padding: 3px 10px !important; }
</style>


---
layout: default
---

# Why is there an export button?

<img src="/img/meme-excel.jpg" alt="Meme: a Data Engineer with a $200K modern data stack, while the C-Level asks: can you send it in Excel?" class="h-[400px] mx-auto mt-2 rounded" />
---
layout: default
---

# Demo session

Live demo order (web and API servers already running):

<v-clicks>

1. **Overview**: retail date filter, KPIs, trend, RFM segmentation, country map
2. **Pipeline & DQ**: latest run, bronze vs silver vs quarantine, 18 data quality checks
3. **Analytics**: market basket, seasonal forecast, YoY growth bridge
4. **Customers**: new and returning customers, retention, clusters and churn
5. **Products**: the Export button (CSV, Excel, table PDF) and Download PDF in the filter row, <code>http://127.0.0.1:25173/products</code>
6. **MCP docs**: how to connect a client and the catalog of 25 tools

</v-clicks>

<div class="text-sm opacity-70 mt-4">All pages open from <code>http://127.0.0.1:25173</code>.</div>

---
hide: true
layout: default
---

# Demo: Overview

<div class="mt-4"><ul class="mb-6"><li>Retail calendar date filter (year and month pills)</li><li>KPIs with year-ago delta, trend, RFM segmentation</li><li>Revenue by country and a hexagon map</li><li>Switch dark/light theme and ID/EN language</li></ul><a href="http://127.0.0.1:25173/" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Open the Overview dashboard ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/</div></div>


<!--
Show: the retail date filter (year and month pills), KPIs with year-ago delta, trend, RFM segmentation, country map. Switch dark theme and ID/EN language.
-->

---
hide: true
layout: default
---

# Demo: Pipeline & DQ

<div class="mt-4"><ul class="mb-6"><li>Latest run: bronze 1,067,371, silver 776,579 (72.8%), quarantine 290,792 (27.2%)</li><li>Run history and 18 data quality checks</li><li>Score ring, Pass/Fail filter, check search</li></ul><a href="http://127.0.0.1:25173/pipeline" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Open Pipeline & DQ ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/pipeline</div></div>

<!--
Latest run, bronze vs silver vs quarantine (72.8% / 27.2%), run history, 18 DQ checks.
-->

---
hide: true
layout: default
---

# Demo: Analytics

<div class="mt-4"><ul class="mb-6"><li>Market basket (support, confidence, lift)</li><li>Rest-of-year forecast (seasonal ratio, not ML)</li><li>YoY growth bridge and RFM segment transitions</li></ul><a href="http://127.0.0.1:25173/analytics" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Open Analytics ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/analytics</div></div>

<div class="text-sm mt-2">

**Rest-of-year forecast**: seasonal ratio from **one base year** (retail year 2010), not an ML model; shown as an estimate with a wide band.

</div>

---
hide: true
layout: default
---

# Demo: Customers

<div class="mt-4"><ul class="mb-6"><li>New vs returning customers per period</li><li>Retention by country</li><li>Customer clusters (k=4) and churn risk</li></ul><a href="http://127.0.0.1:25173/customers" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Open the Customers page ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/customers</div></div>

---
hide: true
layout: default
---

# Demo: MCP docs

<div class="mt-4"><ul class="mb-6"><li>How to connect from Claude Code, Codex CLI, ChatGPT (tunnel), VS Code, Gemini CLI</li><li>Status table: which ones have been tried</li><li>Catalog of 25 tools and example JSON-RPC requests</li></ul><a href="http://127.0.0.1:25173/docs/connect" target="_blank" rel="noopener" class="inline-block px-5 py-2.5 rounded-full font-semibold" style="background:#bd93f9;color:#282a36 !important;text-decoration:none">Open the MCP docs ↗</a><div class="mt-2 text-xs opacity-60">http://127.0.0.1:25173/docs/connect</div></div>

---
hide: true
---

# Number reconciliation

<v-clicks>

- Revenue **17,068,582.72**: `gold.fact_sales` = API = web = MCP
- `bronze = silver + quarantine` (also inside the database) and 18 DQ checks PASS
- Idempotent: two identical runs; the ML stage gives identical numbers when repeated
- Tests: Go `make api-test` 348 PASS; web 980 tests pass; Python unit 112 pass (1 skipped: the real Discord test, opt-in)
- 27 ODCS contracts pass `datacontract` on real data
- Export: the CSV revenue total for Countries = 17,068,582.72

</v-clicks>

---
hide: true
---

# Data and system limitations

<v-clicks>

- Data covers only 2009-12-01 to 2011-12-09; partial periods are **flagged** in tables and the UI
- Forecast = seasonal ratio from one base year, not ML
- Churn: two years of data, Christmas seasonality, a probability is not a certainty
- The DAG has not been run via the scheduler (only `airflow dags test`)
- Export files have not been opened in real Excel and PDF viewers; the page PDF is an image and has only been tested in Chromium

</v-clicks>

---
layout: center
class: text-center
---

# Thank you

Questions?

<img src="/img/meme-questions.png" alt="Meme: presentation finished, now I have to answer questions" class="h-60 mx-auto mt-4 rounded" />

<div class="mt-4 opacity-60 text-sm">
Group 1 DE Advanced · Capstone Advanced Data Engineering
</div>
