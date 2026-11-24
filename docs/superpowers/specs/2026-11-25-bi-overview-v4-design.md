# BI Irisan 2: Overview v4 (desain pemilik) — Desain

Status: **selesai dan terbukti pada data asli** (laporan verifikasi Task 14c pada commit fa68985; verifikasi akhir pada HEAD 4e8d121). Revenue API = `SUM(fact_sales.revenue)` = 17068582.72; delta YoY 2011-01-01..2011-11-30 cocok dengan psql sampai 4 desimal; RFM 5852 pelanggan (Champions 1463); semua query baru <= 1,4 s; dicek di browser pada desktop, 390 px, dan mode gelap lewat kelas `dark`. Tes diverifikasi pada HEAD 4e8d121: Go `make api-test` 113 tes tingkat atas lulus (+4 subtes), 0 gagal, 0 SKIP; web 331 tes di 36 berkas, typecheck dan build bersih; Python unit 78 lulus (34 ditandai integration, tidak dijalankan di `make test`); tes integrasi 34 lulus, lalu `make dbt-build` otomatis (PASS=203, kalender kembali 2009-02-01..2012-01-28, fact_sales 776579 baris / 17068582.72); dokumen dashboard penuh (7 pilihan) diterima API dalam 1,33 s, 150 alias `countrySummary` dan 60 alias `pipelineRuns` ditolak dengan galat kompleksitas generik; browser: desktop 1440 px, scrollWidth 390 px, `?yoy=0`, negara di luar delapan teratas tetap terlihat, 60 parameter negara dibatasi 50, halaman Pipeline & DQ 15 cek. Catatan jujur: delta YoY tampil "–" pada rentang bawaan (tidak ada data tahun sebelumnya); Vite memperingatkan chunk > 500 kB (utama 748,93 kB; TrendChartCanvas lazy 560,68 kB; peta/atlas 107,78 kB). Daftar yang belum terbukti ada di bagian terakhir.

Riwayat: disetujui sebagian oleh pemilik. Pemilik mengirim desain `Retail BI Overview v4` (proyek Claude Design "Dashboard redesign update"), meminta tema Chakra tanpa warna hardcode, dan menyuruh lanjut di branch `aji/data-platform-build` ("use this branch"). Tiga keputusan yang saya tanyakan (dependensi peta, definisi RFM, urutan kerja) tidak dijawab satu per satu, jadi dipakai usulan saya dan ditandai **[keputusan saya]** di bawah. Melengkapi `2026-11-24-bi-go-react-design.md` (irisan 1) dan mengubah `PLAN.md`: segmentasi RFM naik dari stretch menjadi bagian irisan ini.

## Maksud dan alasan

Desain irisan 1 dianggap jelek oleh pemilik. Desain v4 menjadikan Overview sebagai halaman analitik pelanggan dan penjualan: KPI dengan delta tahun lalu, tren revenue, segmentasi RFM, revenue per negara, produk teratas, dan peta heksagon. Referensi awalnya dashboard Power BI dengan segmen RFM; angka di sana tidak dipakai (lihat "Angka").

## Tujuan

- Halaman Overview mengikuti struktur desain v4: header, filter, KPI, tren, donat RFM, negara, produk, ringkasan segmen, peta.
- Semua warna, radius, bayangan, dan font berasal dari token Chakra (tema sistem kustom). Komponen tidak berisi hex, `rgb()`, atau nama warna CSS. Mode gelap ikut bekerja karena memakai token semantik.
- Semua angka berasal dari API dan cocok dengan `fact_sales` dan tabel curated.
- Segmentasi RFM dihitung di dbt (aturan "pemodelan analitik dikerjakan dbt"), punya kontrak ODCS dan tes rekonsiliasi.
- Halaman Pipeline & DQ memakai shell dan tema baru (tanpa desain baru, hanya penyesuaian gaya).

## Bukan tujuan

