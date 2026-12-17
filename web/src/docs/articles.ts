import type { Lang } from '../i18n/core'

/** Artikel panjang Docs (produk, platform, data). Struktur id dan en wajib sama; dijaga articles.test.ts. */
export type Block =
  | { kind: 'card'; blocks: Block[] }
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'steps'; items: { title: string; text: string }[] }
  | { kind: 'table'; head: string[]; rows: string[][]; monoFirst?: boolean; valueCol?: number }
  | { kind: 'code'; code: string }
  | { kind: 'link'; text: string; href: string }
export type SectionIcon = 'users' | 'database' | 'layout' | 'chart' | 'book' | 'clock' | 'route' | 'shield' | 'stack' | 'plug' | 'terminal' | 'folders' | 'filter' | 'calendar'
export interface Section { heading: string; icon: SectionIcon; blocks: Block[] }
export interface Article { title: string; lead: string; sections: Section[] }
export type ArticleId = 'product' | 'platform' | 'data'

const RUN = `make data          # unduh zip UCI, konversi xlsx ke CSV
make up            # Postgres, MinIO
make run           # bronze, silver, gold (dbt), kontrak, DQ, alert Discord
make dbt-build     # bangun ulang gold
make bi-up         # API BI di http://127.0.0.1:28090
make web-dev       # web di http://localhost:25173
make mcp-run       # konektor MCP di http://127.0.0.1:28091/mcp
make mcp-tunnel    # MCP publik untuk ChatGPT (tunnel, tanpa auth, demo)`

const REPO: [string, string, string][] = [
  ['pipeline/', 'Python: extract, clean, load, quality, notifier', 'Python: extract, clean, load, quality, notifier'],
  ['contracts/', 'kontrak ODCS (*.odcs.yaml)', 'ODCS contracts (*.odcs.yaml)'],
  ['dbt/', 'silver (stg_sales), gold (dimensi, fakta, tabel analitik), retail calendar', 'silver (stg_sales), gold (dimensions, facts, analytic tables), retail calendar'],
  ['api/', 'Go: API GraphQL dan konektor MCP', 'Go: GraphQL API and the MCP connector'],
  ['web/', 'React: dashboard BI dan halaman Docs ini', 'React: the BI dashboard and this Docs page'],
  ['airflow/', 'DAG orkestrasi', 'orchestration DAG'],
  ['diagrams/', 'diagram arsitektur', 'architecture diagrams'],
]

