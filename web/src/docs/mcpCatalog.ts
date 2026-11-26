// DIBANGKITKAN oleh web/scripts/gen-mcp-catalog.mjs dari tools/list server MCP (make docs-gen). Jangan diedit tangan.
export interface DocArg { name: string; type: string; required: boolean; description: string }
export interface DocTool { name: string; description: string; readOnly: boolean; args: DocArg[]; example: Record<string, unknown> }
export interface DocGroup { id: 'summary' | 'products' | 'countries' | 'customers' | 'analytics' | 'pipeline'; tools: DocTool[] }

export const MCP_CATALOG: DocGroup[] = [
  {
    "id": "summary",
    "tools": [
      {
        "name": "get_data_coverage",
        "description": "Mengembalikan rentang data yang tersedia (dataFrom, dataTo), apakah ujungnya parsial, dan catatan batas data. Juga memuat rfmSnapshots (tanggal potret RFM kuartalan: snapshotDate, retailYear, retailQuarter) yang dipakai get_segment_transitions. Panggil lebih dulu bila perlu tahu periode apa yang bisa ditanyakan. Contoh: \"Data mencakup periode apa?\", \"Apakah data tahun 2011 lengkap?\". Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_kpis",
        "description": "KPI penjualan (revenue, pesanan, unit, pelanggan, nilai pesanan rata-rata) beserta perubahan tahun lalu (yoy) untuk rentang tanggal dan negara tertentu. Contoh: \"Berapa revenue 2011?\", \"Berapa pelanggan di Germany?\". Tanpa filter berarti seluruh data. Revenue berupa string desimal GBP; jangan dibulatkan. Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara"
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
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara"
          },
          {
            "name": "grain",
            "type": "string",
            "required": false,
            "description": "MONTH, QUARTER, YEAR, atau WEEK_RETAIL (bawaan MONTH)"
          }
        ],
        "example": {
          "grain": "QUARTER",
          "countries": [
            "Germany"
          ]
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
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "countries",
            "type": "string[]",
            "required": false,
            "description": "maks 50 nama negara"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah produk 1 sampai 50 (bawaan 8)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "revenue, units, orders, atau customers (bawaan revenue)"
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
        "readOnly": true,
        "args": [
          {
            "name": "entity",
            "type": "string",
            "required": true,
            "description": "product atau country"
          },
          {
            "name": "a_from",
            "type": "string",
            "required": true,
            "description": "awal jendela A, YYYY-MM-DD"
          },
          {
            "name": "a_to",
            "type": "string",
            "required": true,
            "description": "akhir jendela A, YYYY-MM-DD"
          },
          {
            "name": "b_from",
            "type": "string",
            "required": true,
            "description": "awal jendela B, YYYY-MM-DD"
          },
          {
            "name": "b_to",
            "type": "string",
            "required": true,
            "description": "akhir jendela B, YYYY-MM-DD"
          },
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "menyaring produk ke satu negara (hanya untuk entity=product)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "diff, pct, revenue_b, atau rank_change (bawaan diff)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah baris 1 sampai 100 (bawaan 20)"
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
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD (opsional)"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD (opsional)"
          },
          {
            "name": "sort",
            "type": "string",
            "required": false,
            "description": "LIFT (bawaan), PAIR_ORDERS, atau CONFIDENCE"
          },
          {
            "name": "min_pair_orders",
            "type": "integer",
            "required": false,
            "description": "minimal jumlah pesanan berpasangan, 1 atau lebih (bawaan 30)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah pasangan 1 sampai 100 (bawaan 20)"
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
        "readOnly": true,
        "args": [
          {
            "name": "stock_code",
            "type": "string",
            "required": true,
            "description": "kode produk (StockCode), wajib"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD (opsional)"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD (opsional)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah produk 1 sampai 100 (bawaan 5)"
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
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "continent",
            "type": "string",
            "required": false,
            "description": "nama benua untuk menyaring (opsional)"
          }
        ],
        "example": {
          "continent": "Europe"
        }
      },
      {
        "name": "get_top_countries",
        "description": "Negara teratas menurut metrik (revenue, orders, aov, growth, customers). Growth mengecualikan negara data tipis atau tanpa yoy. Contoh: \"5 negara dengan revenue tertinggi?\", \"Negara mana tumbuh paling cepat?\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "metric",
            "type": "string",
            "required": false,
            "description": "revenue, orders, aov, growth, atau customers (bawaan revenue)"
          },
          {
            "name": "limit",
            "type": "integer",
            "required": false,
            "description": "jumlah negara 1 sampai 50 (bawaan 5)"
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
        "readOnly": true,
        "args": [
          {
            "name": "country",
            "type": "string",
            "required": true,
            "description": "nama negara persis seperti di data, mis. Germany"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          }
        ],
        "example": {
          "country": "Germany"
        }
      },
      {
        "name": "compare_countries",
        "description": "Bandingkan 1 sampai 10 negara berdampingan; nama yang tidak ditemukan dilaporkan di data.missing. Contoh: \"Bandingkan Germany dan France.\" Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09.",
        "readOnly": true,
        "args": [
          {
            "name": "countries",
            "type": "string[]",
            "required": true,
            "description": "1 sampai 10 nama negara"
          },
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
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
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "exclude_uk",
            "type": "boolean",
            "required": false,
            "description": "true untuk menghitung tanpa United Kingdom"
          }
        ],
        "example": {
          "exclude_uk": true
        }
      },
      {
        "name": "get_country_retention",
        "description": "Retensi pelanggan per negara: jumlah pelanggan, pelanggan repeat, repeatRatePct, pesanan per pelanggan, dan sebaran segmen RFM. Argumen country opsional menyaring ke satu negara; negara yang tidak ada menghasilkan galat. Contoh: \"Negara mana yang pelanggannya paling sering kembali?\", \"Retensi Germany.\" Catatan: data statis atas seluruh periode (tanpa filter tanggal); negara = negara transaksi pertama pelanggan; repeat = pelanggan dengan 2 pesanan atau lebih; segmen adalah segmen RFM global pelanggan negara itu; revenue segmen dalam GBP (£). Negara dengan kurang dari 10 pelanggan ditandai data tipis (provenance.thinCountries). \"Unspecified\" adalah negara semu dari sumber dan dihitung seperti negara lain. Data berakhir 2011-12-09 (tersensor di kanan), jadi repeat rate pelanggan yang baru bergabung terkesan rendah. Hanya pelanggan teridentifikasi.",
        "readOnly": true,
        "args": [
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "satu nama negara (tidak peka huruf besar); kosong = semua negara"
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
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_segment_transitions",
        "description": "Matriks perpindahan pelanggan antar segmen RFM di antara dua potret kuartalan (flows: dari, ke, jumlah pelanggan; NEW_ENTRANT untuk pelanggan baru). from dan to (YYYY-MM-DD) harus tanggal potret yang ada; kosongkan keduanya untuk memakai dua potret terakhir. Contoh: \"Berapa Champions yang turun jadi Berisiko kuartal lalu?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal potret awal YYYY-MM-DD; kosong bersama to berarti dua potret terakhir"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal potret akhir YYYY-MM-DD; kosong bersama from berarti dua potret terakhir"
          }
        ],
        "example": {}
      },
      {
        "name": "get_new_customers",
        "description": "Pelanggan baru dan pelanggan lama (returning) per periode kalender dan per negara. Argumen: from, to (YYYY-MM-DD, opsional), country (satu negara, opsional), grain month (bawaan) atau quarter. data.rows berisi {periodStart, country, newCustomers, returningCustomers}; data.totals.newCustomers menjumlahkan pelanggan baru di seluruh baris. Contoh: \"Berapa pelanggan baru per kuartal di 2011?\", \"Pelanggan baru Germany per bulan.\" Catatan: negara = negara transaksi pertama pelanggan (pelanggan lintas negara dihitung sekali); periode adalah kalender (bulan atau kuartal), bukan kalender retail. Tidak ada baris untuk (periode, negara) tanpa pelanggan baru maupun lama, jadi baris yang hilang berarti 0; kuartal yang hanya punya pelanggan lama tetap punya baris dengan newCustomers=0. returningCustomers adalah pelanggan berbeda di periode itu dan TIDAK boleh dijumlahkan antar baris atau antar grain (angka kuartal bukan jumlah tiga bulannya), karena itu totals hanya memuat newCustomers. Periode 2009-12 mencakup pelanggan yang pertama kali terlihat pada hari pertama data (2009-12-01), sehingga sebagian mungkin sudah menjadi pelanggan sebelum data. \"Unspecified\" adalah negara semu dari sumber. Pelanggan aktif tidak sama dengan pelanggan baru. Hanya pelanggan teridentifikasi (ber-Customer ID) yang dihitung. Data 2009-12-01 s/d 2011-12-09, jadi periode terakhir (2011-12) parsial (lihat provenance.partialPeriods). from atau to di tengah bulan/kuartal menyertakan seluruh periode yang memuatnya (provenance.from/to hanya mengulang filter atau batas data). Tanpa filter negara, grain=month mengembalikan sekitar 540 baris; untuk pertanyaan luas pakai grain=quarter atau isi country.",
        "readOnly": true,
        "args": [
          {
            "name": "from",
            "type": "string",
            "required": false,
            "description": "tanggal awal YYYY-MM-DD"
          },
          {
            "name": "to",
            "type": "string",
            "required": false,
            "description": "tanggal akhir YYYY-MM-DD"
          },
          {
            "name": "country",
            "type": "string",
            "required": false,
            "description": "satu nama negara (negara transaksi pertama pelanggan); kosong = semua negara"
          },
          {
            "name": "grain",
            "type": "string",
            "required": false,
            "description": "month atau quarter (bawaan month)"
          }
        ],
        "example": {
          "country": "United Kingdom",
          "grain": "quarter"
        }
      }
    ]
  },
  {
    "id": "analytics",
    "tools": [
      {
        "name": "get_growth_bridge",
        "description": "Jembatan pertumbuhan revenue tahun-ke-tahun (dekomposisi LMDI) pada minggu retail yang sama: kontribusi pelanggan, frekuensi, unit per pesanan, dan harga per unit. Tanpa argumen. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil tetap sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Apa pendorong pertumbuhan revenue tahun ini?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
        "readOnly": true,
        "args": [],
        "example": {}
      },
      {
        "name": "get_year_forecast",
        "description": "Prakiraan total revenue tahun retail berjalan (actualToDate, projectedTotal, pita low/high, titik mingguan). Ini PERKIRAAN dari satu tahun basis (lihat basisYear) memakai rasio musiman, bukan janji; pita lebar. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Berapa prakiraan revenue akhir tahun?\". Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP.",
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
        "description": "Riwayat run pipeline data (task, status, waktu mulai/selesai, jumlah baris raw, processed, rejected). last 1 sampai 50 (bawaan 10). Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah pipeline terakhir berhasil?\", \"Berapa baris ditolak di run terakhir?\".",
        "readOnly": true,
        "args": [
          {
            "name": "last",
            "type": "integer",
            "required": false,
            "description": "jumlah run terakhir 1 sampai 50 (bawaan 10)"
          }
        ],
        "example": {
          "last": 5
        }
      },
      {
        "name": "get_data_quality",
        "description": "Hasil cek kualitas data (checkName, status, expected, actual) untuk satu run; tanpa run_id memakai run terbaru. Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah ada cek kualitas yang gagal?\".",
        "readOnly": true,
        "args": [
          {
            "name": "run_id",
            "type": "string",
            "required": false,
            "description": "ID run; kosong berarti run terbaru"
          }
        ],
        "example": {}
      },
      {
        "name": "get_rejects_by_reason",
        "description": "Rincian baris yang ditolak tahap clean per alasan untuk satu run pipeline: raw, processed, rejected, dan per alasan jumlah baris, porsi, kuantitas, serta revenue. Argumen run_id opsional (kosong = run terbaru yang punya rincian). Contoh: \"Kenapa 290 ribu baris ditolak?\", \"Alasan penolakan terbesar run terakhir.\" Catatan: tiap baris ditolak hanya punya satu alasan, jadi rows antar alasan bisa dijumlahkan. rejected sudah mencakup duplikat yang dibuang, dan raw = processed + rejected (contoh pada data saat ini: 1.067.371 = 776.579 + 290.792; bukan jaminan). quantity berupa string angka utuh tanpa skala (mis. \"951648\"); revenue berupa string desimal 2 angka (GBP; bisa negatif untuk invoice batal). Rincian hanya ada bila run merekamnya: detailRecorded=false berarti run lama atau run tanpa penolakan, keduanya tidak dapat dibedakan, dan reasons kosong bukan berarti nol penolakan. Hanya agregat, tanpa data baris.",
        "readOnly": true,
        "args": [
          {
            "name": "run_id",
            "type": "string",
            "required": false,
            "description": "id run pipeline; kosong = run terbaru yang punya rincian"
          }
        ],
        "example": {}
      }
    ]
  }
]