- Halaman Produk, Negara, Pelanggan, Calendar, Data Catalog terpisah (irisan 3–4).
- Prediksi churn, forecasting, cohort retensi (daftar ide terpisah).
- Desain date picker: awalnya menunggu pemilik (v4 memakai `<input type="date">`); kemudian dibangun, lihat `2026-11-26-date-picker-design.md`.
- Mode terang/gelap sebagai fitur dengan tombol (hanya dijamin lewat token; tombolnya tidak dibangun).

## Anti-tujuan

- Angka contoh dari desain (£18,76M, delta, nilai negara dan produk, angka RFM Power BI) muncul di UI. Data kita £17.068.582,72.
- Data palsu sebagai dekorasi: heksagon acak di negara tanpa penjualan atau variasi warna acak dalam satu negara pada peta.
- `customers` dijumlahkan antar segmen/negara/periode di frontend tanpa dasar (pelanggan satu segmen tidak boleh dihitung ganda; per negara boleh tumpang tindih).
- Warna hardcode di komponen.

## Pemetaan elemen desain ke data

| Elemen v4 | Sumber | Catatan |
|---|---|---|
| 4 kartu KPI | `kpis` + `rfmSegments` | Total Customers, Total Revenue, Avg Order Value dari `kpis` (+ delta `yoy`); Champions Revenue Share dari `rfmSegments`, tanpa delta |
| Revenue per grain + garis rata-rata + batang tahun lalu | `salesTrend` | Grain UI: Bulanan, Kuartal, Tahunan. Grain `QUARTER` (kuartal kalender) ditambahkan ke enum |
| Donat + legenda + ringkasan segmen | `rfmSegments` | Statis (lihat keputusan RFM) |
| Revenue per Negara (8 teratas) | `countrySummary` | Mengikuti filter tanggal, mengabaikan filter negara (negara terpilih hanya disorot) |
| Produk Teratas (podium 3 + 5) | `topProducts` | Dari `fact_sales` mengikuti filter; kode layanan dikeluarkan secara default |
| Peta heksagon | `countrySummary` | Warna per negara dari revenue (skala log), callout 4 negara teratas |
| Header status pipeline | `pipelineRuns` | Sudah ada |

## Keputusan

1. **[keputusan saya] Dependensi peta**: `d3-geo`, `topojson-client`, `world-atlas` ditambahkan dengan versi persis. Data atlas dibundel (lazy chunk), bukan diambil dari CDN seperti `hexmap.html`. Pemilik mengirim `hex-world.tsx` yang memakai paket yang sama, jadi ini dianggap disetujui secara implisit.
2. **[keputusan saya] Definisi RFM** (model `customer_rfm`, grain 1 baris per pelanggan): tanggal acuan = `max(date_key)` di `fact_sales` (2011-12-09), bukan hari ini. `recency_days = ref - last_order`, `frequency = orders`, `monetary = revenue`. Skor 1–5 dengan `ntile(5)`; urutan tie dipecah deterministik oleh `customer_id`. Recency: terbaru = 5. Pelanggan tanpa Customer ID tidak punya baris. Segmen, aturan pertama yang cocok menang (satu pelanggan satu segmen):
   1. Champions: R ≥ 4 dan F ≥ 4
   2. New Customers: R ≥ 4 dan `orders = 1`
   3. Loyal Customers: F ≥ 4 (R ≤ 3)
   4. At Risk: R ≤ 2 dan F ≥ 3
   5. Lost: R ≤ 2 dan F ≤ 2
   6. Needs Attention: sisanya
   Biaya bila salah: ubah satu `CASE` di dbt dan angka segmen berubah; API dan UI tidak berubah.
