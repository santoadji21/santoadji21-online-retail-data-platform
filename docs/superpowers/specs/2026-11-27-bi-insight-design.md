# BI irisan 3: halaman Insight (prakiraan, jembatan pertumbuhan, transisi segmen)

Tiga insight lanjutan yang bertumpu pada kalender retail (minggu tetap, tahun 52/53 minggu). Satu halaman baru
`/insight` ("Insight"), read-only, dwibahasa. Semua hitungan uang di SQL `numeric`; model statistik dihitung di Go
sebagai fungsi murni yang diuji.

## Fakta data (terukur 2026-11-27)
- `fact_sales`: 776.579 baris, 100% baris punya `customer_key`, tidak ada revenue/quantity negatif.
- TR 2009: data baru mulai 2009-12-01 (minggu 44-52, parsial). TR 2010: 52 minggu penuh. TR 2011: data sampai
  2011-12-09 = minggu 45 (4-10 Des, parsial); minggu 1-44 lengkap.
- Hanya satu tahun basis penuh (TR 2010). Semua prakiraan berpita lebar dan WAJIB berlabel "perkiraan".

## 1. Prakiraan sisa tahun (insight #2)
Mart dbt `weekly_sales` (grain: tahun retail x minggu retail): `retail_year, retail_week, week_start, week_end,
revenue numeric(14,2), orders, is_partial_week` (minggu yang `week_end` > tanggal data terakhir).

Metode (fungsi murni `Forecast`, Go): basis = TR sebelumnya yang penuh (T-1), tahun berjalan = T, `k` = minggu penuh
terakhir T. Laju `g = sum(T[1..k]) / sum(T-1[1..k])`. Minggu `w > k`: `proyeksi[w] = (T-1)[w] * g`; minggu parsial
`k+1` memakai `max(teramati, proyeksi)`. Pita: `sigma` = simpangan baku log rasio mingguan `ln(T[w]/(T-1)[w])`,
`w <= k`; total sisa dikali `exp(+-1.2816*sigma)` (persentil 10/90, mengasumsikan galat berkorelasi penuh, jadi
konservatif). Keluaran: seri mingguan (aktual, proyeksi, lo, hi), total tahun (aktual-sampai-k, proyeksi, lo, hi), `g`,
`sigma`, `basisYear`, `weeksObserved`. Kurang dari 8 minggu teramati atau basis kosong -> `null` (UI: tidak tersedia).

## 2. Jembatan pertumbuhan YoY (insight #9)
Bandingkan TR T vs TR T-1 pada minggu 1..k yang sama (adil terhadap periode parsial). Pelanggan teridentifikasi.
Revenue = Pelanggan aktif (C) x Pesanan per pelanggan (F) x Unit per pesanan (U) x Revenue per unit (P).
Dekomposisi LMDI (eksak, tidak bergantung urutan): `efek_x = L(R1,R0) * ln(x1/x0)`, `L(a,b) = (a-b)/ln(a/b)`
(`L = a` bila `a == b`). Jumlah keempat efek = `R1 - R0` (diuji, toleransi 0,01). Keluaran: `revenueFrom`, `revenueTo`,
efek `customers|frequency|unitsPerOrder|pricePerUnit` (tiap efek: `amount`, `pct` dari `R0`), minggu pembanding `k`.
Bila `R0 <= 0` atau `R1 <= 0` -> `null`.

## 3. Transisi segmen RFM antar kuartal (insight #5)
Mart dbt `customer_rfm_quarterly`: potret RFM tiap pelanggan pada akhir tiap kuartal retail yang berakhir <= tanggal data
terakhir, ditambah satu potret di tanggal data terakhir untuk kuartal berjalan. Aturan skor dan segmen IDENTIK dengan
`customer_rfm` (tanggal acuan = tanggal potret; hanya order <= tanggal potret). Kolom: `snapshot_date, retail_year,
retail_quarter, customer_key, orders, revenue, recency_days, r_score, f_score, m_score, segment`. Tes dbt: potret terakhir
sama persis dengan `customer_rfm` (jumlah per segmen). Pelanggan belum ada pada potret awal = asal "Belum ada".
Query: untuk pasangan potret berurutan (dari, ke) -> matriks `from x to` jumlah pelanggan, termasuk baris "Belum ada";
baris transisi menjumlah ke jumlah pelanggan potret `ke`.

