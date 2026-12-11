// Terjemahan Inggris teks katalog (deskripsi, tujuan, keterbatasan, deskripsi kolom dan aturan) yang berasal dari kontrak ODCS berbahasa Indonesia.
// Kunci = teks Indonesia persis seperti di catalog.ts (dibangkitkan). Ditulis tangan; catalogEn.test.ts gagal bila ada teks baru tanpa terjemahan.
// Nama kolom, nama tabel, kode cek, dan tipe tidak diterjemahkan (identifier).
export const CATALOG_EN: Record<string, string> = {
  "Satu baris per negara pelanggan.":
    "One row per customer country.",
  "Retensi (repeat rate) dan pesanan per pelanggan per negara pelanggan.":
    "Retention (repeat rate) and orders per customer, per customer country.",
  "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Repeat customer = pelanggan dengan orders >= 2 (seluruh periode data). customers dan repeat_customers adalah COUNT per negara pelanggan; repeat_rate_pct dan orders_per_customer adalah rasio dan tidak boleh dijumlahkan atau dirata-rata antar negara tanpa bobot.":
    "Data only 2009-12-01 to 2011-12-09. Customer country = the country of the first transaction (earliest date, then smallest invoice, then country name A-Z); a customer who spans countries is counted in exactly one. Identified customers only (Customer ID present). Repeat customer = a customer with orders >= 2 (over the whole data period). customers and repeat_customers are COUNTs per customer country; repeat_rate_pct and orders_per_customer are ratios and must not be summed or averaged across countries without weighting.",
  "Negara pelanggan (first_country).":
    "Customer country (first_country).",
  "Jumlah pelanggan teridentifikasi di negara tersebut.":
    "Number of identified customers in that country.",
  "Pelanggan dengan orders >= 2.":
    "Customers with orders >= 2.",
  "100 * repeat_customers / customers.":
    "100 * repeat_customers / customers.",
  "SUM(orders) / customers.":
    "SUM(orders) / customers.",
  "0 <= repeat_customers <= customers.":
    "0 <= repeat_customers <= customers.",
  "Satu baris per (country, segment).":
    "One row per (country, segment).",
  "Sebaran segmen RFM per negara pelanggan.":
    "RFM segment distribution per customer country.",
  "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Segmen RFM global (skor ntile dihitung atas semua pelanggan, bukan per negara) lalu dikelompokkan menurut negara pelanggan. customers dan revenue per segmen tidak boleh dibaca sebagai RFM lokal negara.":
    "Data only 2009-12-01 to 2011-12-09. Customer country = the country of the first transaction (earliest date, then smallest invoice, then country name A-Z); a customer who spans countries is counted in exactly one. Identified customers only (Customer ID present). Global RFM segments (ntile scores are computed over all customers, not per country), then grouped by customer country. customers and revenue per segment must not be read as country-local RFM.",
  "Salah satu dari: Champions, New Customers, Loyal Customers, At Risk, Lost, Needs Attention.":
    "One of: Champions, New Customers, Loyal Customers, At Risk, Lost, Needs Attention.",
  "Jumlah pelanggan di segmen dan negara tersebut.":
    "Number of customers in that segment and country.",
  "SUM revenue pelanggan di segmen dan negara tersebut, NUMERIC(14,2).":
    "SUM of revenue of the customers in that segment and country, NUMERIC(14,2).",
  "segment salah satu dari enam nilai yang diizinkan.":
    "segment is one of the six allowed values.",
  "Satu baris per negara.":
    "One row per country.",
  "Ringkasan penjualan per negara.":
    "Sales summary per country.",
  "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.":
    "Data only 2009-12-01 to 2011-12-09; partial periods are flagged in this table. customers is a COUNT DISTINCT per grain and must not be summed across rows.",
  "Kunci surrogate negara (dim_country).":
    "Surrogate key of the country (dim_country).",
  "Nama negara.":
    "Country name.",
  "Jumlah faktur distinct.":
    "Number of distinct invoices.",
  "Pelanggan distinct di negara ini. Non-aditif (satu pelanggan bisa muncul di beberapa negara).":
    "Distinct customers in this country. Non-additive (one customer can appear in several countries).",
  "SUM revenue, NUMERIC(14,2).":
    "SUM of revenue, NUMERIC(14,2).",
  "Tanggal faktur terakhir di negara ini (dasar freshness).":
    "Date of the latest invoice in this country (basis for freshness).",
  "revenue / orders.":
    "revenue / orders.",
  "revenue >= 0.":
    "revenue >= 0.",
  "orders >= 0.":
    "orders >= 0.",
  "customers >= 0.":
    "customers >= 0.",
  "avg_order_value >= 0.":
    "avg_order_value >= 0.",
  "Satu baris per (grain, period_start, country).":
    "One row per (grain, period_start, country).",
  "Pelanggan baru dan returning per periode (bulan/kuartal kalender) dan negara pelanggan.":
    "New and returning customers per period (calendar month/quarter) and customer country.",
  "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Pelanggan baru = first_order jatuh di periode. returning_customers adalah COUNT DISTINCT per (grain, periode, negara) dan tidak boleh dijumlahkan antar baris atau antar grain (returning kuartal bukan jumlah bulan). Periode kalender (bukan kalender retail); periode pertama/terakhir bisa parsial. (periode, negara) tanpa pelanggan baru maupun returning tidak punya baris (baris yang hilang = 0); periode yang hanya punya pelanggan returning tetap punya baris dengan new_customers = 0. \"Unspecified\" adalah negara semu dari sumber, bukan negara nyata.":
    "Data only 2009-12-01 to 2011-12-09. Customer country = the country of the first transaction (earliest date, then smallest invoice, then country name A-Z); a customer who spans countries is counted in exactly one. Identified customers only (Customer ID present). New customer = first_order falls in the period. returning_customers is a COUNT DISTINCT per (grain, period, country) and must not be summed across rows or across grains (a quarter's returning is not the sum of its months). Calendar periods (not the retail calendar); the first and last period may be partial. A (period, country) with neither new nor returning customers has no row (a missing row = 0); a period with only returning customers still has a row with new_customers = 0. \"Unspecified\" is a pseudo-country from the source, not a real country.",
  "Salah satu dari: month, quarter.":
    "One of: month, quarter.",
  "Hari pertama bulan/kuartal kalender.":
    "First day of the calendar month/quarter.",
  "Pelanggan dengan first_order di periode.":
    "Customers whose first_order falls in the period.",
  "COUNT DISTINCT pelanggan dengan pesanan di periode dan first_order sebelum period_start.":
    "COUNT DISTINCT of customers with an order in the period and a first_order before period_start.",
  "grain salah satu dari month, quarter.":
    "grain is one of month, quarter.",
  "new_customers dan returning_customers >= 0.":
    "new_customers and returning_customers >= 0.",
  "Satu baris per (potret, pelanggan) dengan fitur dan label churn.":
    "One row per (snapshot, customer) with features and the churn label.",
  "Fitur potret per (tanggal potret, pelanggan) dan label churn 90 hari untuk melatih model churn.":
    "Snapshot features per (snapshot date, customer) and the 90-day churn label for training the churn model.",
  "Data hanya 2009-12-01 s/d 2011-12-09; potret berlabel hanya yang jendela 90 harinya penuh di dalam data (akhir bulan sampai 2011-08-31), potret skor (2011-12-09) tanpa label. Musiman Natal membuat churn tinggi pada potret sesudah Oktober; pelanggan tanpa Customer ID tidak punya baris.":
    "Data only 2009-12-01 to 2011-12-09; labelled snapshots are only those whose full 90-day window lies inside the data (month ends up to 2011-08-31); the scoring snapshot (2011-12-09) has no label. Christmas seasonality makes churn high in snapshots after October; customers without a Customer ID have no row.",
  "Tanggal potret (fitur memakai order <= tanggal ini).":
    "Snapshot date (features use orders <= this date).",
  "true untuk potret terakhir (diberi skor, tanpa label).":
    "true for the latest snapshot (scored, no label).",
  "ID pelanggan sumber. Tidak boleh masuk pesan alert.":
    "Source customer ID. Must never appear in an alert message.",
  "Hari dari order terakhir sampai potret.":
    "Days from the last order to the snapshot.",
  "Hari dari order pertama sampai potret.":
    "Days from the first order to the snapshot.",
  "Jumlah faktur distinct sampai potret.":
    "Number of distinct invoices up to the snapshot.",
  "Total revenue sampai potret (GBP).":
    "Total revenue up to the snapshot (GBP).",
  "Faktur dalam 90 hari terakhir sebelum potret.":
    "Invoices in the last 90 days before the snapshot.",
  "Revenue dalam 90 hari terakhir sebelum potret.":
    "Revenue in the last 90 days before the snapshot.",
  "Jeda rata-rata antar order; satu order memakai masa kenal.":
    "Average gap between orders; a customer with one order uses their tenure.",
  "true bila tidak ada order dalam 90 hari sesudah potret; null untuk potret skor.":
    "true when there is no order in the 90 days after the snapshot; null for the scoring snapshot.",
  "Recency dan tenure >= 0, orders >= 1.":
    "Recency and tenure >= 0, orders >= 1.",
  "Label null tepat untuk potret skor.":
    "The label is null exactly for the scoring snapshot.",
  "Satu baris per (potret, pelanggan).":
    "One row per (snapshot, customer).",
  "Satu baris per pelanggan teridentifikasi dengan probabilitas churn.":
    "One row per identified customer with a churn probability.",
  "Probabilitas churn 90 hari per pelanggan pada potret terakhir dan pita risikonya.":
    "90-day churn probability per customer at the latest snapshot, and its risk band.",
  "Probabilitas dari regresi logistik atas fitur RFM; bukan kepastian. Metrik uji ada di ops.model_runs. Dua tahun data, jendela label 90 hari dengan sensor kanan, musiman Natal.":
    "Probability from a logistic regression over RFM features; not a certainty. Test metrics are in ops.model_runs. Two years of data, a right-censored 90-day label window, Christmas seasonality.",
  "Tanggal potret yang diberi skor.":
    "The snapshot date that was scored.",
  "Probabilitas tidak ada order dalam 90 hari sesudah potret.":
    "Probability of no order in the 90 days after the snapshot.",
  "LOW (< 0,4), MEDIUM (0,4 sampai < 0,7), HIGH (>= 0,7).":
    "LOW (< 0.4), MEDIUM (0.4 to < 0.7), HIGH (>= 0.7).",
  "run_id yang melatih model (ops.model_runs).":
    "run_id that trained the model (ops.model_runs).",
  "Probabilitas 0..1.":
    "Probability 0..1.",
  "Pita salah satu dari LOW, MEDIUM, HIGH.":
    "Band is one of LOW, MEDIUM, HIGH.",
  "Pita sesuai ambang 0,4 dan 0,7.":
    "Band matches the 0.4 and 0.7 thresholds.",
  "Semua baris pada satu tanggal potret.":
    "All rows share one snapshot date.",
  "Satu baris per klaster dengan ringkasan agregat.":
    "One row per cluster with an aggregate summary.",
  "Ringkasan klaster pelanggan (K-Means atas recency, orders, revenue log-terstandar).":
    "Customer cluster summary (K-Means over standardized log recency, orders and revenue).",
  "Deskriptif, bukan prediksi; k dipilih dengan silhouette tertinggi (3 sampai 6). Potret tunggal 2011-12-09; label klaster dari aturan atas rata-rata, bukan pengetahuan bisnis.":
    "Descriptive, not predictive; k is chosen by the highest silhouette (3 to 6). Single snapshot 2011-12-09; cluster labels come from rules over the means, not from business knowledge.",
  "run_id yang menghitung klaster.":
    "run_id that computed the clusters.",
  "Nomor klaster; 0 = porsi revenue terbesar.":
    "Cluster number; 0 = largest revenue share.",
  "Kunci label: high_value, loyal, at_risk, new, occasional, dormant.":
    "Label key: high_value, loyal, at_risk, new, occasional, dormant.",
  "Jumlah pelanggan di klaster.":
    "Number of customers in the cluster.",
  "Porsi pelanggan (persen).":
    "Share of customers (percent).",
  "Rata-rata recency (hari).":
    "Average recency (days).",
  "Rata-rata jumlah faktur.":
    "Average number of invoices.",
  "Rata-rata revenue per pelanggan (GBP).":
    "Average revenue per customer (GBP).",
  "Porsi revenue klaster (persen).":
    "Cluster revenue share (percent).",
  "Porsi pelanggan dan revenue masing-masing berjumlah 100 (toleransi pembulatan 0,5).":
    "The customer and revenue shares each sum to 100 (rounding tolerance 0.5).",
  "Jumlah pelanggan klaster = jumlah pelanggan di customer_summary.":
    "Cluster customer total = customer total in customer_summary.",
  "Label salah satu dari enam kunci.":
    "Label is one of the six keys.",
  "Satu baris per pelanggan teridentifikasi.":
    "One row per identified customer.",
  "Negara pelanggan (negara transaksi pertama) per pelanggan teridentifikasi.":
    "Customer country (country of the first transaction) per identified customer.",
  "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). \"Unspecified\" adalah negara semu dari sumber, bukan negara nyata.":
    "Data only 2009-12-01 to 2011-12-09. Customer country = the country of the first transaction (earliest date, then smallest invoice, then country name A-Z); a customer who spans countries is counted in exactly one. Identified customers only (Customer ID present). \"Unspecified\" is a pseudo-country from the source, not a real country.",
  "Kunci surrogate pelanggan (dim_customer).":
    "Surrogate key of the customer (dim_customer).",
  "ID pelanggan sumber. Tidak boleh masuk pesan alert atau keluaran tool.":
    "Source customer ID. Must never appear in an alert message or tool output.",
  "Tanggal faktur pertama pelanggan.":
    "Date of the customer's first invoice.",
  "Negara transaksi pertama (negara pelanggan).":
    "Country of the first transaction (customer country).",
  "customer_key unik.":
    "customer_key is unique.",
  "Satu baris per pelanggan teridentifikasi dengan skor R/F/M dan segmen.":
    "One row per identified customer with R/F/M scores and segment.",
  "Segmentasi RFM per pelanggan teridentifikasi (skor ntile 1-5 dan segmen).":
    "RFM segmentation per identified customer (ntile scores 1-5 and segment).",
  "Data hanya 2009-12-01 s/d 2011-12-09. Tanggal acuan recency = hari terakhir fact_sales (2011-12-09), bukan hari ini. Pelanggan tanpa Customer ID tidak punya baris. RFM statis atas seluruh data.":
    "Data only 2009-12-01 to 2011-12-09. The recency reference date = the last day of fact_sales (2011-12-09), not today. Customers without a Customer ID have no row. Static RFM over all data.",
  "Tanggal faktur terakhir.":
    "Date of the latest invoice.",
  "Jumlah faktur distinct (frequency).":
    "Number of distinct invoices (frequency).",
  "SUM revenue, NUMERIC(14,2) (monetary).":
    "SUM of revenue, NUMERIC(14,2) (monetary).",
  "Hari dari last_order sampai tanggal acuan (hari terakhir fact_sales).":
    "Days from last_order to the reference date (last day of fact_sales).",
  "ntile(5) recency, 5 = terbaru.":
    "ntile(5) of recency, 5 = most recent.",
  "ntile(5) frequency, 5 = terbanyak.":
    "ntile(5) of frequency, 5 = most frequent.",
  "ntile(5) monetary, 5 = terbesar.":
    "ntile(5) of monetary, 5 = highest.",
  "recency_days >= 0.":
    "recency_days >= 0.",
  "Skor R, F, M bernilai 1 sampai 5.":
    "The R, F, M scores are between 1 and 5.",
  "Satu baris per pelanggan.":
    "One row per customer.",
  "Ringkasan per pelanggan, basis analisis RFM.":
    "Per-customer summary, the basis of the RFM analysis.",
  "Tanggal faktur pertama.":
    "Date of the first invoice.",
  "Satu baris per tanggal yang punya transaksi.":
    "One row per date that has transactions.",
  "Penjualan harian dengan atribut fiscal year dan retail calendar.":
    "Daily sales with fiscal year and retail calendar attributes.",
  "Tanggal transaksi.":
    "Transaction date.",
  "Tahun fiscal (prefix fiscal_*, dari dim_date).":
    "Fiscal year (fiscal_* prefix, from dim_date).",
  "Kuartal fiscal 1-4.":
    "Fiscal quarter 1-4.",
  "Tahun retail NRF 4-5-4 (prefix retail_*).":
    "NRF 4-5-4 retail year (retail_* prefix).",
  "Periode retail 1-12.":
    "Retail period 1-12.",
  "Minggu retail 1-52/53.":
    "Retail week 1-52/53.",
  "Jumlah unit (SUM quantity).":
    "Number of units (SUM of quantity).",
  "SUM revenue, NUMERIC(14,2), tidak negatif.":
    "SUM of revenue, NUMERIC(14,2), non-negative.",
  "Pelanggan distinct (COUNT DISTINCT customer_key) pada grain ini. Non-aditif, jangan dijumlahkan.":
    "Distinct customers (COUNT DISTINCT customer_key) at this grain. Non-additive, do not sum.",
  "units >= 0.":
    "units >= 0.",
  "Satu baris per tanggal kalender.":
    "One row per calendar date.",
  "Dimensi retail calendar NRF (minggu mulai Minggu, pola 4-5-4 configurable), satu baris per tanggal.":
    "NRF retail calendar dimension (weeks start on Sunday, configurable 4-5-4 pattern), one row per date.",
  "Mencakup tahun retail utuh yang memuat rentang data 2009-12-01 s/d 2011-12-09; periode dan tahun yang tidak tercakup penuh ditandai is_partial dan is_partial_retail_year.":
    "Covers the complete retail years that contain the data range 2009-12-01 to 2011-12-09; periods and years that are not fully covered are flagged is_partial and is_partial_retail_year.",
  "Tanggal; satu baris per tanggal.":
    "Date; one row per date.",
  "Tahun retail, diberi nama tahun saat dimulai.":
    "Retail year, named after the year in which it starts.",
  "Kuartal retail 1-4.":
    "Retail quarter 1-4.",
  "Periode retail 1-12 (periode 1 = Februari).":
    "Retail period 1-12 (period 1 = February).",
  "Minggu ke-n dalam tahun retail (1-52/53).":
    "Week n within the retail year (1-52/53).",
  "Minggu ke-n dalam periode.":
    "Week n within the period.",
  "Jumlah minggu periode: 4 atau 5, periode 12 bertambah satu pada tahun 53 minggu.":
    "Number of weeks in the period: 4 or 5; period 12 gains one in a 53-week year.",
  "52 atau 53.":
    "52 or 53.",
  "true bila tahun retail berisi 53 minggu.":
    "true when the retail year has 53 weeks.",
  "Hari pertama tahun retail.":
    "First day of the retail year.",
  "Hari terakhir tahun retail.":
    "Last day of the retail year.",
  "Hari pertama (Minggu) minggu retail.":
    "First day (Sunday) of the retail week.",
  "Hari terakhir minggu retail.":
    "Last day of the retail week.",
  "Tanggal pembanding tahun lalu = date_key - 364.":
    "Same date last year = date_key - 364.",
  "true bila periode retail tidak tercakup penuh oleh data.":
    "true when the retail period is not fully covered by the data.",
  "true bila tahun retail tidak tercakup penuh oleh data.":
    "true when the retail year is not fully covered by the data.",
  "Aturan 52/53 minggu: tiap tahun retail 52 atau 53 minggu.":
    "52/53-week rule: every retail year has 52 or 53 weeks.",
  "Panjang tahun retail dalam hari = weeks_in_year * 7 (364 atau 371).":
    "Retail year length in days = weeks_in_year * 7 (364 or 371).",
  "Penanda is_53_week_year konsisten dengan weeks_in_year.":
    "The is_53_week_year flag is consistent with weeks_in_year.",
  "retail_week berada di 1..weeks_in_year.":
    "retail_week lies in 1..weeks_in_year.",
  "Satu baris = satu baris faktur valid.":
    "One row = one valid invoice line.",
  "Fakta penjualan, satu baris per baris faktur, bagian tengah star schema.":
    "Sales fact, one row per invoice line, the centre of the star schema.",
  "Data hanya 2009-12-01 s/d 2011-12-09 (Desember 2011 parsial). Hanya baris valid; baris batal, tanpa pelanggan, duplikat dan kode non-produk ada di zona quarantine.":
    "Data only 2009-12-01 to 2011-12-09 (December 2011 is partial). Valid rows only; cancelled rows, rows without a customer, duplicates and non-product codes are in the quarantine zone.",
  "Surrogate key deterministik (md5 delapan kolom sumber + urutan dalam grup identik).":
    "Deterministic surrogate key (md5 of eight source columns + position within an identical group).",
  "Tanggal faktur; FK ke dim_date dan dim_retail_calendar.":
    "Invoice date; FK to dim_date and dim_retail_calendar.",
  "FK ke dim_product.":
    "FK to dim_product.",
  "FK ke dim_customer.":
    "FK to dim_customer.",
  "FK ke dim_country.":
    "FK to dim_country.",
  "Jumlah unit, selalu positif.":
    "Number of units, always positive.",
  "quantity * price, NUMERIC(14,2), tidak negatif.":
    "quantity * price, NUMERIC(14,2), non-negative.",
  "Nomor faktur.":
    "Invoice number.",
  "Waktu faktur, tanpa zona waktu.":
    "Invoice time, without a time zone.",
  "Bulan faktur 'YYYY-MM', kunci partisi delete+insert.":
    "Invoice month 'YYYY-MM', the delete+insert partition key.",
  "FK date_key ke dim_date.":
    "FK date_key to dim_date.",
  "FK product_key ke dim_product.":
    "FK product_key to dim_product.",
  "FK customer_key ke dim_customer.":
    "FK customer_key to dim_customer.",
  "FK country_key ke dim_country.":
    "FK country_key to dim_country.",
  "Satu baris per bulan kalender yang punya transaksi.":
    "One row per calendar month that has transactions.",
  "Penjualan bulanan; bulan yang tidak tercakup penuh oleh data ditandai.":
    "Monthly sales; months not fully covered by the data are flagged.",
  "Tahun kalender.":
    "Calendar year.",
  "Bulan kalender 1-12.":
    "Calendar month 1-12.",
  "Tanggal pertama bulan.":
    "First date of the month.",
  "Tahun fiscal (fiscal_*) untuk tanggal pertama bulan.":
    "Fiscal year (fiscal_*) for the first date of the month.",
  "Bulan fiscal 1-12.":
    "Fiscal month 1-12.",
  "true bila bulan tidak tercakup penuh oleh rentang data (2009-12-01 s/d 2011-12-09); Desember 2011 parsial.":
    "true when the month is not fully covered by the data range (2009-12-01 to 2011-12-09); December 2011 is partial.",
  "Bulan di antara 2010-01 dan 2011-11 tercakup penuh, tidak boleh ditandai parsial.":
    "Months between 2010-01 and 2011-11 are fully covered and must not be flagged partial.",
  "Satu baris per (retail_year, retail_period, stock_code). Peringkat 1 = revenue tertinggi dalam periode.":
    "One row per (retail_year, retail_period, stock_code). Rank 1 = highest revenue in the period.",
  "Produk terlaris per periode retail, diberi peringkat berdasarkan revenue.":
    "Best-selling products per retail period, ranked by revenue.",
  "Tahun retail (retail_*).":
    "Retail year (retail_*).",
  "Tanggal terakhir periode retail (dasar freshness).":
    "Last date of the retail period (basis for freshness).",
  "Kode produk (UPPER(TRIM)).":
    "Product code (UPPER(TRIM)).",
  "Deskripsi produk terbaru.":
    "Latest product description.",
  "SUM quantity produk dalam periode.":
    "SUM of the product's quantity in the period.",
  "SUM revenue produk dalam periode.":
    "SUM of the product's revenue in the period.",
  "Peringkat revenue dalam (retail_year, retail_period), 1 = tertinggi; seri dipecah deterministik oleh stock_code.":
    "Revenue rank within (retail_year, retail_period), 1 = highest; ties are broken deterministically by stock_code.",
  "units_sold >= 0.":
    "units_sold >= 0.",
  "rank >= 1.":
    "rank >= 1.",
  "Satu baris per (year_type, year).":
    "One row per (year_type, year).",
  "Penjualan tahunan untuk tiga jenis tahun (calendar, fiscal, retail); periode parsial ditandai.":
    "Annual sales for three kinds of year (calendar, fiscal, retail); partial periods are flagged.",
  "calendar | fiscal | retail.":
    "calendar | fiscal | retail.",
  "Tahun menurut year_type (fiscal: tahun saat FY berakhir; retail: tahun saat dimulai).":
    "Year according to year_type (fiscal: the year in which the FY ends; retail: the year in which it starts).",
  "Awal periode tahun.":
    "Start of the year's period.",
  "Akhir periode tahun.":
    "End of the year's period.",
  "true bila tahun tidak tercakup penuh oleh rentang data.":
    "true when the year is not fully covered by the data range.",
  "year_type hanya calendar, fiscal, atau retail.":
    "year_type is only calendar, fiscal, or retail.",
  "Satu baris = satu baris faktur valid. Unik pada gabungan seluruh kolom sumber.":
    "One row = one valid invoice line. Unique over the combination of all source columns.",
  "Baris penjualan ritel online yang sudah bersih, siap dimuat ke Postgres dan dimodelkan dbt.":
    "Cleaned online retail sales rows, ready to load into Postgres and model with dbt.",
  "Data hanya 2009-12-01 s/d 2011-12-09 (Desember 2011 parsial). Baris batal, qty/harga tidak positif, tanpa Customer ID, duplikat, dan kode non-produk sudah dipindahkan ke zona quarantine.":
    "Data only 2009-12-01 to 2011-12-09 (December 2011 is partial). Cancelled rows, non-positive qty/price, rows without a Customer ID, duplicates and non-product codes have been moved to the quarantine zone.",
  "Nomor faktur (tanpa awalan C karena faktur batal ditolak).":
    "Invoice number (no C prefix because cancelled invoices are rejected).",
  "Kode produk, sudah UPPER(TRIM).":
    "Product code, already UPPER(TRIM).",
  "Deskripsi produk, boleh kosong di sumber.":
    "Product description, may be empty in the source.",
  "Harga satuan, NUMERIC(10,2), selalu positif.":
    "Unit price, NUMERIC(10,2), always positive.",
  "ID pelanggan, tidak pernah null di zona silver.":
    "Customer ID, never null in the silver zone.",
  "Negara pelanggan.":
    "Customer country.",
  "Bulan faktur 'YYYY-MM', kunci partisi dan kunci DELETE+INSERT.":
    "Invoice month 'YYYY-MM', the partition key and the DELETE+INSERT key.",
  "Zona silver tidak boleh kosong.":
    "The silver zone must not be empty.",
  "Unik per baris. Kunci yang dipakai adalah seluruh 8 kolom sumber, sama dengan definisi dedup di clean; (invoice, stock_code) saja tidak unik di data nyata karena satu faktur bisa memuat produk yang sama di beberapa baris dengan harga/jumlah berbeda.":
    "Unique per row. The key used is all 8 source columns, the same as the dedup definition in clean; (invoice, stock_code) alone is not unique in the real data because one invoice can hold the same product on several rows with different price/quantity.",
  "invoice_ts harus dalam cakupan data 2009-12-01 00:00:00 s/d 2011-12-09 23:59:59.":
    "invoice_ts must fall inside the data range 2009-12-01 00:00:00 to 2011-12-09 23:59:59.",
  "Satu baris per customer_id.":
    "One row per customer_id.",
  "Satu baris per stock_code (kunci alami); deskripsi terbaru dipilih deterministik.":
    "One row per stock_code (natural key); the latest description is chosen deterministically.",
  "Satu baris per (tahun retail, minggu retail, product_a, product_b) dengan product_a < product_b.":
    "One row per (retail year, retail week, product_a, product_b) with product_a < product_b.",
  "Jumlah faktur distinct yang memuat dua produk sekaligus per minggu retail; basis pasangan produk (support, confidence, lift).":
    "Distinct invoices containing two products together, per retail week; basis for product pairs (support, confidence, lift).",
  "Data hanya 2009-12-01 s/d 2011-12-09. Hanya pasangan antar N produk teratas (lihat basket_product_weekly). Tiap pasangan disimpan satu arah (product_a < product_b secara leksikografis). Support, confidence, dan lift dihitung saat dibaca, tidak disimpan.":
    "Data only 2009-12-01 to 2011-12-09. Only pairs among the top N products (see basket_product_weekly). Each pair is stored in one direction (product_a < product_b lexicographically). Support, confidence, and lift are computed at read time, not stored.",
  "Tahun retail NRF.":
    "NRF retail year.",
  "Nomor minggu dalam tahun retail (1-53).":
    "Week number within the retail year (1-53).",
  "Kunci produk pertama (product_key lebih kecil secara leksikografis).":
    "Key of the first product (the lexicographically smaller product_key).",
  "Kunci produk kedua (product_key lebih besar).":
    "Key of the second product (the larger product_key).",
  "Faktur distinct yang memuat kedua produk pada minggu itu.":
    "Distinct invoices containing both products in that week.",
  "pair_orders >= 1.":
    "pair_orders >= 1.",
  "Tiap pasangan satu arah: product_a < product_b.":
    "Each pair has one direction: product_a < product_b.",
  "retail_week bernilai 1 sampai 53.":
    "retail_week is between 1 and 53.",
  "(retail_year, retail_week, product_a, product_b) unik.":
    "(retail_year, retail_week, product_a, product_b) is unique.",
  "Satu baris per (tahun retail, minggu retail, produk) untuk N produk teratas.":
    "One row per (retail year, retail week, product) for the top N products.",
  "Jumlah faktur distinct per (minggu retail, produk) untuk produk teratas; basis analisis keranjang belanja.":
    "Distinct invoices per (retail week, product) for top products; basis for market basket analysis.",
  "Data hanya 2009-12-01 s/d 2011-12-09. Hanya N produk teratas (var dbt basket_top_products, default 300; peringkat = jumlah faktur distinct seluruh data), bukan semua produk.":
    "Data only 2009-12-01 to 2011-12-09. Only the top N products (dbt var basket_top_products, default 300; rank = distinct invoices over all data), not every product.",
  "Kunci surrogate produk (dim_product).":
    "Surrogate key of the product (dim_product).",
  "Faktur distinct yang memuat produk itu pada minggu itu.":
    "Distinct invoices containing that product in that week.",
  "orders >= 1.":
    "orders >= 1.",
  "(retail_year, retail_week, product_key) unik.":
    "(retail_year, retail_week, product_key) is unique.",
  "Setiap product_key ada di dim_product.":
    "Every product_key exists in dim_product.",
  "Satu baris per (snapshot_date, customer_key) untuk pelanggan yang sudah punya order pada tanggal potret.":
    "One row per (snapshot_date, customer_key) for customers who already have an order on the snapshot date.",
  "Potret segmentasi RFM per akhir kuartal retail, satu baris per (potret, pelanggan).":
    "RFM segmentation snapshot at the end of each retail quarter, one row per (snapshot, customer).",
  "Data hanya 2009-12-01 s/d 2011-12-09. Aturan skor dan segmen identik dengan customer_rfm, tetapi tanggal acuan = tanggal potret dan hanya order sampai potret yang dihitung. Pelanggan tanpa Customer ID tidak punya baris. Kuartal berjalan memakai tanggal data terakhir sebagai potret.":
    "Data only 2009-12-01 to 2011-12-09. Score and segment rules are identical to customer_rfm, but the reference date = the snapshot date and only orders up to the snapshot count. Customers without a Customer ID have no row. The current quarter uses the last data date as its snapshot.",
  "Tanggal potret (akhir kuartal retail, atau tanggal data terakhir untuk kuartal berjalan).":
    "Snapshot date (end of the retail quarter, or the last data date for the current quarter).",
  "Tahun retail NRF dari kuartal potret.":
    "NRF retail year of the snapshot quarter.",
  "Kuartal retail (1-4).":
    "Retail quarter (1-4).",
  "Jumlah faktur distinct sampai tanggal potret (frequency).":
    "Distinct invoices up to the snapshot date (frequency).",
  "SUM revenue sampai tanggal potret, NUMERIC(14,2) (monetary).":
    "SUM of revenue up to the snapshot date, NUMERIC(14,2) (monetary).",
  "Hari dari order terakhir sampai tanggal potret.":
    "Days from the last order to the snapshot date.",
  "ntile(5) recency per potret, 5 = terbaru.":
    "ntile(5) of recency per snapshot, 5 = most recent.",
  "ntile(5) frequency per potret, 5 = terbanyak.":
    "ntile(5) of frequency per snapshot, 5 = most frequent.",
  "ntile(5) monetary per potret, 5 = terbesar.":
    "ntile(5) of monetary value per snapshot, 5 = largest.",
  "retail_quarter bernilai 1 sampai 4.":
    "retail_quarter is between 1 and 4.",
  "(snapshot_date, customer_key) unik.":
    "(snapshot_date, customer_key) is unique.",
  "Dimensi negara, satu baris per negara, dengan benua.":
    "Country dimension, one row per country, with continent.",
  "Benua dari seed country_continent; negara tanpa pemetaan bernilai 'Unspecified'. Hanya negara yang muncul di data (2009-12-01 s/d 2011-12-09).":
    "Continent comes from the country_continent seed; a country without a mapping is 'Unspecified'. Only countries that appear in the data (2009-12-01 to 2011-12-09).",
  "Kunci surrogate negara (hash dari country).":
    "Surrogate key of the country (hash of country).",
  "Nama negara sumber.":
    "Source country name.",
  "Benua dari seed country_continent; 'Unspecified' bila negara tidak terpetakan.":
    "Continent from the country_continent seed; 'Unspecified' if the country is not mapped.",
  "country_key unik.":
    "country_key is unique.",
  "country unik.":
    "country is unique.",
  "Dimensi pelanggan teridentifikasi, satu baris per customer_id.":
    "Identified-customer dimension, one row per customer_id.",
  "Pelanggan tanpa Customer ID tidak punya baris. customer_id tidak boleh masuk pesan alert.":
    "Customers without a Customer ID have no row. customer_id must not appear in alert messages.",
  "Kunci surrogate pelanggan (hash dari customer_id).":
    "Surrogate key of the customer (hash of customer_id).",
  "customer_id unik.":
    "customer_id is unique.",
  "Dimensi tanggal kalender dan fiscal year (fiscal_*), satu baris per tanggal.":
    "Calendar and fiscal-year (fiscal_*) date dimension, one row per date.",
  "Mencakup fiscal year utuh yang memuat rentang data (2009-04-01 s/d 2012-03-31 pada konfigurasi default awal FY 1 April); FY yang tidak tercakup penuh ditandai is_partial_fiscal_year. FY diberi nama tahun saat berakhir.":
    "Covers whole fiscal years that contain the data range (2009-04-01 to 2012-03-31 with the default FY start of 1 April); fiscal years not fully covered are flagged is_partial_fiscal_year. A FY is named after the year it ends.",
  "Tanggal kalender.":
    "Calendar date.",
  "Kuartal kalender (1-4).":
    "Calendar quarter (1-4).",
  "Bulan kalender (1-12).":
    "Calendar month (1-12).",
  "Nama bulan kalender.":
    "Calendar month name.",
  "Tanggal dalam bulan.":
    "Day of the month.",
  "ISO: 1 = Senin, 7 = Minggu.":
    "ISO: 1 = Monday, 7 = Sunday.",
  "Nama hari.":
    "Day name.",
  "True bila Sabtu atau Minggu.":
    "True on Saturday or Sunday.",
  "Nama FY = tahun saat FY berakhir (default FY2011 = 2010-04-01 s/d 2011-03-31).":
    "FY name = the year in which the FY ends (default FY2011 = 2010-04-01 to 2011-03-31).",
  "Kuartal fiscal (1-4).":
    "Fiscal quarter (1-4).",
  "Bulan fiscal (1-12).":
    "Fiscal month (1-12).",
  "Tanggal awal fiscal year.":
    "Fiscal year start date.",
  "Tanggal akhir fiscal year.":
    "Fiscal year end date.",
  "True bila fiscal year tidak tercakup penuh oleh rentang data.":
    "True if the fiscal year is not fully covered by the data range.",
  "date_key unik.":
    "date_key is unique.",
  "calendar_quarter bernilai 1 sampai 4.":
    "calendar_quarter is between 1 and 4.",
  "calendar_month bernilai 1 sampai 12.":
    "calendar_month is between 1 and 12.",
  "day_of_week ISO 1 (Senin) sampai 7 (Minggu).":
    "day_of_week is ISO 1 (Monday) to 7 (Sunday).",
  "Setiap tanggal berada di dalam fiscal year-nya.":
    "Every date falls within its fiscal year.",
  "fiscal_year = tahun saat FY berakhir.":
    "fiscal_year = the year in which the FY ends.",
  "Dimensi produk, satu baris per stock_code.":
    "Product dimension, one row per stock_code.",
  "Deskripsi = yang terbaru per stock_code (seri dipecah deterministik lewat description); riwayat deskripsi tidak disimpan. StockCode sudah dinormalisasi UPPER(TRIM(...)).":
    "Description = the latest per stock_code (ties broken deterministically by description); description history is not kept. StockCode is already normalized with UPPER(TRIM(...)).",
  "Kunci surrogate produk (hash dari stock_code).":
    "Surrogate key of the product (hash of stock_code).",
  "Kode produk ternormalisasi (UPPER(TRIM)).":
    "Normalized product code (UPPER(TRIM)).",
  "Deskripsi produk terbaru untuk stock_code itu.":
    "Latest product description for that stock_code.",
  "product_key unik.":
    "product_key is unique.",
  "stock_code unik.":
    "stock_code is unique.",
  "Satu baris per (tahun retail, minggu retail) yang beririsan dengan rentang data.":
    "One row per (retail year, retail week) that overlaps the data range.",
  "Revenue dan jumlah pesanan per minggu retail, termasuk minggu tanpa penjualan (revenue 0).":
    "Revenue and order count per retail week, including weeks with no sales (revenue 0).",
  "Data hanya 2009-12-01 s/d 2011-12-09. Minggu yang melewati batas data (awal atau akhir) ditandai is_partial_week. Minggu tanpa penjualan tetap muncul dengan revenue 0 (jeda libur nyata).":
    "Data only 2009-12-01 to 2011-12-09. Weeks that cross the data boundary (start or end) are flagged is_partial_week. Weeks without sales still appear with revenue 0 (a real holiday gap).",
  "Tahun retail NRF (retail_*, bukan fiscal).":
    "NRF retail year (retail_*, not fiscal).",
  "Tanggal awal minggu retail (Minggu).":
    "Retail week start date (Sunday).",
  "Tanggal akhir minggu retail (Sabtu).":
    "Retail week end date (Saturday).",
  "SUM revenue minggu itu, NUMERIC(14,2); 0 bila tanpa penjualan.":
    "SUM of revenue for that week, NUMERIC(14,2); 0 if no sales.",
  "Jumlah faktur distinct pada minggu itu.":
    "Distinct invoices in that week.",
  "True bila minggu melewati batas data (awal atau akhir).":
    "True if the week crosses the data boundary (start or end).",
  "revenue dan orders >= 0.":
    "revenue and orders >= 0.",
  "week_end tidak lebih awal dari week_start.":
    "week_end is not earlier than week_start.",
  "(retail_year, retail_week) unik.":
    "(retail_year, retail_week) is unique.",
  "Satu baris = satu baris data CSV bronze, unik pada (ingest_date, source_row_number).":
    "One row = one data row of the bronze CSV, unique on (ingest_date, source_row_number).",
  "Tier bronze di Postgres: setiap baris CSV sumber UCI Online Retail II apa adanya, untuk penelusuran SQL dan rekonsiliasi bronze = silver + quarantine.":
    "The bronze tier in Postgres: every row of the UCI Online Retail II source CSV as-is, for SQL tracing and the bronze = silver + quarantine reconciliation.",
  "Nilai mentah: bisa kosong, berspasi, atau tidak terparse. Tidak boleh diubah sesudah dimuat; ingest_date yang sama dengan hash berbeda ditolak.":
    "Raw values: they can be empty, padded with spaces, or unparseable. Never modified after loading; the same ingest_date with a different hash is refused.",
  "Invoice sumber apa adanya.":
    "Source Invoice as-is.",
  "StockCode sumber apa adanya (belum dinormalisasi).":
    "Source StockCode as-is (not normalised yet).",
  "Description sumber apa adanya.":
    "Source Description as-is.",
  "Quantity sumber sebagai teks.":
    "Source Quantity as text.",
  "InvoiceDate sumber sebagai teks.":
    "Source InvoiceDate as text.",
  "Price sumber sebagai teks.":
    "Source Price as text.",
  "Customer ID sumber sebagai teks; boleh kosong. Tidak boleh masuk pesan alert.":
    "Source Customer ID as text; may be empty. Must never appear in alert messages.",
  "Country sumber apa adanya.":
    "Source Country as-is.",
  "Tanggal ingest (partisi bronze/ingest_date=...).":
    "Ingest date (the bronze/ingest_date=... partition).",
  "Nomor baris data di CSV (mulai 1, tanpa header).":
    "Data row number in the CSV (starting at 1, header excluded).",
  "SHA-256 berkas CSV bronze asal baris ini.":
    "SHA-256 of the bronze CSV file this row came from.",
  "Tidak ada baris sumber ganda per ingest_date.":
    "No duplicate source rows per ingest_date.",
  "Satu ingest_date hanya berasal dari satu berkas (satu SHA-256).":
    "Each ingest_date comes from exactly one file (one SHA-256).",
  "source_sha256 berupa 64 karakter hex.":
    "source_sha256 is 64 hex characters.",
  "Satu baris = satu baris sumber yang ditolak; tepat satu reject_reason (alasan pertama yang cocok).":
    "One row = one rejected source row; exactly one reject_reason (the first rule that matched).",
  "Baris sumber yang ditolak tahap clean beserta satu alasan penolakan, agar bisa diperiksa dengan SQL.":
    "Source rows rejected by the clean stage, each with one rejection reason, so they can be inspected with SQL.",
  "Nilai disimpan apa adanya seperti di bronze (teks), karena sebagian baris justru ditolak sebab tidak terparse. partition_month 0000-00 untuk tanggal yang tidak terbaca.":
    "Values are stored as-is, as in bronze (text), because some rows are rejected precisely because they cannot be parsed. partition_month is 0000-00 for dates that cannot be read.",
  "StockCode sumber apa adanya.":
    "Source StockCode as-is.",
  "Alasan penolakan pertama yang cocok.":
    "The first rejection rule that matched.",
  "Bulan partisi YYYY-MM dari InvoiceDate.":
    "Partition month YYYY-MM from InvoiceDate.",
  "Setiap baris punya satu alasan dari daftar aturan clean.":
    "Every row has one reason from the list of clean rules.",
  "partition_month berbentuk YYYY-MM (0000-00 bila tanggal tidak terbaca).":
    "partition_month has the form YYYY-MM (0000-00 when the date cannot be read).",
}

/** Teks katalog menurut bahasa; id memakai teks kontrak apa adanya, en memakai terjemahan (jatuh ke teks asli bila belum ada). */
export function trCatalog(text: string, lang: string): string {
  return lang === 'en' ? (CATALOG_EN[text] ?? text) : text
}