3. **[keputusan saya] RFM statis**: dihitung atas seluruh data, tidak mengikuti filter tanggal/negara; UI memberi catatan. Chip segmen hanya memfilter panel RFM (donat, legenda, ringkasan, kartu Champions), seperti desain.
4. **[keputusan saya] Kode layanan**: `topProducts` mengeluarkan kode non-barang (`POST`, `DOT`, `M`, `D`, `C2`, `S`, `B`, `AMAZONFEE`, `BANK CHARGES`, `ADJUST*`, `CRUK`, `GIFT_*`, `DCGS*`) bila `excludeServiceCodes = true` (default). Pada snapshot data 2011-12-09 tidak ada baris `GIFT_*`/`DCGS*` di marts (0 produk, 0 revenue); penyebabnya tidak diselidiki (`NON_PRODUCT_CODES` di `pipeline/clean.py` tidak memuat kode ini), jadi filter ini hanya jaring pengaman. Daftar kode ada di satu tempat (konstanta Go).
5. **[keputusan saya] Peta jujur**: satu warna per negara dari skala log revenue, negara tanpa penjualan putih, tanpa kerlip acak dan tanpa jitter. Pemetaan nama dataset ke atlas: `EIRE`→Ireland, `USA`→United States of America, `RSA`→South Africa, `Channel Islands`, `Unspecified`, `European Community` tanpa poligon (tetap di daftar negara, tidak di peta).
6. **[keputusan saya] Grafik tetap ECharts**, ditema dari token Chakra yang di-resolve saat runtime (bukan SVG tangan seperti prototipe), supaya tooltip, aksesibilitas, dan tes irisan 1 tetap berlaku. Bentuk visual (batang rounded, batang tahun lalu kuning, garis rata-rata putus-putus, batang parsial bergaris putus) mengikuti desain.
7. **[keputusan saya] Bendera** memakai gambar `flagcdn.com` seperti desain, `alt` kosong, disembunyikan bila gagal dimuat. Tidak ada data pengguna dalam permintaan itu. Bila nanti ingin offline penuh, ganti satu komponen.
8. **Delta KPI** (`kpis.yoy`): aturan sama dengan tren (jendela tahun lalu = tanggal − 364 hari, `null` bila jendela tahun lalu tidak sepenuhnya di dalam data; pada titik tren, periode parsial juga bernilai `null`. `kpis.yoy` dihitung atas jendela terpotong walau `kpis.isPartial` bernilai true). Delta null ditampilkan "–", bukan 0%.

## Angka

Revenue total 17.068.582,72 (dari `fact_sales`). Desain menampilkan 18,76M dan tabel RFM Power BI berjumlah 16.276.547,76; keduanya tidak dipakai. Jumlah pelanggan RFM akan sedikit di bawah `kpis.customers` bila ada pelanggan tanpa ID; selisihnya tidak disembunyikan: UI menyebut "pelanggan teridentifikasi".

## Kontrak API (tambahan)

```graphql
enum TimeGrain { ... QUARTER ... }          # QUARTER: kuartal kalender, diimplementasikan

type KpiYoy { revenuePct: Float, ordersPct: Float, customersPct: Float, avgOrderValuePct: Float }
type Kpis { ...yang ada...  yoy: KpiYoy! }   # semua field KpiYoy nullable

type CountryStat { country: String!, revenue: Decimal!, orders: Int!, customers: Int!, sharePct: Float!, yoyPct: Float }
type ProductStat { stockCode: String!, description: String!, units: Int!, revenue: Decimal!, sharePct: Float! }
type RfmSegment { segment: String!, customers: Int!, revenue: Decimal!, revenueSharePct: Float!, revenuePerCustomer: Decimal! }
type RfmSummary { asOf: Date!, segments: [RfmSegment!]!, totalCustomers: Int!, totalRevenue: Decimal! }

type Query { ...
  countrySummary(filter: SalesFilter): [CountryStat!]!      # abaikan filter.countries
  topProducts(filter: SalesFilter, first: Int = 8, excludeServiceCodes: Boolean = true): [ProductStat!]!
  rfmSegments: RfmSummary!
}
```

Aturan yang sudah berlaku tetap: tanpa mutation, batas kompleksitas/kedalaman, role `bi_readonly`, cache 60 detik berdasar run SUCCESS terbaru, pesan error generik.

## Tema Chakra