export const ARTICLES: Record<Lang, Record<ArticleId, Article>> = {
  id: {
    product: {
      title: 'Online Retail II',
      lead: 'Dashboard BI untuk penjualan ritel online (dataset UCI Online Retail II, Desember 2009 sampai Desember 2011), dibangun di atas data platform kami sendiri.',
      sections: [
        {
          heading: 'Tentang proyek', icon: 'users',
          blocks: [
            { kind: 'p', text: 'Ini adalah Capstone Project Advanced Data Engineer FSB. Online Retail II adalah data platform dan dashboard BI penjualan ritel online yang kami bangun dari ujung ke ujung: pipeline data lake, pemodelan dbt, kontrak data, API, web, dan konektor MCP.' },
            {
              kind: 'card',
              blocks: [
                { kind: 'p', text: 'Kelompok: Group 1 DE Advanced. Anggota:' },
                { kind: 'list', items: ['Aji', 'Fahmi', 'Nurochman', 'Farid'] },
              ],
            },
          ],
        },
        {
          heading: 'Sumber data', icon: 'database',
          blocks: [
            { kind: 'p', text: 'Dataset berasal dari UCI Machine Learning Repository, Online Retail II (transaksi toko ritel online di Inggris, Desember 2009 sampai Desember 2011).' },
            { kind: 'link', text: 'archive.ics.uci.edu/dataset/502/online+retail+ii', href: 'https://archive.ics.uci.edu/dataset/502/online+retail+ii' },
          ],
        },
        {
          heading: 'Yang bisa dilakukan', icon: 'layout',
          blocks: [
            {
              kind: 'table',
              head: ['Halaman', 'Isi'],
              rows: [
                ['Produk', 'Produk terlaris menurut revenue, unit, pesanan, atau pelanggan, dengan penanda pembelian massal dan detail "sering dibeli bersama".'],
                ['Overview', 'KPI dengan delta tahun lalu, tren bulanan, kuartal, atau tahunan, segmentasi RFM, revenue per negara, produk teratas, dan peta heksagon. Filter rentang tanggal (kalender retail) dan negara.'],
                ['Analytics', 'Keranjang belanja (pasangan produk dengan support, confidence, lift), prakiraan sisa tahun, jembatan pertumbuhan YoY, dan transisi segmen RFM antar kuartal.'],
                ['Negara', 'Sorotan portofolio, revenue per benua, klaster negara, tabel perbandingan, dan profil satu negara.'],
                ['Pelanggan', 'Pelanggan baru dan returning per periode, retensi per negara, dan ringkasan segmen RFM.'],
                ['Pipeline & DQ', 'Status run pipeline dan hasil cek kualitas data.'],
                ['Katalog Data', 'Tabel mart dan kontrak data (kolom, tipe, aturan kualitas) beserta alur lapisan data.'],
                ['Kalender', 'Kalender retail NRF per tahun dan pola, dengan penanda batas data.'],
                ['Docs', 'Halaman ini: produk, platform, definisi data, dan konektor MCP.'],
              ],
            },
            { kind: 'p', text: 'Di luar dashboard, konektor MCP membiarkan pengguna menanyakan data yang sama dari klien LLM miliknya sendiri, termasuk ChatGPT (25 tool read-only, termasuk search dan fetch).' },
          ],
        },
        {
          heading: 'Angka pada data asli', icon: 'chart',
          blocks: [
            {
              kind: 'table',
              head: ['Ukuran', 'Nilai'],
              valueCol: 1,
              rows: [
                ['Revenue total', '£17.068.582,72'],
                ['Baris bersih (silver)', '776.579'],
                ['Baris sumber (bronze)', '1.067.371'],
                ['Baris ditolak (quarantine)', '290.792'],
                ['Pelanggan teridentifikasi', '5.852'],
                ['Rentang data', '2009-12-01 sampai 2011-12-09'],
              ],
            },
            { kind: 'p', text: 'Revenue yang dilaporkan API sama dengan jumlah revenue di tabel fakta, dan bronze sama dengan silver ditambah quarantine.' },
          ],
        },
        {
          heading: 'Cara membaca angkanya', icon: 'book',
          blocks: [
            {
              kind: 'list',
              items: [
                'Semua uang dalam GBP (£), mata uang sumber dataset.',
                'Awal dan akhir rentang data adalah periode parsial dan ditandai, bukan disembunyikan.',
                'Delta tahun lalu tampil "–" bila tidak ada data tahun sebelumnya.',
                'Prakiraan sisa tahun hanya punya satu tahun basis, jadi bacalah sebagai perkiraan, bukan janji.',
                'Segmentasi RFM dihitung atas seluruh data dan tidak mengikuti filter tanggal atau negara.',
              ],
            },
          ],
        },
        {
          heading: 'Belum ada', icon: 'clock',
          blocks: [
            {
              kind: 'list',
              items: [
                'Klaster pelanggan dan model churn.',
                'Alert Discord ke kanal tim: tes black-box siap (make test-discord) dan butuh URL webhook di .env.',
                'Konektor MCP untuk ChatGPT memakai tunnel publik tanpa auth di https://mcp-retail.catetin.ai dengan path rahasia (khusus demo, make mcp-tunnel); belum punya OAuth dan belum dicoba dari Claude Desktop atau Claude.ai.',
              ],
            },
          ],
        },
      ],
    },
    platform: {
      title: 'Yang kita bangun',
      lead: 'Pipeline data lake medallion (bronze, silver, gold) dari file sumber sampai dashboard. Tiap tahap idempotent dan bisa direkonsiliasi.',
      sections: [
        {
          heading: 'Alur data', icon: 'route',
          blocks: [
            {
              kind: 'steps',
              items: [
                { title: 'Extract', text: 'Xlsx UCI dikonversi sekali ke CSV. CSV disimpan apa adanya di MinIO zona bronze, immutable, dengan SHA-256.' },
                { title: 'Clean', text: 'Python (polars, pyarrow) membersihkan data. Hasilnya Parquet per bulan di zona silver; baris ditolak masuk zona quarantine dengan satu alasan.' },
                { title: 'Load', text: 'Parquet silver dimuat ke PostgreSQL schema silver: hapus per partisi bulan lalu sisipkan, dalam satu transaksi.' },
                { title: 'Transform', text: 'dbt membangun lapisan gold (dimensi, fakta, ringkasan) dari view silver stg_sales, lengkap dengan tes.' },
                { title: 'Serve', text: 'API Go GraphQL read-only (role bi_readonly pada schema gold dan ops) melayani web React dan konektor MCP.' },
                { title: 'Orkestrasi', text: 'Airflow menjalankan tahap-tahap itu dan mengirim alert Discord (sukses hijau, peringatan kuning, gagal merah).' },
              ],
            },
          ],
        },
        {
          heading: 'Jaminan kualitas', icon: 'shield',
          blocks: [
            {
              kind: 'list',
              items: [
                'Idempotent: menjalankan dua kali menghasilkan data identik.',
                'Rekonsiliasi: bronze = silver + quarantine (1.067.371 = 776.579 + 290.792), dan total revenue cocok antar tahap.',
                'Kontrak data ODCS ditulis lebih dulu (contract-first) dan divalidasi otomatis; 1 kontrak bronze, 2 kontrak silver, dan 24 kontrak gold lulus pada run terakhir.',
                '18 cek kualitas data lulus; tes dbt lulus (PASS=287).',
                'API memakai role Postgres read-only; alert tidak memuat Customer ID atau data baris.',
              ],
            },
          ],
        },
        {
          heading: 'Teknologi', icon: 'stack',
          blocks: [
            {
              kind: 'table',
              head: ['Lapisan', 'Teknologi'],
              rows: [
                ['Pipeline', 'Python 3.12 dan uv'],
                ['Data lake', 'MinIO'],
                ['Warehouse', 'PostgreSQL 16'],
                ['Transformasi', 'dbt-postgres'],
                ['Kontrak data', 'ODCS dan datacontract-cli'],
                ['Orkestrasi', 'Airflow 2.x'],
                ['API', 'Go dan gqlgen (GraphQL)'],
                ['Web', 'React, TypeScript, Vite, Chakra UI v3'],
                ['Konektor', 'Go, Model Context Protocol (go-sdk)'],
                ['Infra', 'Docker Compose'],
              ],
            },
          ],
        },
        {
          heading: 'Port lokal', icon: 'plug',
          blocks: [
            {
              kind: 'table',
              head: ['Layanan', 'Alamat'],
              valueCol: 1,
              rows: [
                ['Postgres', '127.0.0.1:15432'],
                ['MinIO', '127.0.0.1:19000 (konsol 19001)'],
                ['API BI', '127.0.0.1:28090'],
                ['Konektor MCP', '127.0.0.1:28091'],
                ['Web (dev)', '127.0.0.1:25173'],
                ['Airflow', '127.0.0.1:28088'],
              ],
            },
          ],
        },
        { heading: 'Menjalankan', icon: 'terminal', blocks: [{ kind: 'code', code: RUN }] },
        {
          heading: 'Struktur repo', icon: 'folders',
          blocks: [{ kind: 'table', head: ['Folder', 'Isi'], monoFirst: true, rows: REPO.map(([a, b]) => [a, b]) }],
        },
      ],
    },
    data: {
      title: 'Data dan definisi',
      lead: 'Dari mana data berasal, bagaimana dibersihkan, dan apa arti istilah yang dipakai di dashboard dan konektor.',
      sections: [
        {
          heading: 'Dataset', icon: 'database',
          blocks: [
            { kind: 'p', text: 'UCI Online Retail II: sekitar 1,06 juta baris transaksi, 2009-12-01 sampai 2011-12-09. Kolomnya Invoice, StockCode, Description, Quantity, InvoiceDate, Price, Customer ID, dan Country. Pipeline tidak membaca xlsx; xlsx dikonversi sekali ke CSV dengan semua kolom sebagai teks, dan pengetikan baru terjadi di tahap clean.' },
            {
              kind: 'table',
              head: ['Zona', 'Isi'],
              monoFirst: true,
              rows: [
                ['bronze/', 'CSV sumber, immutable, dengan SHA-256'],
                ['silver/sales/', 'Parquet per bulan (year=YYYY/month=MM)'],
                ['quarantine/sales/', 'baris yang ditolak beserta alasannya'],
                ['bronze.sales_raw', 'salinan CSV bronze di Postgres (teks apa adanya), untuk penelusuran SQL'],
                ['silver.quarantine', 'baris ditolak di Postgres dengan satu reject_reason'],
              ],
            },
          ],
        },
        {
          heading: 'Aturan pembersihan', icon: 'filter',
          blocks: [
            { kind: 'p', text: 'Aturan berurutan dan satu baris hanya mendapat satu alasan pertama, supaya rekonsiliasi tidak menghitung ganda. StockCode dinormalisasi (UPPER, TRIM) sebelum dedup dan agregasi, dan revenue memakai NUMERIC(14,2), bukan float.' },
            {
              kind: 'table',
              head: ['Alasan penolakan', 'Baris'],
              valueCol: 1,
              monoFirst: true,
              rows: [
                ['missing_customer_id', '238.800'],
                ['duplicate_row', '26.125'],
                ['cancelled_invoice', '19.494'],
                ['non_positive_quantity', '3.457'],
                ['non_product_code', '2.846'],
                ['non_positive_price', '70'],
              ],
            },
            { kind: 'p', text: 'Jumlahnya 290.792. Rincian per alasan hanya ada untuk run yang merekamnya; untuk run terbaru ini adalah backfill dari eksekusi tahap clean atas bronze yang sama.' },
          ],
        },
        {
          heading: 'Dua konsep waktu', icon: 'calendar',
          blocks: [
            {
              kind: 'table',
              head: ['Konsep', 'Arti'],
              rows: [
                ['FY (fiscal year)', 'Berbasis bulan di dim_date (kolom fiscal_*), dimulai 1 April secara bawaan dan bisa dikonfigurasi.'],
                ['TR (Tahun Retail)', 'Kalender retail NRF 4-5-4 di dim_retail_calendar (kolom retail_*), 52 atau 53 minggu.'],
              ],
            },
            { kind: 'p', text: 'Tahun retail dalam data: TR 2009 = 2009-02-01 sampai 2010-01-30, TR 2010 = 2010-01-31 sampai 2011-01-29, TR 2011 = 2011-01-30 sampai 2012-01-28. Pemilih tanggal di dashboard memakai kalender retail.' },
          ],
        },
        {
          heading: 'Definisi pelanggan dan produk', icon: 'users',
          blocks: [
            {
              kind: 'list',
              items: [
                'Hanya pelanggan teridentifikasi (punya Customer ID) yang dihitung sebagai pelanggan.',
                'Negara pelanggan = negara transaksi pertama; tepat satu negara per pelanggan.',
                'Pelanggan baru pada suatu periode = pesanan pertamanya jatuh di periode itu; returning = sudah membeli sebelumnya dan membeli lagi di periode itu. Periode adalah bulan atau kuartal kalender.',
                'Enam segmen RFM: Champions, Pelanggan setia, Pelanggan baru, Perlu perhatian, Berisiko, dan Hilang.',
                'Negara dengan kurang dari 10 pelanggan ditandai data tipis.',
                'Produk "bulkDriven": satu invoice menyumbang setidaknya separuh dari seluruh unit produk itu.',
              ],
            },
          ],
        },
      ],
    },
  },
  en: {
    product: {
      title: 'Online Retail II',
      lead: 'A BI dashboard for online retail sales (the UCI Online Retail II dataset, December 2009 to December 2011), built on our own data platform.',
      sections: [
        {
          heading: 'About the project', icon: 'users',
          blocks: [
            { kind: 'p', text: 'This is the Advanced Data Engineer FSB Capstone Project. Online Retail II is an online retail sales data platform and BI dashboard that we built end to end: a data lake pipeline, dbt modelling, data contracts, an API, a web app, and an MCP connector.' },
            {
              kind: 'card',
              blocks: [
                { kind: 'p', text: 'Group: Group 1 DE Advanced. Members:' },
                { kind: 'list', items: ['Aji', 'Fahmi', 'Nurochman', 'Farid'] },
              ],
            },
          ],
        },
        {
          heading: 'Data source', icon: 'database',
          blocks: [
            { kind: 'p', text: 'The dataset comes from the UCI Machine Learning Repository, Online Retail II (transactions of a UK online retail store, December 2009 to December 2011).' },
            { kind: 'link', text: 'archive.ics.uci.edu/dataset/502/online+retail+ii', href: 'https://archive.ics.uci.edu/dataset/502/online+retail+ii' },
          ],
        },
        {
          heading: 'What you can do', icon: 'layout',
          blocks: [
            {
              kind: 'table',
              head: ['Page', 'Contents'],
              rows: [
                ['Products', 'Best-selling products by revenue, units, orders, or customers, with a bulk-purchase flag and an "often bought together" detail.'],
                ['Overview', 'KPIs with last-year deltas, a monthly, quarterly or yearly trend, RFM segmentation, revenue by country, top products, and a hexagon map. Filters by date range (retail calendar) and country.'],
                ['Analytics', 'Market basket (product pairs with support, confidence, lift), a rest-of-year forecast, a YoY growth bridge, and RFM segment transitions between quarters.'],
                ['Countries', 'Portfolio highlights, revenue by continent, country clusters, a comparison table, and a single-country profile.'],
                ['Customers', 'New and returning customers per period, retention by country, and an RFM segment summary.'],
                ['Pipeline & DQ', 'Pipeline run status and data quality check results.'],
                ['Data Catalog', 'Mart tables and data contracts (columns, types, quality rules) with the data layer flow.'],
                ['Calendar', 'The NRF retail calendar per year and pattern, with data-limit markers.'],
                ['Docs', 'This page: the product, the platform, data definitions, and the MCP connector.'],
              ],
            },
            { kind: 'p', text: 'Beyond the dashboard, the MCP connector lets users ask about the same data from an LLM client of their own, including ChatGPT (25 read-only tools, including search and fetch).' },
          ],
        },
        {
          heading: 'Numbers on the real data', icon: 'chart',
          blocks: [
            {
              kind: 'table',
              head: ['Measure', 'Value'],
              valueCol: 1,
              rows: [
                ['Total revenue', '£17,068,582.72'],
                ['Clean rows (silver)', '776,579'],
                ['Source rows (bronze)', '1,067,371'],
                ['Rejected rows (quarantine)', '290,792'],
                ['Identified customers', '5,852'],
                ['Data range', '2009-12-01 to 2011-12-09'],
              ],
            },
            { kind: 'p', text: 'The revenue the API reports equals the sum of revenue in the fact table, and bronze equals silver plus quarantine.' },
          ],
        },
        {
          heading: 'How to read the numbers', icon: 'book',
          blocks: [
            {
              kind: 'list',
              items: [
                'All money is in GBP (£), the dataset source currency.',
                'The start and end of the data range are partial periods and are flagged, not hidden.',
                'The last-year delta shows "–" when there is no earlier-year data.',
                'The rest-of-year forecast has only one base year, so read it as an estimate, not a promise.',
                'RFM segmentation is computed over all data and does not follow the date or country filters.',
              ],
            },
          ],
        },
        {
          heading: 'Not built yet', icon: 'clock',
          blocks: [
            {
              kind: 'list',
              items: [
                'Customer clustering and a churn model.',
                'Discord alerts to the team channel: the black-box tests are ready (make test-discord) and need a webhook URL in .env.',
                'The MCP connector for ChatGPT uses a public tunnel without auth at https://mcp-retail.catetin.ai with a secret path (demo only, make mcp-tunnel); it has no OAuth yet and has not been tried from Claude Desktop or Claude.ai.',
              ],
            },
          ],
        },
      ],
    },
    platform: {
      title: 'What we build',
      lead: 'A medallion data lake pipeline (bronze, silver, gold) from the source file to the dashboard. Every stage is idempotent and reconcilable.',
      sections: [
        {
          heading: 'Data flow', icon: 'route',
          blocks: [
            {
              kind: 'steps',
              items: [
                { title: 'Extract', text: 'The UCI xlsx is converted once to CSV. The CSV is stored as-is in the MinIO bronze zone, immutable, with a SHA-256.' },
                { title: 'Clean', text: 'Python (polars, pyarrow) cleans the data. The result is monthly Parquet in the silver zone; rejected rows go to the quarantine zone with one reason each.' },
                { title: 'Load', text: 'Silver Parquet is loaded into the PostgreSQL silver schema: delete per monthly partition then insert, in one transaction.' },
                { title: 'Transform', text: 'dbt builds the gold layer (dimensions, facts, summaries) from the silver stg_sales view, with tests.' },
                { title: 'Serve', text: 'A read-only Go GraphQL API (the bi_readonly role on the gold and ops schemas) serves the React web app and the MCP connector.' },
                { title: 'Orchestration', text: 'Airflow runs those stages and sends Discord alerts (green for success, yellow for warnings, red for failures).' },
              ],
            },
          ],
        },
        {
          heading: 'Quality guarantees', icon: 'shield',
          blocks: [
            {
              kind: 'list',
              items: [
                'Idempotent: running twice produces identical data.',
                'Reconciliation: bronze = silver + quarantine (1,067,371 = 776,579 + 290,792), and total revenue matches across stages.',
                'ODCS data contracts are written first (contract-first) and validated automatically; 1 bronze contract, 2 silver contracts and 24 gold contracts passed on the latest run.',
                '18 data quality checks pass; dbt tests pass (PASS=287).',
                'The API uses a read-only Postgres role; alerts never carry a Customer ID or row data.',
              ],
            },
          ],
        },
        {
          heading: 'Stack', icon: 'stack',
          blocks: [
            {
              kind: 'table',
              head: ['Layer', 'Technology'],
              rows: [
                ['Pipeline', 'Python 3.12 and uv'],
                ['Data lake', 'MinIO'],
                ['Warehouse', 'PostgreSQL 16'],
                ['Transformation', 'dbt-postgres'],
                ['Data contracts', 'ODCS and datacontract-cli'],
                ['Orchestration', 'Airflow 2.x'],
                ['API', 'Go and gqlgen (GraphQL)'],
                ['Web', 'React, TypeScript, Vite, Chakra UI v3'],
                ['Connector', 'Go, Model Context Protocol (go-sdk)'],
                ['Infra', 'Docker Compose'],
              ],
            },
          ],
        },
        {
          heading: 'Local ports', icon: 'plug',
          blocks: [
            {
              kind: 'table',
              head: ['Service', 'Address'],
              valueCol: 1,
              rows: [
                ['Postgres', '127.0.0.1:15432'],
                ['MinIO', '127.0.0.1:19000 (console 19001)'],
                ['BI API', '127.0.0.1:28090'],
                ['MCP connector', '127.0.0.1:28091'],
                ['Web (dev)', '127.0.0.1:25173'],
                ['Airflow', '127.0.0.1:28088'],
              ],
            },
          ],
        },
        { heading: 'Running it', icon: 'terminal', blocks: [{ kind: 'code', code: RUN.replace('unduh zip UCI, konversi xlsx ke CSV', 'download the UCI zip, convert xlsx to CSV').replace('bronze, silver, gold (dbt), kontrak, DQ, alert Discord', 'bronze, silver, gold (dbt), contracts, DQ, Discord alert').replace('MCP publik untuk ChatGPT (tunnel, tanpa auth, demo)', 'public MCP for ChatGPT (tunnel, no auth, demo)').replace('bangun ulang gold', 'rebuild gold').replace('API BI di', 'BI API at').replace('web di', 'web at').replace('konektor MCP di', 'MCP connector at') }] },
        {
          heading: 'Repo layout', icon: 'folders',
          blocks: [{ kind: 'table', head: ['Folder', 'Contents'], monoFirst: true, rows: REPO.map(([a, , c]) => [a, c]) }],
        },
      ],
    },
    data: {
      title: 'Data and definitions',
      lead: 'Where the data comes from, how it is cleaned, and what the terms used in the dashboard and connector mean.',
      sections: [
        {
          heading: 'Dataset', icon: 'database',
          blocks: [
            { kind: 'p', text: 'UCI Online Retail II: about 1.06 million transaction rows, 2009-12-01 to 2011-12-09. Columns are Invoice, StockCode, Description, Quantity, InvoiceDate, Price, Customer ID and Country. The pipeline never reads the xlsx; it is converted once to CSV with every column as text, and typing only happens in the clean stage.' },
            {
              kind: 'table',
              head: ['Zone', 'Contents'],
              monoFirst: true,
              rows: [
                ['bronze/', 'source CSV, immutable, with a SHA-256'],
                ['silver/sales/', 'monthly Parquet (year=YYYY/month=MM)'],
                ['quarantine/sales/', 'rejected rows with their reason'],
                ['bronze.sales_raw', 'copy of the bronze CSV in Postgres (text as-is), for SQL tracing'],
                ['silver.quarantine', 'rejected rows in Postgres with one reject_reason'],
              ],
            },
          ],
        },
        {
          heading: 'Cleaning rules', icon: 'filter',
          blocks: [
            { kind: 'p', text: 'Rules run in order and a row only gets its first matching reason, so reconciliation never double-counts. StockCode is normalized (UPPER, TRIM) before dedup and aggregation, and revenue uses NUMERIC(14,2), not float.' },
            {
              kind: 'table',
              head: ['Reject reason', 'Rows'],
              valueCol: 1,
              monoFirst: true,
              rows: [
                ['missing_customer_id', '238,800'],
                ['duplicate_row', '26,125'],
                ['cancelled_invoice', '19,494'],
                ['non_positive_quantity', '3,457'],
                ['non_product_code', '2,846'],
                ['non_positive_price', '70'],
              ],
            },
            { kind: 'p', text: 'They add up to 290,792. The per-reason breakdown only exists for runs that recorded it; for the latest run it is a backfill from running the clean stage over the same bronze data.' },
          ],
        },
        {
          heading: 'Two notions of time', icon: 'calendar',
          blocks: [
            {
              kind: 'table',
              head: ['Concept', 'Meaning'],
              rows: [
                ['FY (fiscal year)', 'Month-based in dim_date (fiscal_* columns), starting 1 April by default and configurable.'],
                ['TR (retail year, "Tahun Retail")', 'The NRF 4-5-4 retail calendar in dim_retail_calendar (retail_* columns), 52 or 53 weeks.'],
              ],
            },
            { kind: 'p', text: 'Retail years in the data: TR 2009 = 2009-02-01 to 2010-01-30, TR 2010 = 2010-01-31 to 2011-01-29, TR 2011 = 2011-01-30 to 2012-01-28. The dashboard date picker uses the retail calendar.' },
          ],
        },
        {
          heading: 'Customer and product definitions', icon: 'users',
          blocks: [
            {
              kind: 'list',
              items: [
                'Only identified customers (with a Customer ID) count as customers.',
                'Customer country = the country of their first transaction; exactly one country per customer.',
                'A new customer in a period = their first order falls in that period; returning = bought before and bought again in that period. Periods are calendar months or quarters.',
                'Six RFM segments: Champions, Loyal customers, New customers, Needs attention, At risk, and Lost.',
                'Countries with fewer than 10 customers are flagged as thin data.',
                'A "bulkDriven" product: a single invoice contributes at least half of all units of that product.',
              ],
            },
          ],
        },
      ],
    },
  },
}
