// DIBANGKITKAN oleh web/scripts/gen-catalog.mjs dari contracts/*.odcs.yaml dan dbt/models/gold/schema.yml (make catalog-gen). Jangan diedit tangan.
export interface CatalogColumn { name: string; logicalType: string; physicalType: string; description: string; required: boolean; unique: boolean; primaryKey: boolean }
export interface CatalogRule { name: string; type: string; description: string; check: string }
export interface CatalogTable {
  name: string
  layer: 'bronze' | 'silver' | 'gold'
  version: string
  status: string
  description: string
  purpose: string
  limitations: string
  contract: string
  columns: CatalogColumn[]
  quality: CatalogRule[]
}
export interface UncontractedGold { name: string; description: string }

export const CATALOG_TABLES: CatalogTable[] = [
  {
    "name": "sales_raw",
    "layer": "bronze",
    "version": "1.0.0",
    "status": "active",
    "description": "Satu baris = satu baris data CSV bronze, unik pada (ingest_date, source_row_number).",
    "purpose": "Tier bronze di Postgres: setiap baris CSV sumber UCI Online Retail II apa adanya, untuk penelusuran SQL dan rekonsiliasi bronze = silver + quarantine.",
    "limitations": "Nilai mentah: bisa kosong, berspasi, atau tidak terparse. Tidak boleh diubah sesudah dimuat; ingest_date yang sama dengan hash berbeda ditolak.",
    "columns": [
      {
        "name": "invoice",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Invoice sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "stock_code",
        "logicalType": "string",
        "physicalType": "text",
        "description": "StockCode sumber apa adanya (belum dinormalisasi).",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "description",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Description sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "quantity",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Quantity sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_date",
        "logicalType": "string",
        "physicalType": "text",
        "description": "InvoiceDate sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "price",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Price sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_id",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Customer ID sumber sebagai teks; boleh kosong. Tidak boleh masuk pesan alert.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Country sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "ingest_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal ingest (partisi bronze/ingest_date=...).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "source_row_number",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nomor baris data di CSV (mulai 1, tanpa header).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "source_sha256",
        "logicalType": "string",
        "physicalType": "text",
        "description": "SHA-256 berkas CSV bronze asal baris ini.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "source_row_unique",
        "type": "sql",
        "description": "Tidak ada baris sumber ganda per ingest_date.",
        "check": "mustBe 0"
      },
      {
        "name": "one_hash_per_ingest_date",
        "type": "sql",
        "description": "Satu ingest_date hanya berasal dari satu berkas (satu SHA-256).",
        "check": "mustBe 0"
      },
      {
        "name": "sha256_format",
        "type": "sql",
        "description": "source_sha256 berupa 64 karakter hex.",
        "check": "mustBe 0"
      }
    ],
    "contract": "bronze_sales_raw.odcs.yaml"
  },
  {
    "name": "basket_pair_weekly",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (tahun retail, minggu retail, product_a, product_b) dengan product_a < product_b.",
    "purpose": "Jumlah faktur distinct yang memuat dua produk sekaligus per minggu retail; basis pasangan produk (support, confidence, lift).",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Hanya pasangan antar N produk teratas (lihat basket_product_weekly). Tiap pasangan disimpan satu arah (product_a < product_b secara leksikografis). Support, confidence, dan lift dihitung saat dibaca, tidak disimpan.",
    "columns": [
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail NRF.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "retail_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nomor minggu dalam tahun retail (1-53).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "product_a",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci produk pertama (product_key lebih kecil secara leksikografis).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "product_b",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci produk kedua (product_key lebih besar).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "pair_orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Faktur distinct yang memuat kedua produk pada minggu itu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "pair_orders_positive",
        "type": "sql",
        "description": "pair_orders >= 1.",
        "check": "mustBe 0"
      },
      {
        "name": "pair_ordered",
        "type": "sql",
        "description": "Tiap pasangan satu arah: product_a < product_b.",
        "check": "mustBe 0"
      },
      {
        "name": "retail_week_in_range",
        "type": "sql",
        "description": "retail_week bernilai 1 sampai 53.",
        "check": "mustBe 0"
      },
      {
        "name": "unique_pair_week",
        "type": "sql",
        "description": "(retail_year, retail_week, product_a, product_b) unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_basket_pair_weekly.odcs.yaml"
  },
  {
    "name": "basket_product_weekly",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (tahun retail, minggu retail, produk) untuk N produk teratas.",
    "purpose": "Jumlah faktur distinct per (minggu retail, produk) untuk produk teratas; basis analisis keranjang belanja.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Hanya N produk teratas (var dbt basket_top_products, default 300; peringkat = jumlah faktur distinct seluruh data), bukan semua produk.",
    "columns": [
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail NRF.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "retail_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nomor minggu dalam tahun retail (1-53).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "product_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate produk (dim_product).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Faktur distinct yang memuat produk itu pada minggu itu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "orders_positive",
        "type": "sql",
        "description": "orders >= 1.",
        "check": "mustBe 0"
      },
      {
        "name": "retail_week_in_range",
        "type": "sql",
        "description": "retail_week bernilai 1 sampai 53.",
        "check": "mustBe 0"
      },
      {
        "name": "unique_year_week_product",
        "type": "sql",
        "description": "(retail_year, retail_week, product_key) unik.",
        "check": "mustBe 0"
      },
      {
        "name": "product_exists_in_dim",
        "type": "sql",
        "description": "Setiap product_key ada di dim_product.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_basket_product_weekly.odcs.yaml"
  },
  {
    "name": "country_retention",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per negara pelanggan.",
    "purpose": "Retensi (repeat rate) dan pesanan per pelanggan per negara pelanggan.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Repeat customer = pelanggan dengan orders >= 2 (seluruh periode data). customers dan repeat_customers adalah COUNT per negara pelanggan; repeat_rate_pct dan orders_per_customer adalah rasio dan tidak boleh dijumlahkan atau dirata-rata antar negara tanpa bobot.",
    "columns": [
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Negara pelanggan (first_country).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah pelanggan teridentifikasi di negara tersebut.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "repeat_customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Pelanggan dengan orders >= 2.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "repeat_rate_pct",
        "logicalType": "number",
        "physicalType": "numeric(6,2)",
        "description": "100 * repeat_customers / customers.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders_per_customer",
        "logicalType": "number",
        "physicalType": "numeric(8,2)",
        "description": "SUM(orders) / customers.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "repeat_within_customers",
        "type": "sql",
        "description": "0 <= repeat_customers <= customers.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_country_retention.odcs.yaml"
  },
  {
    "name": "country_rfm_segments",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (country, segment).",
    "purpose": "Sebaran segmen RFM per negara pelanggan.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Segmen RFM global (skor ntile dihitung atas semua pelanggan, bukan per negara) lalu dikelompokkan menurut negara pelanggan. customers dan revenue per segmen tidak boleh dibaca sebagai RFM lokal negara.",
    "columns": [
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Negara pelanggan (first_country).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "segment",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Salah satu dari: Champions, New Customers, Loyal Customers, At Risk, Lost, Needs Attention.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah pelanggan di segmen dan negara tersebut.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue pelanggan di segmen dan negara tersebut, NUMERIC(14,2).",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "segment_accepted_values",
        "type": "sql",
        "description": "segment salah satu dari enam nilai yang diizinkan.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_country_rfm_segments.odcs.yaml"
  },
  {
    "name": "country_summary",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per negara.",
    "purpose": "Ringkasan penjualan per negara.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "country_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate negara (dim_country).",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Nama negara.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Pelanggan distinct di negara ini. Non-aditif (satu pelanggan bisa muncul di beberapa negara).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "last_order",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur terakhir di negara ini (dasar freshness).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_order_value",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "revenue / orders.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_non_negative",
        "type": "sql",
        "description": "orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "customers_non_negative",
        "type": "sql",
        "description": "customers >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "avg_order_value_non_negative",
        "type": "sql",
        "description": "avg_order_value >= 0.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_country_summary.odcs.yaml"
  },
  {
    "name": "customer_acquisition_monthly",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (grain, period_start, country).",
    "purpose": "Pelanggan baru dan returning per periode (bulan/kuartal kalender) dan negara pelanggan.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). Pelanggan baru = first_order jatuh di periode. returning_customers adalah COUNT DISTINCT per (grain, periode, negara) dan tidak boleh dijumlahkan antar baris atau antar grain (returning kuartal bukan jumlah bulan). Periode kalender (bukan kalender retail); periode pertama/terakhir bisa parsial. (periode, negara) tanpa pelanggan baru maupun returning tidak punya baris (baris yang hilang = 0); periode yang hanya punya pelanggan returning tetap punya baris dengan new_customers = 0. \"Unspecified\" adalah negara semu dari sumber, bukan negara nyata.",
    "columns": [
      {
        "name": "grain",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Salah satu dari: month, quarter.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "period_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Hari pertama bulan/kuartal kalender.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Negara pelanggan (first_country).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "new_customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Pelanggan dengan first_order di periode.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "returning_customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "COUNT DISTINCT pelanggan dengan pesanan di periode dan first_order sebelum period_start.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "grain_accepted_values",
        "type": "sql",
        "description": "grain salah satu dari month, quarter.",
        "check": "mustBe 0"
      },
      {
        "name": "counts_non_negative",
        "type": "sql",
        "description": "new_customers dan returning_customers >= 0.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_acquisition_monthly.odcs.yaml"
  },
  {
    "name": "customer_churn_features",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (potret, pelanggan) dengan fitur dan label churn.",
    "purpose": "Fitur potret per (tanggal potret, pelanggan) dan label churn 90 hari untuk melatih model churn.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; potret berlabel hanya yang jendela 90 harinya penuh di dalam data (akhir bulan sampai 2011-08-31), potret skor (2011-12-09) tanpa label. Musiman Natal membuat churn tinggi pada potret sesudah Oktober; pelanggan tanpa Customer ID tidak punya baris.",
    "columns": [
      {
        "name": "snapshot_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal potret (fitur memakai order <= tanggal ini).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "is_scoring",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true untuk potret terakhir (diberi skor, tanpa label).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "recency_days",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Hari dari order terakhir sampai potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "tenure_days",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Hari dari order pertama sampai potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah faktur distinct sampai potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "Total revenue sampai potret (GBP).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders_90d",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Faktur dalam 90 hari terakhir sebelum potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue_90d",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "Revenue dalam 90 hari terakhir sebelum potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_gap_days",
        "logicalType": "number",
        "physicalType": "numeric(10,2)",
        "description": "Jeda rata-rata antar order; satu order memakai masa kenal.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "churned",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila tidak ada order dalam 90 hari sesudah potret; null untuk potret skor.",
        "required": false,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "recency_non_negative",
        "type": "sql",
        "description": "Recency dan tenure >= 0, orders >= 1.",
        "check": "mustBe 0"
      },
      {
        "name": "label_matches_scoring_flag",
        "type": "sql",
        "description": "Label null tepat untuk potret skor.",
        "check": "mustBe 0"
      },
      {
        "name": "unique_snapshot_customer",
        "type": "sql",
        "description": "Satu baris per (potret, pelanggan).",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_churn_features.odcs.yaml"
  },
  {
    "name": "customer_churn_score",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per pelanggan teridentifikasi dengan probabilitas churn.",
    "purpose": "Probabilitas churn 90 hari per pelanggan pada potret terakhir dan pita risikonya.",
    "limitations": "Probabilitas dari regresi logistik atas fitur RFM; bukan kepastian. Metrik uji ada di ops.model_runs. Dua tahun data, jendela label 90 hari dengan sensor kanan, musiman Natal.",
    "columns": [
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "snapshot_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal potret yang diberi skor.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "churn_probability",
        "logicalType": "number",
        "physicalType": "numeric(7,6)",
        "description": "Probabilitas tidak ada order dalam 90 hari sesudah potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "risk_band",
        "logicalType": "string",
        "physicalType": "text",
        "description": "LOW (< 0,4), MEDIUM (0,4 sampai < 0,7), HIGH (>= 0,7).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "model_run_id",
        "logicalType": "string",
        "physicalType": "text",
        "description": "run_id yang melatih model (ops.model_runs).",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "probability_in_range",
        "type": "sql",
        "description": "Probabilitas 0..1.",
        "check": "mustBe 0"
      },
      {
        "name": "band_accepted_values",
        "type": "sql",
        "description": "Pita salah satu dari LOW, MEDIUM, HIGH.",
        "check": "mustBe 0"
      },
      {
        "name": "band_matches_probability",
        "type": "sql",
        "description": "Pita sesuai ambang 0,4 dan 0,7.",
        "check": "mustBe 0"
      },
      {
        "name": "one_snapshot_date",
        "type": "sql",
        "description": "Semua baris pada satu tanggal potret.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_churn_score.odcs.yaml"
  },
  {
    "name": "customer_cluster_summary",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per klaster dengan ringkasan agregat.",
    "purpose": "Ringkasan klaster pelanggan (K-Means atas recency, orders, revenue log-terstandar).",
    "limitations": "Deskriptif, bukan prediksi; k dipilih dengan silhouette tertinggi (3 sampai 6). Potret tunggal 2011-12-09; label klaster dari aturan atas rata-rata, bukan pengetahuan bisnis.",
    "columns": [
      {
        "name": "model_run_id",
        "logicalType": "string",
        "physicalType": "text",
        "description": "run_id yang menghitung klaster.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "cluster",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nomor klaster; 0 = porsi revenue terbesar.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "label",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci label: high_value, loyal, at_risk, new, occasional, dormant.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah pelanggan di klaster.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "share_pct",
        "logicalType": "number",
        "physicalType": "numeric(5,2)",
        "description": "Porsi pelanggan (persen).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_recency_days",
        "logicalType": "number",
        "physicalType": "numeric(8,1)",
        "description": "Rata-rata recency (hari).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_orders",
        "logicalType": "number",
        "physicalType": "numeric(8,2)",
        "description": "Rata-rata jumlah faktur.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "Rata-rata revenue per pelanggan (GBP).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue_share_pct",
        "logicalType": "number",
        "physicalType": "numeric(5,2)",
        "description": "Porsi revenue klaster (persen).",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "shares_sum_to_100",
        "type": "sql",
        "description": "Porsi pelanggan dan revenue masing-masing berjumlah 100 (toleransi pembulatan 0,5).",
        "check": "mustBe 0"
      },
      {
        "name": "customers_total_matches_summary",
        "type": "sql",
        "description": "Jumlah pelanggan klaster = jumlah pelanggan di customer_summary.",
        "check": "mustBe 0"
      },
      {
        "name": "label_accepted_values",
        "type": "sql",
        "description": "Label salah satu dari enam kunci.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_cluster_summary.odcs.yaml"
  },
  {
    "name": "customer_first_country",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per pelanggan teridentifikasi.",
    "purpose": "Negara pelanggan (negara transaksi pertama) per pelanggan teridentifikasi.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Negara pelanggan = negara transaksi pertama (tanggal terkecil, lalu invoice terkecil, lalu nama negara A-Z); pelanggan lintas negara dihitung tepat di satu negara. Hanya pelanggan teridentifikasi (Customer ID terisi). \"Unspecified\" adalah negara semu dari sumber, bukan negara nyata.",
    "columns": [
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate pelanggan (dim_customer).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert atau keluaran tool.",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "first_order",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur pertama pelanggan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "first_country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Negara transaksi pertama (negara pelanggan).",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "one_row_per_customer",
        "type": "sql",
        "description": "customer_key unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_first_country.odcs.yaml"
  },
  {
    "name": "customer_rfm",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per pelanggan teridentifikasi dengan skor R/F/M dan segmen.",
    "purpose": "Segmentasi RFM per pelanggan teridentifikasi (skor ntile 1-5 dan segmen).",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Tanggal acuan recency = hari terakhir fact_sales (2011-12-09), bukan hari ini. Pelanggan tanpa Customer ID tidak punya baris. RFM statis atas seluruh data.",
    "columns": [
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate pelanggan (dim_customer).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert.",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "last_order",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur terakhir.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct (frequency).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2) (monetary).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "recency_days",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Hari dari last_order sampai tanggal acuan (hari terakhir fact_sales).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "r_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) recency, 5 = terbaru.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "f_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) frequency, 5 = terbanyak.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "m_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) monetary, 5 = terbesar.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "segment",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Salah satu dari: Champions, New Customers, Loyal Customers, At Risk, Lost, Needs Attention.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "recency_non_negative",
        "type": "sql",
        "description": "recency_days >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "scores_in_range",
        "type": "sql",
        "description": "Skor R, F, M bernilai 1 sampai 5.",
        "check": "mustBe 0"
      },
      {
        "name": "segment_accepted_values",
        "type": "sql",
        "description": "segment salah satu dari enam nilai yang diizinkan.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_rfm.odcs.yaml"
  },
  {
    "name": "customer_rfm_quarterly",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (snapshot_date, customer_key) untuk pelanggan yang sudah punya order pada tanggal potret.",
    "purpose": "Potret segmentasi RFM per akhir kuartal retail, satu baris per (potret, pelanggan).",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Aturan skor dan segmen identik dengan customer_rfm, tetapi tanggal acuan = tanggal potret dan hanya order sampai potret yang dihitung. Pelanggan tanpa Customer ID tidak punya baris. Kuartal berjalan memakai tanggal data terakhir sebagai potret.",
    "columns": [
      {
        "name": "snapshot_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal potret (akhir kuartal retail, atau tanggal data terakhir untuk kuartal berjalan).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail NRF dari kuartal potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_quarter",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Kuartal retail (1-4).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate pelanggan (dim_customer).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct sampai tanggal potret (frequency).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue sampai tanggal potret, NUMERIC(14,2) (monetary).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "recency_days",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Hari dari order terakhir sampai tanggal potret.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "r_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) recency per potret, 5 = terbaru.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "f_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) frequency per potret, 5 = terbanyak.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "m_score",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ntile(5) monetary per potret, 5 = terbesar.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "segment",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Salah satu dari: Champions, New Customers, Loyal Customers, At Risk, Lost, Needs Attention.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "recency_non_negative",
        "type": "sql",
        "description": "recency_days >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "scores_in_range",
        "type": "sql",
        "description": "Skor R, F, M bernilai 1 sampai 5.",
        "check": "mustBe 0"
      },
      {
        "name": "segment_accepted_values",
        "type": "sql",
        "description": "segment salah satu dari enam nilai yang diizinkan.",
        "check": "mustBe 0"
      },
      {
        "name": "retail_quarter_in_range",
        "type": "sql",
        "description": "retail_quarter bernilai 1 sampai 4.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_positive",
        "type": "sql",
        "description": "orders >= 1.",
        "check": "mustBe 0"
      },
      {
        "name": "unique_snapshot_customer",
        "type": "sql",
        "description": "(snapshot_date, customer_key) unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_rfm_quarterly.odcs.yaml"
  },
  {
    "name": "customer_summary",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per pelanggan.",
    "purpose": "Ringkasan per pelanggan, basis analisis RFM.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate pelanggan (dim_customer).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert.",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "first_order",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur pertama.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "last_order",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur terakhir.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "avg_order_value",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "revenue / orders.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_non_negative",
        "type": "sql",
        "description": "orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "avg_order_value_non_negative",
        "type": "sql",
        "description": "avg_order_value >= 0.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_customer_summary.odcs.yaml"
  },
  {
    "name": "daily_sales",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per tanggal yang punya transaksi.",
    "purpose": "Penjualan harian dengan atribut fiscal year dan retail calendar.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "sales_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal transaksi.",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "fiscal_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun fiscal (prefix fiscal_*, dari dim_date).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_quarter",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Kuartal fiscal 1-4.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail NRF 4-5-4 (prefix retail_*).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_period",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Periode retail 1-12.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Minggu retail 1-52/53.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "units",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah unit (SUM quantity).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2), tidak negatif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Pelanggan distinct (COUNT DISTINCT customer_key) pada grain ini. Non-aditif, jangan dijumlahkan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_non_negative",
        "type": "sql",
        "description": "orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "units_non_negative",
        "type": "sql",
        "description": "units >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "customers_non_negative",
        "type": "sql",
        "description": "customers >= 0.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_daily_sales.odcs.yaml"
  },
  {
    "name": "dim_country",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per negara.",
    "purpose": "Dimensi negara, satu baris per negara, dengan benua.",
    "limitations": "Benua dari seed country_continent; negara tanpa pemetaan bernilai 'Unspecified'. Hanya negara yang muncul di data (2009-12-01 s/d 2011-12-09).",
    "columns": [
      {
        "name": "country_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate negara (hash dari country).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Nama negara sumber.",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "continent",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Benua dari seed country_continent; 'Unspecified' bila negara tidak terpetakan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "country_key_unique",
        "type": "sql",
        "description": "country_key unik.",
        "check": "mustBe 0"
      },
      {
        "name": "country_unique",
        "type": "sql",
        "description": "country unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_dim_country.odcs.yaml"
  },
  {
    "name": "dim_customer",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per customer_id.",
    "purpose": "Dimensi pelanggan teridentifikasi, satu baris per customer_id.",
    "limitations": "Pelanggan tanpa Customer ID tidak punya baris. customer_id tidak boleh masuk pesan alert.",
    "columns": [
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate pelanggan (hash dari customer_id).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ID pelanggan sumber. Tidak boleh masuk pesan alert.",
        "required": true,
        "unique": true,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "customer_key_unique",
        "type": "sql",
        "description": "customer_key unik.",
        "check": "mustBe 0"
      },
      {
        "name": "customer_id_unique",
        "type": "sql",
        "description": "customer_id unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_dim_customer.odcs.yaml"
  },
  {
    "name": "dim_date",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per tanggal kalender.",
    "purpose": "Dimensi tanggal kalender dan fiscal year (fiscal_*), satu baris per tanggal.",
    "limitations": "Mencakup fiscal year utuh yang memuat rentang data (2009-04-01 s/d 2012-03-31 pada konfigurasi default awal FY 1 April); FY yang tidak tercakup penuh ditandai is_partial_fiscal_year. FY diberi nama tahun saat berakhir.",
    "columns": [
      {
        "name": "date_key",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal kalender.",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "calendar_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun kalender.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "calendar_quarter",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Kuartal kalender (1-4).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "calendar_month",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Bulan kalender (1-12).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "calendar_month_name",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Nama bulan kalender.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "day_of_month",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tanggal dalam bulan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "day_of_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "ISO: 1 = Senin, 7 = Minggu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "day_name",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Nama hari.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_weekend",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "True bila Sabtu atau Minggu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nama FY = tahun saat FY berakhir (default FY2011 = 2010-04-01 s/d 2011-03-31).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_quarter",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Kuartal fiscal (1-4).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_month",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Bulan fiscal (1-12).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_year_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal awal fiscal year.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_year_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal akhir fiscal year.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial_fiscal_year",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "True bila fiscal year tidak tercakup penuh oleh rentang data.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "date_key_unique",
        "type": "sql",
        "description": "date_key unik.",
        "check": "mustBe 0"
      },
      {
        "name": "calendar_quarter_in_range",
        "type": "sql",
        "description": "calendar_quarter bernilai 1 sampai 4.",
        "check": "mustBe 0"
      },
      {
        "name": "calendar_month_in_range",
        "type": "sql",
        "description": "calendar_month bernilai 1 sampai 12.",
        "check": "mustBe 0"
      },
      {
        "name": "day_of_week_in_range",
        "type": "sql",
        "description": "day_of_week ISO 1 (Senin) sampai 7 (Minggu).",
        "check": "mustBe 0"
      },
      {
        "name": "fiscal_range_valid",
        "type": "sql",
        "description": "Setiap tanggal berada di dalam fiscal year-nya.",
        "check": "mustBe 0"
      },
      {
        "name": "fiscal_year_name",
        "type": "sql",
        "description": "fiscal_year = tahun saat FY berakhir.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_dim_date.odcs.yaml"
  },
  {
    "name": "dim_product",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per stock_code (kunci alami); deskripsi terbaru dipilih deterministik.",
    "purpose": "Dimensi produk, satu baris per stock_code.",
    "limitations": "Deskripsi = yang terbaru per stock_code (seri dipecah deterministik lewat description); riwayat deskripsi tidak disimpan. StockCode sudah dinormalisasi UPPER(TRIM(...)).",
    "columns": [
      {
        "name": "product_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kunci surrogate produk (hash dari stock_code).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "stock_code",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kode produk ternormalisasi (UPPER(TRIM)).",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "description",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Deskripsi produk terbaru untuk stock_code itu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "product_key_unique",
        "type": "sql",
        "description": "product_key unik.",
        "check": "mustBe 0"
      },
      {
        "name": "stock_code_unique",
        "type": "sql",
        "description": "stock_code unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_dim_product.odcs.yaml"
  },
  {
    "name": "dim_retail_calendar",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per tanggal kalender.",
    "purpose": "Dimensi retail calendar NRF (minggu mulai Minggu, pola 4-5-4 configurable), satu baris per tanggal.",
    "limitations": "Mencakup tahun retail utuh yang memuat rentang data 2009-12-01 s/d 2011-12-09; periode dan tahun yang tidak tercakup penuh ditandai is_partial dan is_partial_retail_year.",
    "columns": [
      {
        "name": "date_key",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal; satu baris per tanggal.",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail, diberi nama tahun saat dimulai.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_quarter",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Kuartal retail 1-4.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_period",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Periode retail 1-12 (periode 1 = Februari).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Minggu ke-n dalam tahun retail (1-52/53).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_week_of_period",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Minggu ke-n dalam periode.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_weeks_in_period",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah minggu periode: 4 atau 5, periode 12 bertambah satu pada tahun 53 minggu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "weeks_in_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "52 atau 53.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_53_week_year",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila tahun retail berisi 53 minggu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_year_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Hari pertama tahun retail.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_year_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Hari terakhir tahun retail.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_week_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Hari pertama (Minggu) minggu retail.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "retail_week_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Hari terakhir minggu retail.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "ly_date",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal pembanding tahun lalu = date_key - 364.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila periode retail tidak tercakup penuh oleh data.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial_retail_year",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila tahun retail tidak tercakup penuh oleh data.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "weeks_in_year_is_52_or_53",
        "type": "sql",
        "description": "Aturan 52/53 minggu: tiap tahun retail 52 atau 53 minggu.",
        "check": "mustBe 0"
      },
      {
        "name": "year_length_matches_weeks_in_year",
        "type": "sql",
        "description": "Panjang tahun retail dalam hari = weeks_in_year * 7 (364 atau 371).",
        "check": "mustBe 0"
      },
      {
        "name": "is_53_week_year_consistent",
        "type": "sql",
        "description": "Penanda is_53_week_year konsisten dengan weeks_in_year.",
        "check": "mustBe 0"
      },
      {
        "name": "retail_week_within_year",
        "type": "sql",
        "description": "retail_week berada di 1..weeks_in_year.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_dim_retail_calendar.odcs.yaml"
  },
  {
    "name": "fact_sales",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris = satu baris faktur valid.",
    "purpose": "Fakta penjualan, satu baris per baris faktur, bagian tengah star schema.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09 (Desember 2011 parsial). Hanya baris valid; baris batal, tanpa pelanggan, duplikat dan kode non-produk ada di zona quarantine.",
    "columns": [
      {
        "name": "sales_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Surrogate key deterministik (md5 delapan kolom sumber + urutan dalam grup identik).",
        "required": true,
        "unique": true,
        "primaryKey": true
      },
      {
        "name": "date_key",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal faktur; FK ke dim_date dan dim_retail_calendar.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "product_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "FK ke dim_product.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "FK ke dim_customer.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "country_key",
        "logicalType": "string",
        "physicalType": "text",
        "description": "FK ke dim_country.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "quantity",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Jumlah unit, selalu positif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "quantity * price, NUMERIC(14,2), tidak negatif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Nomor faktur.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_ts",
        "logicalType": "timestamp",
        "physicalType": "timestamp without time zone",
        "description": "Waktu faktur, tanpa zona waktu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_month",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Bulan faktur 'YYYY-MM', kunci partisi delete+insert.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "fk_date_key_in_dim_date",
        "type": "sql",
        "description": "FK date_key ke dim_date.",
        "check": "mustBe 0"
      },
      {
        "name": "fk_product_key_in_dim_product",
        "type": "sql",
        "description": "FK product_key ke dim_product.",
        "check": "mustBe 0"
      },
      {
        "name": "fk_customer_key_in_dim_customer",
        "type": "sql",
        "description": "FK customer_key ke dim_customer.",
        "check": "mustBe 0"
      },
      {
        "name": "fk_country_key_in_dim_country",
        "type": "sql",
        "description": "FK country_key ke dim_country.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_fact_sales.odcs.yaml"
  },
  {
    "name": "monthly_sales",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per bulan kalender yang punya transaksi.",
    "purpose": "Penjualan bulanan; bulan yang tidak tercakup penuh oleh data ditandai.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun kalender.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "month",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Bulan kalender 1-12.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "month_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal pertama bulan.",
        "required": true,
        "unique": true,
        "primaryKey": false
      },
      {
        "name": "fiscal_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun fiscal (fiscal_*) untuk tanggal pertama bulan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "fiscal_month",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Bulan fiscal 1-12.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "units",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah unit (SUM quantity).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2), tidak negatif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Pelanggan distinct (COUNT DISTINCT customer_key) pada grain ini. Non-aditif, jangan dijumlahkan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial_month",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila bulan tidak tercakup penuh oleh rentang data (2009-12-01 s/d 2011-12-09); Desember 2011 parsial.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_non_negative",
        "type": "sql",
        "description": "orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "units_non_negative",
        "type": "sql",
        "description": "units >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "customers_non_negative",
        "type": "sql",
        "description": "customers >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "partial_month_flag_matches_coverage",
        "type": "sql",
        "description": "Bulan di antara 2010-01 dan 2011-11 tercakup penuh, tidak boleh ditandai parsial.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_monthly_sales.odcs.yaml"
  },
  {
    "name": "top_products",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (retail_year, retail_period, stock_code). Peringkat 1 = revenue tertinggi dalam periode.",
    "purpose": "Produk terlaris per periode retail, diberi peringkat berdasarkan revenue.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail (retail_*).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "retail_period",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Periode retail 1-12.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "period_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal terakhir periode retail (dasar freshness).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "stock_code",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Kode produk (UPPER(TRIM)).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "description",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Deskripsi produk terbaru.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "units_sold",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "SUM quantity produk dalam periode.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue produk dalam periode.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "rank",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Peringkat revenue dalam (retail_year, retail_period), 1 = tertinggi; seri dipecah deterministik oleh stock_code.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "units_sold_non_negative",
        "type": "sql",
        "description": "units_sold >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "rank_positive",
        "type": "sql",
        "description": "rank >= 1.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_top_products.odcs.yaml"
  },
  {
    "name": "weekly_sales",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (tahun retail, minggu retail) yang beririsan dengan rentang data.",
    "purpose": "Revenue dan jumlah pesanan per minggu retail, termasuk minggu tanpa penjualan (revenue 0).",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09. Minggu yang melewati batas data (awal atau akhir) ditandai is_partial_week. Minggu tanpa penjualan tetap muncul dengan revenue 0 (jeda libur nyata).",
    "columns": [
      {
        "name": "retail_year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun retail NRF (retail_*, bukan fiscal).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "retail_week",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Nomor minggu dalam tahun retail (1-53).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "week_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal awal minggu retail (Minggu).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "week_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Tanggal akhir minggu retail (Sabtu).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue minggu itu, NUMERIC(14,2); 0 bila tanpa penjualan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct pada minggu itu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial_week",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "True bila minggu melewati batas data (awal atau akhir).",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_orders_non_negative",
        "type": "sql",
        "description": "revenue dan orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "week_range_valid",
        "type": "sql",
        "description": "week_end tidak lebih awal dari week_start.",
        "check": "mustBe 0"
      },
      {
        "name": "retail_week_in_range",
        "type": "sql",
        "description": "retail_week bernilai 1 sampai 53.",
        "check": "mustBe 0"
      },
      {
        "name": "unique_year_week",
        "type": "sql",
        "description": "(retail_year, retail_week) unik.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_weekly_sales.odcs.yaml"
  },
  {
    "name": "yearly_sales",
    "layer": "gold",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris per (year_type, year).",
    "purpose": "Penjualan tahunan untuk tiga jenis tahun (calendar, fiscal, retail); periode parsial ditandai.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09; periode parsial ditandai di tabel ini. customers adalah COUNT DISTINCT per grain dan tidak boleh dijumlahkan antar baris.",
    "columns": [
      {
        "name": "year_type",
        "logicalType": "string",
        "physicalType": "text",
        "description": "calendar | fiscal | retail.",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "year",
        "logicalType": "integer",
        "physicalType": "integer",
        "description": "Tahun menurut year_type (fiscal: tahun saat FY berakhir; retail: tahun saat dimulai).",
        "required": true,
        "unique": false,
        "primaryKey": true
      },
      {
        "name": "period_start",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Awal periode tahun.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "period_end",
        "logicalType": "date",
        "physicalType": "date",
        "description": "Akhir periode tahun.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "orders",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah faktur distinct.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "units",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Jumlah unit (SUM quantity).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "revenue",
        "logicalType": "number",
        "physicalType": "numeric(14,2)",
        "description": "SUM revenue, NUMERIC(14,2), tidak negatif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customers",
        "logicalType": "integer",
        "physicalType": "bigint",
        "description": "Pelanggan distinct (COUNT DISTINCT customer_key) pada grain ini. Non-aditif, jangan dijumlahkan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "is_partial",
        "logicalType": "boolean",
        "physicalType": "boolean",
        "description": "true bila tahun tidak tercakup penuh oleh rentang data.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "revenue_non_negative",
        "type": "sql",
        "description": "revenue >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "orders_non_negative",
        "type": "sql",
        "description": "orders >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "units_non_negative",
        "type": "sql",
        "description": "units >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "customers_non_negative",
        "type": "sql",
        "description": "customers >= 0.",
        "check": "mustBe 0"
      },
      {
        "name": "year_type_valid",
        "type": "sql",
        "description": "year_type hanya calendar, fiscal, atau retail.",
        "check": "mustBe 0"
      }
    ],
    "contract": "gold_yearly_sales.odcs.yaml"
  },
  {
    "name": "quarantine",
    "layer": "silver",
    "version": "1.0.0",
    "status": "active",
    "description": "Satu baris = satu baris sumber yang ditolak; tepat satu reject_reason (alasan pertama yang cocok).",
    "purpose": "Baris sumber yang ditolak tahap clean beserta satu alasan penolakan, agar bisa diperiksa dengan SQL.",
    "limitations": "Nilai disimpan apa adanya seperti di bronze (teks), karena sebagian baris justru ditolak sebab tidak terparse. partition_month 0000-00 untuk tanggal yang tidak terbaca.",
    "columns": [
      {
        "name": "invoice",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Invoice sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "stock_code",
        "logicalType": "string",
        "physicalType": "text",
        "description": "StockCode sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "description",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Description sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "quantity",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Quantity sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_date",
        "logicalType": "string",
        "physicalType": "text",
        "description": "InvoiceDate sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "price",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Price sumber sebagai teks.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_id",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Customer ID sumber sebagai teks; boleh kosong. Tidak boleh masuk pesan alert.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Country sumber apa adanya.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "reject_reason",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Alasan penolakan pertama yang cocok.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "partition_month",
        "logicalType": "string",
        "physicalType": "text",
        "description": "Bulan partisi YYYY-MM dari InvoiceDate.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "reject_reason_known",
        "type": "sql",
        "description": "Setiap baris punya satu alasan dari daftar aturan clean.",
        "check": "mustBe 0"
      },
      {
        "name": "partition_month_format",
        "type": "sql",
        "description": "partition_month berbentuk YYYY-MM (0000-00 bila tanggal tidak terbaca).",
        "check": "mustBe 0"
      }
    ],
    "contract": "silver_quarantine.odcs.yaml"
  },
  {
    "name": "silver_sales",
    "layer": "silver",
    "version": "2.0.0",
    "status": "active",
    "description": "Satu baris = satu baris faktur valid. Unik pada gabungan seluruh kolom sumber.",
    "purpose": "Baris penjualan ritel online yang sudah bersih, siap dimuat ke Postgres dan dimodelkan dbt.",
    "limitations": "Data hanya 2009-12-01 s/d 2011-12-09 (Desember 2011 parsial). Baris batal, qty/harga tidak positif, tanpa Customer ID, duplikat, dan kode non-produk sudah dipindahkan ke zona quarantine.",
    "columns": [
      {
        "name": "invoice",
        "logicalType": "string",
        "physicalType": "VARCHAR",
        "description": "Nomor faktur (tanpa awalan C karena faktur batal ditolak).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "stock_code",
        "logicalType": "string",
        "physicalType": "VARCHAR",
        "description": "Kode produk, sudah UPPER(TRIM).",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "description",
        "logicalType": "string",
        "physicalType": "VARCHAR",
        "description": "Deskripsi produk, boleh kosong di sumber.",
        "required": false,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "quantity",
        "logicalType": "integer",
        "physicalType": "BIGINT",
        "description": "Jumlah unit, selalu positif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_ts",
        "logicalType": "timestamp",
        "physicalType": "TIMESTAMP",
        "description": "Waktu faktur, tanpa zona waktu.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "price",
        "logicalType": "number",
        "physicalType": "DECIMAL(10,2)",
        "description": "Harga satuan, NUMERIC(10,2), selalu positif.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "customer_id",
        "logicalType": "integer",
        "physicalType": "BIGINT",
        "description": "ID pelanggan, tidak pernah null di zona silver.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "country",
        "logicalType": "string",
        "physicalType": "VARCHAR",
        "description": "Negara pelanggan.",
        "required": true,
        "unique": false,
        "primaryKey": false
      },
      {
        "name": "invoice_month",
        "logicalType": "string",
        "physicalType": "VARCHAR",
        "description": "Bulan faktur 'YYYY-MM', kunci partisi dan kunci DELETE+INSERT.",
        "required": true,
        "unique": false,
        "primaryKey": false
      }
    ],
    "quality": [
      {
        "name": "rowCount",
        "type": "library",
        "description": "Zona silver tidak boleh kosong.",
        "check": "mustBeGreaterThan 0"
      },
      {
        "name": "duplicateValues",
        "type": "library",
        "description": "Unik per baris. Kunci yang dipakai adalah seluruh 8 kolom sumber, sama dengan definisi dedup di clean; (invoice, stock_code) saja tidak unik di data nyata karena satu faktur bisa memuat produk yang sama di beberapa baris dengan harga/jumlah berbeda.",
        "check": "mustBe 0"
      },
      {
        "name": "invoice_ts_in_coverage",
        "type": "sql",
        "description": "invoice_ts harus dalam cakupan data 2009-12-01 00:00:00 s/d 2011-12-09 23:59:59.",
        "check": "mustBe 0"
      }
    ],
    "contract": "silver_sales.odcs.yaml"
  }
]

export const UNCONTRACTED_GOLD: UncontractedGold[] = []