Satu berkas tema (`web/src/theme/`) membuat sistem lewat `createSystem(defaultConfig, defineConfig({...}))` dengan token mentah (palet, font Instrument Sans, radius, bayangan) dan token semantik bermode terang/gelap: `bg.canvas`, `bg.panel`, `fg.default`, `fg.muted`, `border.subtle`, `accent.solid/subtle/fg`, `delta.up.*`, `delta.down.*`, `partial.*`, `avgline`, `heat.low`/`heat.high`, `map.land`, `ly.from/to`, `bar.from/to/track`, `podium.gold|silver|bronze.*` (`from`, `to`, `icon`, `number`; `shadow` hanya emas), `kpi.icon.1..4.from/to`, `rfm.champions|loyal|new|attention|atRisk|lost`, dan bayangan `shadows.soft` (lihat "Perubahan selama pembangunan"). Tes mengecek tidak ada literal warna di `web/src` di luar berkas tema (grep terhadap `#hex`, `rgb(`, `hsl(`).

## Yang diserahkan ke pembangun

Detail model dbt dan nama kolom, SQL Go, struktur komponen, urutan callout peta, posisi tooltip, dan copy Indonesia tambahan, selama sesuai keputusan di atas.

## Tidak terbukti pada saat penulisan

Skor RFM atas data asli, tampilan peta dengan data asli, dan kecepatan query `countrySummary`/`topProducts` (diukur saat implementasi; batas `statement_timeout` 8 detik).

## Perubahan selama pembangunan

Keputusan yang berubah atau dibuat saat implementasi (sumber: ledger SDD irisan 2):

