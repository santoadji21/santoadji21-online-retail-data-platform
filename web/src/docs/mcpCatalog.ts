// DIBANGKITKAN oleh web/scripts/gen-mcp-catalog.mjs dari tools/list server MCP (make docs-gen). Jangan diedit tangan.
export interface DocArg { name: string; type: string; required: boolean; description: string; descriptionEn: string }
export interface DocTool { name: string; description: string; descriptionEn: string; readOnly: boolean; args: DocArg[]; example: Record<string, unknown> }
export interface DocGroup { id: 'summary' | 'products' | 'countries' | 'customers' | 'analytics' | 'pipeline'; tools: DocTool[] }

export const MCP_CATALOG: DocGroup[] = [
  {
    "id": "summary",
    "tools": [
      {
        "name": "get_data_coverage",
        "description": "Mengembalikan rentang data yang tersedia (dataFrom, dataTo), apakah ujungnya parsial, dan catatan batas data. Juga memuat rfmSnapshots (tanggal potret RFM kuartalan: snapshotDate, retailYear, retailQuarter) yang dipakai get_segment_transitions. Panggil lebih dulu bila perlu tahu periode apa yang bisa ditanyakan. Contoh: \"Data mencakup periode apa?\", \"Apakah data tahun 2011 lengkap?\". Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "descriptionEn": "Returns the available data range (dataFrom, dataTo), whether its ends are partial, and a note on the data limits. Also includes rfmSnapshots (quarterly RFM snapshot dates: snapshotDate, retailYear, retailQuarter) used by get_segment_transitions. Call it first when you need to know which periods can be asked about. Examples: \"What period does the data cover?\", \"Is the 2011 data complete?\". Without from/to it means all data. Data limits: 2009-12-01 to 2011-12-09 (partialPeriods=true when the window touches a partial period), money in GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_kpis",
        "description": "KPI penjualan (revenue, pesanan, unit, pelanggan, nilai pesanan rata-rata) beserta perubahan tahun lalu (yoy) untuk rentang tanggal dan negara tertentu. Contoh: \"Berapa revenue 2011?\", \"Berapa pelanggan di Germany?\". Tanpa filter berarti seluruh data. Revenue berupa string desimal GBP; jangan dibulatkan. Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "descriptionEn": "Sales KPIs (revenue, orders, units, customers, average order value) with the year-over-year (yoy) change for a given date range and countries. Examples: \"What was the 2011 revenue?\", \"How many customers in Germany?\". Without a filter it means all data. Revenue is a GBP decimal string; do not round it. Without from/to it means all data. Data limits: 2009-12-01 to 2011-12-09 (partialPeriods=true when the window touches a partial period), money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara",
            "descriptionEn": "at most 50 country names"
          }
        ],
        "example": {
          "from": "2011-01-01",
          "to": "2011-11-30"
        }
      },
      {
        "name": "get_sales_trend",
        "description": "Tren penjualan per periode (revenue, pesanan, unit, pelanggan, revenue tahun lalu, yoyPct). grain: MONTH (bawaan), QUARTER, YEAR, atau WEEK_RETAIL (minggu kalender retail). Contoh: \"Bagaimana tren revenue bulanan 2011?\", \"Kuartal mana yang terkuat?\". Periode parsial ditandai isPartial. Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "descriptionEn": "Sales trend per period (revenue, orders, units, customers, last-year revenue, yoyPct). grain: MONTH (default), QUARTER, YEAR, or WEEK_RETAIL (retail calendar week). Examples: \"What is the monthly revenue trend for 2011?\", \"Which quarter is the strongest?\". Partial periods are marked isPartial. Without from/to it means all data. Data limits: 2009-12-01 to 2011-12-09 (partialPeriods=true when the window touches a partial period), money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara",
            "descriptionEn": "at most 50 country names"
          },
          {
            "name": "grain",
            "type": "string",
            "required": false,
            "description": "MONTH, QUARTER, YEAR, atau WEEK_RETAIL (bawaan MONTH)",
            "descriptionEn": "MONTH, QUARTER, YEAR, or WEEK_RETAIL (default MONTH)"
          }
        ],
        "example": {
          "grain": "QUARTER",
          "countries": [
            "Germany"
          ]
        }
      },
      {
        "name": "search",
        "description": "Cari dokumen data ritel: negara, produk teratas (50 menurut revenue), ringkasan KPI, segmentasi RFM, dan status pipeline. Mengembalikan daftar id untuk dibaca dengan fetch. Contoh: \"Germany\", \"lantern\", \"85123A\", \"rfm\", \"pipeline\". Hanya angka agregat, tanpa Customer ID. Uang dalam GBP; data 2009-12-01 s/d 2011-12-09 (awal dan akhir parsial).",
        "descriptionEn": "Search retail data documents: countries, top products (50 by revenue), the KPI summary, RFM segmentation, and pipeline status. Returns a list of ids to read with fetch. Examples: \"Germany\", \"lantern\", \"85123A\", \"rfm\", \"pipeline\". Aggregate numbers only, no Customer ID. Money in GBP; data 2009-12-01 to 2011-12-09 (the start and end are partial).",
        "readOnly": true,
        "args": [
          {
            "name": "query",
            "type": "string",
            "required": true,
            "description": "kata kunci: nama negara, kode atau nama produk, atau topik (kpi, rfm, pipeline)",
            "descriptionEn": "keywords: a country name, a product code or name, or a topic (kpi, rfm, pipeline)"
          }
        ],
        "example": {
          "query": "Germany"
        }
      },
      {
        "name": "fetch",
        "description": "Ambil isi lengkap satu dokumen dari hasil search berdasarkan id (mis. country:Germany, product:85123A, overview:kpis, rfm:segments, pipeline:latest). text berisi JSON agregat; metadata menjelaskan mata uang dan rentang data.",
        "descriptionEn": "Fetch the full content of one document from the search results by id (e.g. country:Germany, product:85123A, overview:kpis, rfm:segments, pipeline:latest). text holds aggregate JSON; metadata describes the currency and data range.",
        "readOnly": true,
        "args": [
          {
            "name": "id",
            "type": "string",
            "required": true,
            "description": "id dari hasil search, mis. country:Germany, product:85123A, overview:kpis",
            "descriptionEn": "an id from the search results, e.g. country:Germany, product:85123A, overview:kpis"
          }
        ],
        "example": {
          "id": "country:Germany"
        }
      }
    ]
  },
  {
    "id": "products",
    "tools": [
      {
        "name": "get_top_products",
        "description": "Produk teratas (kode, deskripsi, unit, revenue, sharePct, orders, customers, maxOrderUnits, maxOrderUnitsSharePct, bulkDriven); kode layanan non-produk dikecualikan. sort: revenue (bawaan), units, orders, atau customers. limit 1 sampai 50 (bawaan 8). customers = jumlah pelanggan teridentifikasi yang membeli produk itu. bulkDriven=true berarti satu invoice menyumbang >= 50% unit (pembelian massal). Tool ini selalu meminta kolom orders/customers/bulkDriven, sehingga setiap panggilan memakan sekitar 1,7-1,8 s pada data penuh. Contoh: \"Produk apa yang paling laku di UK?\", \"10 produk teratas 2010\", \"Produk dengan pelanggan terbanyak?\". Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "descriptionEn": "Top products (code, description, units, revenue, sharePct, orders, customers, maxOrderUnits, maxOrderUnitsSharePct, bulkDriven); non-product service codes are excluded. sort: revenue (default), units, orders, or customers. limit 1 to 50 (default 8). customers = the number of identified customers who bought that product. bulkDriven=true means a single invoice contributes >= 50% of the units (a bulk purchase). This tool always requests the orders/customers/bulkDriven columns, so every call takes about 1.7-1.8 s on the full data. Examples: \"Which products sell best in the UK?\", \"Top 10 products of 2010\", \"Which product has the most customers?\". Without from/to it means all data. Data limits: 2009-12-01 to 2011-12-09 (partialPeriods=true when the window touches a partial period), money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara",
            "descriptionEn": "at most 50 country names"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah produk 1 sampai 50 (bawaan 8)",
            "descriptionEn": "number of products 1 to 50 (default 8)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "revenue, units, orders, atau customers (bawaan revenue)",
            "descriptionEn": "revenue, units, orders, or customers (default revenue)"
          }
        ],
        "example": {
          "sort": "orders",
          "limit": 5
        }
      },
      {
        "name": "compare_periods",
        "description": "Bandingkan dua jendela tanggal (A lalu B) per produk atau per negara: revenue A dan B, selisih (diff = B - A), persen perubahan, peringkat A/B, dan perubahan peringkat. entity=product memakai productComparison atas seluruh produk (country opsional menyaring ke satu negara); entity=country membandingkan semua negara dan tidak menerima country. sort: diff (bawaan), pct, revenue_b, atau rank_change; limit 1 sampai 100 (bawaan 20). Keempat tanggal wajib YYYY-MM-DD. Contoh: \"Produk apa yang paling naik antara 2010-Q4 dan 2011-Q4?\", \"Negara mana yang paling turun peringkatnya?\". Catatan: diff, pct, rank_change diurutkan menurut nilai mutlak; rankChange positif = naik peringkat (rankA - rankB); produk atau negara yang hanya ada di satu jendela bernilai 0 di jendela lain dengan peringkat null, dan pctChange null bila revenueA = 0. Peringkat dihitung atas semua entitas pada jendela itu, bukan hanya baris yang dikembalikan. Uang dalam GBP (£). Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "Compare two date windows (A then B) per product or per country: revenue A and B, the difference (diff = B - A), percent change, rank A/B, and rank change. entity=product uses productComparison over all products (country optionally narrows it to one country); entity=country compares all countries and does not accept country. sort: diff (default), pct, revenue_b, or rank_change; limit 1 to 100 (default 20). All four dates are required, YYYY-MM-DD. Examples: \"Which product rose the most between 2010-Q4 and 2011-Q4?\", \"Which country dropped the most in rank?\". Notes: diff, pct, rank_change are ordered by absolute value; a positive rankChange = rose in rank (rankA - rankB); a product or country present in only one window has 0 in the other window with a null rank, and pctChange is null when revenueA = 0. Ranks are computed over all entities in that window, not only the returned rows. Money in GBP (£). Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "entity",
            "type": "string",
            "required": true,
            "description": "product atau country",
            "descriptionEn": "product or country"
          },
          {
            "name": "a_from",
            "type": "string",
            "required": true,
            "description": "awal jendela A, YYYY-MM-DD",
            "descriptionEn": "start of window A, YYYY-MM-DD"
          },
          {
            "name": "a_to",
            "type": "string",
            "required": true,
            "description": "akhir jendela A, YYYY-MM-DD",
            "descriptionEn": "end of window A, YYYY-MM-DD"
          },
          {
            "name": "b_from",
            "type": "string",
            "required": true,
            "description": "awal jendela B, YYYY-MM-DD",
            "descriptionEn": "start of window B, YYYY-MM-DD"
          },
          {
            "name": "b_to",
            "type": "string",
            "required": true,
            "description": "akhir jendela B, YYYY-MM-DD",
            "descriptionEn": "end of window B, YYYY-MM-DD"
          },
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "menyaring produk ke satu negara (hanya untuk entity=product)",
            "descriptionEn": "narrows products to one country (only for entity=product)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "diff, pct, revenue_b, atau rank_change (bawaan diff)",
            "descriptionEn": "diff, pct, revenue_b, or rank_change (default diff)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah baris 1 sampai 100 (bawaan 20)",
            "descriptionEn": "number of rows 1 to 100 (default 20)"
          }
        ],
        "example": {
          "entity": "product",
          "a_from": "2010-01-01",
          "a_to": "2010-12-31",
          "b_from": "2011-01-01",
          "b_to": "2011-12-09",
          "country": "United Kingdom",
          "limit": 10
        }
      },
      {
        "name": "get_basket_pairs",
        "description": "Pasangan produk yang sering dibeli bersama (analisis keranjang): pairOrders, supportPct, confidence A->B dan B->A, lift. sort: LIFT (bawaan), PAIR_ORDERS, CONFIDENCE; min_pair_orders bawaan 30; limit 1 sampai 100 (bawaan 20). Hanya 300 produk teratas yang dianalisis dan filter negara diabaikan; rentang tanggal dipetakan ke minggu retail yang beririsan (lihat appliedFrom/appliedTo). Contoh: \"Produk apa yang sering dibeli bersamaan?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "Products often bought together (basket analysis): pairOrders, supportPct, confidence A->B and B->A, lift. sort: LIFT (default), PAIR_ORDERS, CONFIDENCE; min_pair_orders defaults to 30; limit 1 to 100 (default 20). Only the top 300 products are analysed and the country filter is ignored; the date range is mapped to the overlapping retail weeks (see appliedFrom/appliedTo). Example: \"Which products are often bought together?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD (opsional)",
            "descriptionEn": "start date YYYY-MM-DD (optional)"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD (opsional)",
            "descriptionEn": "end date YYYY-MM-DD (optional)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "LIFT (bawaan), PAIR_ORDERS, atau CONFIDENCE",
            "descriptionEn": "LIFT (default), PAIR_ORDERS, or CONFIDENCE"
          },
          {
            "name": "min_pair_orders",
            "type": "integer",
            "required": false,
            "description": "minimal jumlah pesanan berpasangan, 1 atau lebih (bawaan 30)",
            "descriptionEn": "minimum number of paired orders, 1 or more (default 30)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah pasangan 1 sampai 100 (bawaan 20)",
            "descriptionEn": "number of pairs 1 to 100 (default 20)"
          }
        ],
        "example": {
          "sort": "LIFT",
          "min_pair_orders": 30,
          "limit": 10
        }
      },
      {
        "name": "get_product_companions",
        "description": "Produk yang paling sering dibeli bersama satu produk (stock_code): pairOrders, confidence = P(pendamping | produk), lift. limit 1 sampai 100 (bawaan 5). Kode tak dikenal atau di luar 300 produk teratas menghasilkan daftar kosong; filter negara tidak berlaku. Contoh: \"Apa yang biasanya dibeli bersama 85123A?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "Products most often bought together with one product (stock_code): pairOrders, confidence = P(companion | product), lift. limit 1 to 100 (default 5). An unknown code or one outside the top 300 products returns an empty list; the country filter does not apply. Example: \"What is usually bought together with 85123A?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "stock_code",
            "type": "string",
            "required": true,
            "description": "kode produk (StockCode), wajib",
            "descriptionEn": "product code (StockCode), required"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD (opsional)",
            "descriptionEn": "start date YYYY-MM-DD (optional)"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD (opsional)",
            "descriptionEn": "end date YYYY-MM-DD (optional)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah produk 1 sampai 100 (bawaan 5)",
            "descriptionEn": "number of products 1 to 100 (default 5)"
          }
        ],
        "example": {
          "stock_code": "85123A",
          "limit": 5
        }
      }
    ]
  },
  {
    "id": "countries",
    "tools": [
      {
        "name": "list_countries",
        "description": "Daftar semua negara dengan revenue, pesanan, pelanggan, porsi, dan pertumbuhan yoy; dapat disaring per benua. Contoh: \"Negara apa saja di Asia?\", \"Daftar negara Eropa beserta revenue-nya.\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "List of all countries with revenue, orders, customers, share, and yoy growth; can be filtered by continent. Examples: \"Which countries are in Asia?\", \"List the European countries with their revenue.\" Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "continent",
            "type": "string",
            "required": false,
            "description": "nama benua untuk menyaring (opsional)",
            "descriptionEn": "continent name to filter by (optional)"
          }
        ],
        "example": {
          "continent": "Europe"
        }
      },
      {
        "name": "get_top_countries",
        "description": "Negara teratas menurut metrik (revenue, orders, aov, growth, customers). Growth mengecualikan negara data tipis atau tanpa yoy. Contoh: \"5 negara dengan revenue tertinggi?\", \"Negara mana tumbuh paling cepat?\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "Top countries by metric (revenue, orders, aov, growth, customers). Growth excludes thin-data countries and those without yoy. Examples: \"Which 5 countries have the highest revenue?\", \"Which country grows fastest?\" Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "metric",
            "type": "string",
            "required": false,
            "description": "revenue, orders, aov, growth, atau customers (bawaan revenue)",
            "descriptionEn": "revenue, orders, aov, growth, or customers (default revenue)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah negara 1 sampai 50 (bawaan 5)",
            "descriptionEn": "number of countries 1 to 50 (default 5)"
          }
        ],
        "example": {
          "metric": "customers",
          "limit": 3
        }
      },
      {
        "name": "get_country_profile",
        "description": "Profil satu negara: KPI, tren bulanan, dan 5 produk teratas. Contoh: \"Bagaimana performa Germany?\", \"Produk terlaris di France?\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "Profile of one country: KPIs, monthly trend, and the top 5 products. Examples: \"How is Germany performing?\", \"Best-selling products in France?\" Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "country",
            "type": "string",
            "required": true,
            "description": "nama negara persis seperti di data, mis. Germany",
            "descriptionEn": "country name exactly as in the data, e.g. Germany"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          }
        ],
        "example": {
          "country": "Germany"
        }
      },
      {
        "name": "compare_countries",
        "description": "Bandingkan 1 sampai 10 negara berdampingan; nama yang tidak ditemukan dilaporkan di data.missing. Contoh: \"Bandingkan Germany dan France.\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "Compare 1 to 10 countries side by side; names that are not found are reported in data.missing. Example: \"Compare Germany and France.\" Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "countries",
            "type": "string[]",
            "required": true,
            "description": "1 sampai 10 nama negara",
            "descriptionEn": "1 to 10 country names"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          }
        ],
        "example": {
          "countries": [
            "Germany",
            "France"
          ]
        }
      },
      {
        "name": "get_continent_breakdown",
        "description": "Revenue, jumlah negara, dan pelanggan per benua dengan porsinya; opsi exclude_uk untuk membuang United Kingdom (porsi dihitung setelah pengecualian). Contoh: \"Benua mana terbesar di luar UK?\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "descriptionEn": "Revenue, number of countries, and customers per continent with their shares; the exclude_uk option removes the United Kingdom (shares are computed after the exclusion). Example: \"Which continent is biggest outside the UK?\" Note: the country summary ignores the countries filter; countries with fewer than 10 customers are flagged as thin data; money in GBP (£); growth = yoy change against a 364-day window. Data 2009-12-01 to 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "exclude_uk",
            "type": "boolean",
            "required": false,
            "description": "true untuk menghitung tanpa United Kingdom",
            "descriptionEn": "true to compute without the United Kingdom"
          }
        ],
        "example": {
          "exclude_uk": true
        }
      },
      {
        "name": "get_country_retention",
        "description": "Retensi pelanggan per negara: jumlah pelanggan, pelanggan repeat, repeatRatePct, pesanan per pelanggan, dan sebaran segmen RFM. Argumen country opsional menyaring ke satu negara; negara yang tidak ada menghasilkan galat. Contoh: \"Negara mana yang pelanggannya paling sering kembali?\", \"Retensi Germany.\" Catatan: data statis atas seluruh periode (tanpa filter tanggal); negara = negara transaksi pertama pelanggan; repeat = pelanggan dengan 2 pesanan atau lebih; segmen adalah segmen RFM global pelanggan negara itu; revenue segmen dalam GBP (£). Negara dengan kurang dari 10 pelanggan ditandai data tipis (provenance.thinCountries). \"Unspecified\" adalah negara semu dari sumber dan dihitung seperti negara lain. Data berakhir 2011-12-09 (tersensor di kanan), jadi repeat rate pelanggan yang baru bergabung terkesan rendah. Hanya pelanggan teridentifikasi.",
        "descriptionEn": "Customer retention per country: number of customers, repeat customers, repeatRatePct, orders per customer, and the RFM segment distribution. The optional country argument narrows to one country; a country that does not exist returns an error. Examples: \"Which country's customers come back most often?\", \"Retention for Germany.\" Notes: static data over the whole period (no date filter); country = the customer's first-transaction country; repeat = customers with 2 or more orders; segments are the global RFM segments of that country's customers; segment revenue in GBP (£). Countries with fewer than 10 customers are flagged as thin data (provenance.thinCountries). \"Unspecified\" is a pseudo-country from the source and is counted like any other country. Data ends 2011-12-09 (right-censored), so the repeat rate of newly joined customers looks low. Identified customers only.",
        "readOnly": true,
        "args": [
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "satu nama negara (tidak peka huruf besar); kosong = semua negara",
            "descriptionEn": "one country name (case-insensitive); empty = all countries"
          }
        ],
        "example": {
          "country": "Germany"
        }
      }
    ]
  },
  {
    "id": "customers",
    "tools": [
      {
        "name": "get_rfm_segments",
        "description": "Segmentasi pelanggan RFM: jumlah pelanggan, revenue, porsi, dan revenue per pelanggan untuk tiap segmen (Champions, Berisiko, dst.). Potret statis per tanggal asOf (partialPeriods selalu false), tidak bisa difilter tanggal atau negara. Contoh: \"Berapa pelanggan Champions?\", \"Segmen mana yang menyumbang revenue terbesar?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "RFM customer segmentation: number of customers, revenue, share, and revenue per customer for each segment (Champions, At risk, etc.). A static snapshot as of the asOf date (partialPeriods is always false); it cannot be filtered by date or country. Examples: \"How many Champions are there?\", \"Which segment contributes the most revenue?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_segment_transitions",
        "description": "Matriks perpindahan pelanggan antar segmen RFM di antara dua potret kuartalan (flows: dari, ke, jumlah pelanggan; NEW_ENTRANT untuk pelanggan baru). from dan to (YYYY-MM-DD) harus tanggal potret yang ada; kosongkan keduanya untuk memakai dua potret terakhir. Contoh: \"Berapa Champions yang turun jadi Berisiko kuartal lalu?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "Matrix of customers moving between RFM segments across two quarterly snapshots (flows: from, to, customer count; NEW_ENTRANT for new customers). from and to (YYYY-MM-DD) must be existing snapshot dates; leave both empty to use the last two snapshots. Example: \"How many Champions dropped to At risk last quarter?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal potret awal YYYY-MM-DD; kosong bersama to berarti dua potret terakhir",
            "descriptionEn": "start snapshot date YYYY-MM-DD; empty together with to means the last two snapshots"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal potret akhir YYYY-MM-DD; kosong bersama from berarti dua potret terakhir",
            "descriptionEn": "end snapshot date YYYY-MM-DD; empty together with from means the last two snapshots"
          }
        ],
        "example": {}
      },
      {
        "name": "get_new_customers",
        "description": "Pelanggan baru dan pelanggan lama (returning) per periode kalender dan per negara. Argumen: from, to (YYYY-MM-DD, opsional), country (satu negara, opsional), grain month (bawaan) atau quarter. data.rows berisi {periodStart, country, newCustomers, returningCustomers}; data.totals.newCustomers menjumlahkan pelanggan baru di seluruh baris. Contoh: \"Berapa pelanggan baru per kuartal di 2011?\", \"Pelanggan baru Germany per bulan.\" Catatan: negara = negara transaksi pertama pelanggan (pelanggan lintas negara dihitung sekali); periode adalah kalender (bulan atau kuartal), bukan kalender retail. Tidak ada baris untuk (periode, negara) tanpa pelanggan baru maupun lama, jadi baris yang hilang berarti 0; kuartal yang hanya punya pelanggan lama tetap punya baris dengan newCustomers=0. returningCustomers adalah pelanggan berbeda di periode itu dan TIDAK boleh dijumlahkan antar baris atau antar grain (angka kuartal bukan jumlah tiga bulannya), karena itu totals hanya memuat newCustomers. Periode 2009-12 mencakup pelanggan yang pertama kali terlihat pada hari pertama data (2009-12-01), sehingga sebagian mungkin sudah menjadi pelanggan sebelum data. \"Unspecified\" adalah negara semu dari sumber. Pelanggan aktif tidak sama dengan pelanggan baru. Hanya pelanggan teridentifikasi (ber-Customer ID) yang dihitung. Data 2009-12-01 s/d 2011-12-09, jadi periode terakhir (2011-12) parsial (lihat provenance.partialPeriods). from atau to di tengah bulan/kuartal menyertakan seluruh periode yang memuatnya (provenance.from/to hanya mengulang filter atau batas data). Tanpa filter negara, grain=month mengembalikan sekitar 540 baris; untuk pertanyaan luas pakai grain=quarter atau isi country.",
        "descriptionEn": "New and returning customers per calendar period and per country. Arguments: from, to (YYYY-MM-DD, optional), country (one country, optional), grain month (default) or quarter. data.rows holds {periodStart, country, newCustomers, returningCustomers}; data.totals.newCustomers sums the new customers across all rows. Examples: \"How many new customers per quarter in 2011?\", \"New customers in Germany per month.\" Notes: country = the customer's first-transaction country (a customer across countries is counted once); periods are calendar (month or quarter), not the retail calendar. There is no row for a (period, country) with neither new nor returning customers, so a missing row means 0; a quarter that only has returning customers still has a row with newCustomers=0. returningCustomers are distinct customers in that period and must NOT be summed across rows or across grains (a quarter's number is not the sum of its three months), which is why totals only holds newCustomers. The 2009-12 period includes customers first seen on the first day of the data (2009-12-01), so some may already have been customers before the data. \"Unspecified\" is a pseudo-country from the source. Active customers are not the same as new customers. Only identified customers (with a Customer ID) are counted. Data runs 2009-12-01 to 2011-12-09, so the last period (2011-12) is partial (see provenance.partialPeriods). A from or to in the middle of a month/quarter includes the whole period that contains it (provenance.from/to only repeat the filter or the data limits). Without a country filter, grain=month returns about 540 rows; for broad questions use grain=quarter or set country.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD",
            "descriptionEn": "start date YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD",
            "descriptionEn": "end date YYYY-MM-DD"
          },
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "satu nama negara (negara transaksi pertama pelanggan); kosong = semua negara",
            "descriptionEn": "one country name (the customer's first-transaction country); empty = all countries"
          },
          {
            "name": "grain",
            "type": "string",
            "required": false,
            "description": "month atau quarter (bawaan month)",
            "descriptionEn": "month or quarter (default month)"
          }
        ],
        "example": {
          "country": "United Kingdom",
          "grain": "quarter"
        }
      },
      {
        "name": "get_customer_clusters",
        "description": "Klaster pelanggan (K-Means, run terbaru): jumlah klaster k, silhouette, dan per klaster label, jumlah pelanggan, porsi, rata-rata recency, pesanan, revenue, serta porsi revenue. Tanpa argumen. Contoh: \"Segmen pelanggan apa yang paling besar kontribusinya?\", \"Berapa pelanggan dormant?\" Catatan: klaster K-Means pelanggan teridentifikasi pada fitur terstandar (recency, jumlah pesanan, revenue) per tanggal potret asOf; k dipilih lewat silhouette (-1..1, makin tinggi makin terpisah). Label (high_value, loyal, at_risk, new, occasional, dormant) berasal dari ATURAN atas rata-rata klaster, bukan temuan model, jadi dua klaster berbeda bisa berlabel mirip dan label bisa berubah antar run. avgRevenue dalam GBP (£, string desimal). Urut revenueSharePct turun. Hanya agregat: tidak ada Customer ID atau data baris. Bila model belum pernah dilatih, data kosong (null) dengan catatan.",
        "descriptionEn": "Customer clusters (K-Means, latest run): the number of clusters k, the silhouette, and per cluster the label, number of customers, share, average recency, orders, revenue, and revenue share. No arguments. Examples: \"Which customer segment contributes the most?\", \"How many customers are dormant?\" Notes: K-Means over identified customers on standardised features (recency, number of orders, revenue) at the snapshot date asOf; k is chosen by silhouette (-1..1, higher means better separated). Labels (high_value, loyal, at_risk, new, occasional, dormant) come from RULES over the cluster averages, not a model finding, so two different clusters can have similar labels and labels can change between runs. avgRevenue is in GBP (£, decimal string). Sorted by revenueSharePct descending. Aggregates only: no customer IDs or row data. If the model has never been trained, data is empty (null) with a note.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_churn_overview",
        "description": "Ringkasan model churn pelanggan (run terbaru): algoritma, tanggal potret, metrik uji (AUC, presisi, recall, baseRate), jumlah pelanggan yang diskor, dan sebaran pelanggan per pita risiko LOW/MEDIUM/HIGH beserta rata-rata probabilitas. Tanpa argumen. Contoh: \"Berapa pelanggan berisiko churn tinggi?\", \"Seberapa akurat model churn?\" Catatan: churn = tidak ada pesanan dalam horizonDays (90) hari sesudah tanggal potret (asOf, hari data terakhir 2011-12-09). avgProbability dan pita risiko LOW/MEDIUM/HIGH adalah PROBABILITAS model, bukan kepastian; satu pelanggan tidak bisa disimpulkan akan pergi. Metrik (auc, precision, recall pada threshold) milik model yang dilatih sampai trainUntil dan diuji pada potret testFrom..; baseRate adalah porsi churn data uji sebagai pembanding presisi. Skor akhir memakai model yang dilatih ulang pada semua data berlabel, jadi metrik tidak persis milik model itu. Data hanya sekitar 2 tahun dan jendela label tersensor di kanan; churn pada potret sesudah Oktober tinggi karena musim Natal. Hanya agregat: tidak ada Customer ID atau data baris. Bila model belum pernah dilatih, data kosong (null) dengan catatan.",
        "descriptionEn": "Customer churn model summary (latest run): algorithm, snapshot date, test metrics (AUC, precision, recall, baseRate), number of customers scored, and the distribution of customers per risk band LOW/MEDIUM/HIGH with the average probability. No arguments. Examples: \"How many customers are at high churn risk?\", \"How accurate is the churn model?\" Notes: churn = no order within horizonDays (90) days after the snapshot date (asOf, the last day of data, 2011-12-09). avgProbability and the LOW/MEDIUM/HIGH bands are model PROBABILITIES, not certainty; no single customer can be concluded to be leaving. The metrics (auc, precision, recall at the threshold) belong to the model trained up to trainUntil and tested on the testFrom snapshot..; baseRate is the churn share of the test data, a benchmark for precision. The final scores use a model retrained on all labelled data, so the metrics are not exactly that model's. The data spans only about 2 years and the label window is right-censored; churn at snapshots after October is high because of the Christmas season. Aggregates only: no customer IDs or row data. If the model has never been trained, data is empty (null) with a note.",
        "readOnly": true,
        "args": [],
        "example": {}
      }
    ]
  },
  {
    "id": "analytics",
    "tools": [
      {
        "name": "get_growth_bridge",
        "description": "Jembatan pertumbuhan revenue tahun-ke-tahun (dekomposisi LMDI) pada minggu retail yang sama: kontribusi pelanggan, frekuensi, unit per pesanan, dan harga per unit. Tanpa argumen. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil tetap sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Apa pendorong pertumbuhan revenue tahun ini?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "Year-over-year revenue growth bridge (LMDI decomposition) over the same retail weeks: contributions from customers, frequency, units per order, and price per unit. No arguments. partialPeriods is true because it covers the current retail year. When there is not enough data, the result still succeeds with null data and provenance.note explains it. Example: \"What is driving revenue growth this year?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_year_forecast",
        "description": "Prakiraan total revenue tahun retail berjalan (actualToDate, projectedTotal, pita low/high, titik mingguan). Ini PERKIRAAN dari satu tahun basis (lihat basisYear) memakai rasio musiman, bukan janji; pita lebar. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Berapa prakiraan revenue akhir tahun?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "descriptionEn": "Forecast of total revenue for the current retail year (actualToDate, projectedTotal, low/high band, weekly points). This is an ESTIMATE from a single base year (see basisYear) using seasonal ratios, not a promise; the band is wide. partialPeriods is true because it covers the current retail year. When there is not enough data, the result succeeds with null data and provenance.note explains it. Example: \"What is the forecast for year-end revenue?\". Data limits: 2009-12-01 to 2011-12-09, money in GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      }
    ]
  },
  {
    "id": "pipeline",
    "tools": [
      {
        "name": "get_pipeline_runs",
        "description": "Riwayat run pipeline data (task, status, waktu mulai/selesai, jumlah baris bronze, silver, quarantine; bronze = silver + quarantine). last 1 sampai 50 (bawaan 10). Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah pipeline terakhir berhasil?\", \"Berapa baris ditolak di run terakhir?\".",
        "descriptionEn": "History of data pipeline runs (task, status, start/finish time, bronze, silver, and quarantine row counts; bronze = silver + quarantine). last 1 to 50 (default 10). Aggregate numbers only, no row data or customer IDs. Examples: \"Did the last pipeline run succeed?\", \"How many rows were rejected in the last run?\".",
        "readOnly": true,
        "args": [
          {
            "name": "last",
            "type": "integer",
            "required": false,
            "description": "jumlah run terakhir 1 sampai 50 (bawaan 10)",
            "descriptionEn": "number of latest runs 1 to 50 (default 10)"
          }
        ],
        "example": {
          "last": 5
        }
      },
      {
        "name": "get_data_quality",
        "description": "Hasil cek kualitas data (checkName, status, expected, actual) untuk satu run; tanpa run_id memakai run terbaru. Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah ada cek kualitas yang gagal?\".",
        "descriptionEn": "Data quality check results (checkName, status, expected, actual) for one run; without run_id it uses the latest run. Aggregate numbers only, no row data or customer IDs. Example: \"Did any quality check fail?\".",
        "readOnly": true,
        "args": [
          {
            "name": "run_id",
            "type": "string",
            "required": false,
            "description": "ID run; kosong berarti run terbaru",
            "descriptionEn": "run ID; empty means the latest run"
          }
        ],
        "example": {}
      },
      {
        "name": "get_rejects_by_reason",
        "description": "Rincian baris yang ditolak tahap clean per alasan untuk satu run pipeline: bronze, silver, quarantine, dan per alasan jumlah baris, porsi, kuantitas, serta revenue. Argumen run_id opsional (kosong = run terbaru yang punya rincian). Contoh: \"Kenapa 290 ribu baris ditolak?\", \"Alasan penolakan terbesar run terakhir.\" Catatan: tiap baris ditolak hanya punya satu alasan, jadi rows antar alasan bisa dijumlahkan. quarantine (zona baris ditolak) sudah mencakup duplikat yang dibuang, dan bronze = silver + quarantine (contoh pada data saat ini: 1.067.371 = 776.579 + 290.792; bukan jaminan). quantity berupa string angka utuh tanpa skala (mis. \"951648\"); revenue berupa string desimal 2 angka (GBP; bisa negatif untuk invoice batal). Rincian hanya ada bila run merekamnya: detailRecorded=false berarti run lama atau run tanpa penolakan, keduanya tidak dapat dibedakan, dan reasons kosong bukan berarti nol penolakan. Hanya agregat, tanpa data baris.",
        "descriptionEn": "Breakdown of the rows rejected by the clean stage per reason for one pipeline run: bronze, silver, quarantine, and per reason the row count, share, quantity, and revenue. The run_id argument is optional (empty = the latest run that has a breakdown). Examples: \"Why were 290 thousand rows rejected?\", \"Biggest rejection reason of the last run.\" Notes: each rejected row has exactly one reason, so rows can be summed across reasons. quarantine (the rejected-rows zone) already includes removed duplicates, and bronze = silver + quarantine (an example on the current data: 1,067,371 = 776,579 + 290,792; not a guarantee). quantity is a whole-number string without scale (e.g. \"951648\"); revenue is a 2-digit decimal string (GBP; can be negative for cancelled invoices). The breakdown only exists when the run recorded it: detailRecorded=false means an older run or a run with no rejections, which cannot be told apart, and empty reasons does not mean zero rejections. Aggregates only, no row data.",
        "readOnly": true,
        "args": [
          {
            "name": "run_id",
            "type": "string",
            "required": false,
            "description": "id run pipeline; kosong = run terbaru yang punya rincian",
            "descriptionEn": "pipeline run id; empty = the latest run that has a breakdown"
          }
        ],
        "example": {}
      }
    ]
  }
]