## API (read-only, tanpa mutation)
```graphql
type ForecastPoint { retailWeek: Int!, weekStart: Date!, actual: Money, projected: Money, low: Money, high: Money }
type YearForecast { year: Int!, basisYear: Int!, weeksObserved: Int!, growthRatio: Float!, sigma: Float!,
  actualToDate: Money!, projectedTotal: Money!, low: Money!, high: Money!, points: [ForecastPoint!]! }
type BridgeEffect { key: String!, amount: Money!, pct: Float! }
type GrowthBridge { yearFrom: Int!, yearTo: Int!, throughWeek: Int!, revenueFrom: Money!, revenueTo: Money!, effects: [BridgeEffect!]! }
type SegmentFlow { from: String!, to: String!, customers: Int! }
type SegmentTransitions { fromLabel: String!, toLabel: String!, segments: [String!]!, flows: [SegmentFlow!]! }
type SnapshotInfo { snapshotDate: Date!, retailYear: Int!, retailQuarter: Int! }
extend type Query {
  yearForecast: YearForecast          # null bila tidak cukup data
  growthBridge: GrowthBridge          # null bila tidak cukup data
  rfmSnapshots: [SnapshotInfo!]!
  segmentTransitions(from: Date!, to: Date!): SegmentTransitions!
}
```
(`Money` dan `Date` memakai scalar yang sudah ada; nama sebenarnya mengikuti `schema.graphqls`.)

## Web
Halaman `/insight`, item navigasi "Insight". Tiga kartu: (1) garis mingguan TR T-1 (abu), TR T aktual, proyeksi putus-putus
dengan pita lo-hi, plus total tahun dan label "Perkiraan, berbasis satu tahun"; (2) waterfall dari `revenueFrom` melalui
empat efek ke `revenueTo`; (3) matriks transisi (baris = segmen asal termasuk "Belum ada", kolom = segmen tujuan) dengan
intensitas warna token, pemilih pasangan potret. Tanpa warna literal di luar tema; mode gelap; id/en; keadaan memuat,
galat, dan kosong.

## Non-tujuan
Tidak ada model ML (BG/NBD, STL), tidak ada filter negara/tanggal pada halaman ini, tidak ada data eksternal.

## Verifikasi
Tes dbt (potret terakhir = `customer_rfm`; `weekly_sales` total = `fact_sales`); tes Go fungsi murni (jembatan eksak,
prakiraan pada deret sintetis dengan laju diketahui); tes integrasi store; tes web per kartu; cek browser pada data asli.

---

# Tambahan (2026-11-27): halaman Analytics + analisis keranjang

Halaman "Insight" berganti nama menjadi **Analytics** (rute `/analytics`; `/insight` dialihkan). Ditambah kartu keranjang
dan drill-down "dibeli bersama" di Overview.

## Mart (dbt, sudah dibangun, tes `recon_basket` lulus)
- `basket_product_weekly(retail_year, retail_week, product_key, orders)`: 300 produk teratas (var `basket_top_products`).
- `basket_pair_weekly(retail_year, retail_week, product_a, product_b, pair_orders)`, `product_a < product_b`. 1,37 juta baris, 153 MB.
- Aditif terhadap minggu retail. Jumlah invoice minggu = `weekly_sales.orders`. Rentang tanggal dipetakan ke minggu retail
  yang beririsan dengan [from,to]; respons menyebut batas minggu yang dipakai (`appliedFrom`, `appliedTo`).
- Metrik dihitung saat dibaca dari jumlah rentang: `supportPct = pair/N*100`, `confidenceAB = pair/orders(A)`,
  `confidenceBA = pair/orders(B)`, `lift = pair*N/(orders(A)*orders(B))`, `N` = jumlah invoice rentang (`weekly_sales`).
- Filter negara TIDAK berlaku (grain mart tanpa negara); UI harus menyatakannya. Filter tanggal berlaku.

## API
```graphql
enum BasketSort { LIFT PAIR_ORDERS CONFIDENCE }
type BasketPair { productA: String!, nameA: String!, productB: String!, nameB: String!, pairOrders: Int!, supportPct: Float!, confidenceAB: Float!, confidenceBA: Float!, lift: Float! }
type BasketSummary { appliedFrom: Date!, appliedTo: Date!, totalOrders: Int!, pairs: [BasketPair!]! }
type Companion { stockCode: String!, name: String!, pairOrders: Int!, confidence: Float!, lift: Float! }
extend Query:
  basketPairs(filter: SalesFilter, sort: BasketSort = LIFT, minPairOrders: Int = 30, limit: Int = 20): BasketSummary!
  productCompanions(stockCode: String!, filter: SalesFilter, limit: Int = 5): [Companion!]!   # confidence = P(companion | produk)
```
`limit` dibatasi 1..100 dan `minPairOrders` >= 1 (galat BAD_USER_INPUT di luar batas). `filter.countries` diabaikan.
Tidak ada pasangan memenuhi batas -> `pairs` kosong (bukan galat).

## Web
- Nav "Insight" -> "Analytics"; judul halaman dan katalog id/en ikut; `/insight` -> `/analytics`.
- Analytics: baris filter kecil di atas dengan HANYA pemilih rentang tanggal (store filter bersama dengan Overview, jadi
  rentang terbawa) + keterangan "berlaku untuk kartu Keranjang". Kartu Keranjang: tabel pasangan (nama A + B, pasangan, support,
  confidence, lift), pemilih urutan, batas minimum pasangan, dan baris jujur "negara tidak difilter; dibulatkan ke minggu retail".
- Overview, kartu Produk Teratas: klik produk membuka "Sering dibeli bersama" (5 teratas) memakai filter tanggal Overview.