- **Token peta**: `heat.low` dan `heat.high` menggantikan `heat.1…heat.5`; warna antara diinterpolasi dari dua ujung. Ditambah `map.land`.
- **`ProductStat.sharePct`** = porsi atas revenue **seluruh jendela** (bukan atas 8 produk teratas).
- **`kpis.yoy`**: terisi hanya bila jendela [`ly_date(From)`, `ly_date(To)`] seluruhnya di dalam data dan revenue tahun lalu > 0. Akibatnya tampilan rentang penuh bawaan menampilkan "–" untuk semua delta (bukan 0%).
- **`topProducts`**: `first` di luar 1..50 ditolak dengan kelas error input salah yang sama seperti `ResolveFilter` (bukan di-clamp).
- **Kode layanan**: mart nyata tidak memuat kode layanan pada snapshot ini (0 produk, 0 revenue untuk daftar di Go); penyebab belum diselidiki. `NON_PRODUCT_CODES` di `pipeline/clean.py` memuat tepat: `POST`, `DOT`, `D`, `M`, `S`, `B`, `C2`, `CRUK`, `BANK CHARGES`, `ADJUST`, `ADJUST2`, `AMAZONFEE`, `PADS`, `TEST001`, `TEST002` (tidak ada `GIFT_*`/`DCGS*`). Daftar Go (`api/internal/store/products.go`) adalah filter tampilan: kode persis `POST`, `DOT`, `M`, `D`, `C2`, `S`, `B`, `AMAZONFEE`, `BANK CHARGES`, `CRUK` plus awalan `ADJUST`, `GIFT_`, `DCGS`; daftar Go tidak memuat `PADS`/`TEST001`/`TEST002`. Keputusan 4 di atas tetap berlaku untuk daftar Go; kedua daftar belum diselaraskan.
- **`rfmSegments`** selalu mengembalikan keenam segmen (yang kosong bernilai 0 dan "0.00") dan mengembalikan error bila ada segmen di luar enam yang dikenal (drift).
- **Peta**: setiap poligon negara mendapat minimal satu sel heksagon (negara kecil seperti Irlandia dan Belanda mendapat sel yang di-snap); satu warna per negara, tanpa jitter. Negara tanpa poligon (Unspecified, European Community, Channel Islands, Hong Kong, Singapore, Malta, Bahrain) tercantum di daftar tetapi tidak digambar.
- **Bendera** dimuat dari `flagcdn.com`.
- **Helper variabel CSS**: satu helper, `colorVar` di `web/src/lib/tokenVar.ts`, yang menurunkan nama variabel dari tema; grafik (`chartColorVar` di `useChartColors.ts` diturunkan darinya), peta, dan komponen kartu memakainya.
- **Tipe prop lokal** di komponen meniru tipe GraphQL, dijaga tes kompatibilitas saat kompilasi (`web/src/gql/typeCompat.test.ts`).
- **Wave T, Bandingkan tahun lalu bawaan aktif** (desain pemilik menampilkannya aktif): param URL `yoy` dihilangkan saat aktif, `yoy=0` mematikan, nilai tak dikenal kembali ke aktif. Akibatnya tautan irisan 1 tanpa param, yang dulu berarti mati, kini berarti aktif.
- **Wave T, input tanggal**: bila rentang belum diatur, input menampilkan batas data (store tetap `undefined`); mengubah satu tanggal mengisi yang lain dengan batasnya; pasangan yang sama dengan batas penuh dinormalisasi kembali ke "tanpa rentang"; "Hapus rentang" hanya muncul bila rentang diatur. Perilaku input ini berlaku sebelum pemilih retail; kini filter bar memakai `RetailDatePicker` (tombol pemicu + popover), lihat spec date picker.
- **Wave T, token tema baru**: `kpi.icon.1..4` (`from`/`to`), `podium.*`, `bar.track`, dan `shadows.soft` (nama diverifikasi di `web/src/theme/tokens.ts`).
- **Garis rata-rata tren** menghitung periode parsial ikut dalam rata-rata. Spesifikasi awal tidak mengaturnya; ini perilaku saat ini.
- **Filter bar**: dulu membungkus dua baris pada 1440 px karena lebar input tanggal bawaan. Input kini diganti tombol pemicu pemilih retail; apakah filter bar kini muat satu baris pada 1440 px belum dicek ulang.
- **Baris ketiga Overview**: Ringkasan Segmen selebar halaman dengan enam kartu sebaris, Peta selebar halaman di bawahnya; kartu segmen terbesar disorot dengan border `accent.solid` dan pil "Terbesar" di baris judul kartu. Pada pemeriksaan browser terakhir, dua commit tata letak ini masuk saat pemeriksaan berjalan dan baris ketiga tidak dilalui ulang.
- **Wave S**: peringatan ECharts 6 `grid.containLabel` diperbaiki (`LegacyGridContainLabel` didaftarkan di `web/src/lib/echartsRegistry.ts`) dan tumpang tindih batang diperbaiki (`barCategoryGap`/`barMaxWidth` di `web/src/lib/chart.ts`, bukan lagi `barWidth` tetap).
- `FilterBar` dan `KpiCards` lama dihapus; Overview dirakit dari komponen v4.

## Belum dibuktikan / terbuka

- Tidak ada perbandingan otomatis dengan prototipe pemilik; tangkapan layar hanya dilihat mata.
- Cacat kosmetik yang sengaja dibiarkan: warna Berisiko dan Champions mirip; peta heksagon (negara kecil kecil, garis callout bersilang); di ponsel 390 px callout peta tumpang tindih dan nama podium terpotong.
- Keputusan untuk pemilik: `ntile` pada skor frekuensi RFM memecah pelanggan dengan jumlah order sama ke bucket berbeda berdasar `customer_id` (mis. `orders = 1` jatuh di F1 dan F2). Deterministik dan sesuai spesifikasi, tetapi dua pelanggan berperilaku identik bisa masuk segmen berbeda. Alternatif: `percent_rank` agar nilai sama berbagi bucket.
- Pesan Telegram sungguhan tetap belum terbukti.
- Mode gelap hanya lewat token semantik; tombol pengalih tidak dibangun.
- Usulan lanjutan: preset rentang waktu (mis. "2011", "12 bulan terakhir") agar delta YoY tampil pada pemuatan pertama.
- Offset callout peta disetel tanpa melihat prototipe `hexmap.html`; mungkin perlu penyesuaian visual.
