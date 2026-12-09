package store

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"

	"capstone/bi-api/internal/graph/model"
)

// Batas argumen first pada topProducts. Di luar rentang ini ditolak (BAD_USER_INPUT), tidak di-clamp.
const (
	MinTopProducts = 1
	MaxTopProducts = 50
)

// serviceCodePatterns adalah satu-satunya daftar kode non-barang (ongkir, biaya, voucher, penyesuaian)
// yang dikecualikan dari topProducts bila excludeServiceCodes = true (spec keputusan 4).
// Pencocokan memakai UPPER(TRIM(stock_code)) di SQL (tidak bergantung pada normalisasi hulu);
// stock_code NULL diperlakukan sebagai string kosong sehingga barisnya tetap tampil (bukan hilang diam-diam
// karena NOT(NULL)).
//
// PERHATIAN: daftar ini BUKAN salinan NON_PRODUCT_CODES di pipeline Python
// (pipeline/src/retail_pipeline/clean.py). Daftar Python adalah aturan REJECT pada tahap clean dan
// juga membuang PADS/TEST001/TEST002; daftar Go ini adalah filter TAMPILAN dan menambah awalan
// GIFT_*, DCGS*, dan ADJUST*. Pada snapshot data 2011-12-09 tidak ada produk di marts.dim_product yang cocok dengan daftar
// ini (diperiksa dengan query; lihat TestServiceCodesAbsentFromRealMarts). GIFT_*/DCGS* tidak ada di
// clean.py, tetapi barisnya tidak sampai ke marts. Filter Go ini adalah jaring pengaman defensif yang
// bisa mulai berpengaruh bila data berubah. Kedua daftar bertujuan berbeda dan
// TIDAK boleh "direkonsiliasi" secara mekanis (menyamakan keduanya mengubah salah satu perilaku).
var serviceCodePatterns = struct {
	Exact    []string // kode persis
	Prefixes []string // awalan (dicocokkan dengan starts_with, bukan LIKE, sehingga "_" tidak jadi wildcard)
}{
	Exact:    []string{"POST", "DOT", "M", "D", "C2", "S", "B", "AMAZONFEE", "BANK CHARGES", "CRUK"},
	Prefixes: []string{"ADJUST", "GIFT_", "DCGS"},
}

// Querier adalah bagian pgx yang dipakai query ini (pool atau transaksi).
type Querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// productSortExpr: ekspresi ORDER BY per ProductSort (daftar tetap; nilai sort tidak pernah masuk SQL mentah).
var productSortExpr = map[model.ProductSort]string{
	model.ProductSortRevenue:   "revenue",
	model.ProductSortUnits:     "units",
	model.ProductSortOrders:    "orders",
	model.ProductSortCustomers: "customers",
}

// productExcludeSQL: predikat kode layanan atas alias p (dim_product); $flag, $exact, $prefixes adalah nomor parameter.
func productExcludeSQL(flag, exact, prefixes int) string {
	return fmt.Sprintf(`NOT ($%d::boolean AND (COALESCE(UPPER(TRIM(p.stock_code)), '') = ANY($%d::text[])
      OR EXISTS (SELECT 1 FROM unnest($%d::text[]) x WHERE starts_with(COALESCE(UPPER(TRIM(p.stock_code)), ''), x))))`, flag, exact, prefixes)
}

// TopProducts mengembalikan first produk teratas (first 1..50) menurut sort (revenue, units, orders,
// customers) pada jendela filter penuh. Urut nilai sort turun lalu stock_code. sharePct dibagi total
// revenue SELURUH jendela (semua produk, termasuk kode layanan, setelah filter tanggal dan negara yang
// sama), apa pun sort-nya. Jendela kosong -> slice kosong.
//
// detail false (tidak ada field orders/customers/maxOrderUnits/maxOrderUnitsSharePct/bulkDriven yang
// diminta) dan sort REVENUE/UNITS memakai query ringkas tanpa metrik itu (field tersebut bernilai nol);
// selain itu query lengkap. Alasannya biaya: query lengkap sekitar 1,7 s pada seluruh data vs 0,7 s,
// dan halaman Overview tidak memakai metrik tambahan.
func (s *Store) TopProducts(ctx context.Context, f *model.SalesFilter, first int, excludeServiceCodes bool, sort model.ProductSort, detail bool) ([]*model.ProductStat, error) {
	if err := ValidateFirst(first); err != nil {
		return nil, err
	}
	r, err := s.ResolveFilter(ctx, f)
	if err != nil {
		return nil, err
	}
	if r.Empty {
		return []*model.ProductStat{}, nil
	}
	if !detail && (sort == model.ProductSortRevenue || sort == model.ProductSortUnits) {
		return TopProductsBasicOn(ctx, s.Pool, r, first, excludeServiceCodes, sort)
	}
	return TopProductsOn(ctx, s.Pool, r, first, excludeServiceCodes, sort)
}

// ValidateFirst menolak first di luar 1..50.
func ValidateFirst(first int) error {
	if first < MinTopProducts || first > MaxTopProducts {
		return badInput(fmt.Sprintf("first harus %d..%d", MinTopProducts, MaxTopProducts))
	}
	return nil
}

// topProductsWindowSQL: CTE w (kolom cols dari baris fakta jendela: tanggal $1..$2, negara $3) dan tot
// (total revenue jendela). Query ringkas memilih kolom lebih sedikit: CTE w dimaterialisasi, jadi kolom
// teks tambahan (invoice, customer_key) memperlambatnya.
func topProductsWindowSQL(cols string) string {
	return `
WITH w AS (
  SELECT ` + cols + `
  FROM marts.fact_sales f
  LEFT JOIN marts.dim_country c ON c.country_key = f.country_key
  WHERE f.date_key BETWEEN $1::date AND $2::date
    AND ($3::text[] IS NULL OR c.country = ANY($3::text[]))
), tot AS (SELECT SUM(revenue) AS revenue FROM w)`
}

// TopProductsOn menjalankan query lengkap pada filter yang sudah diresolusi, lewat db (pool atau transaksi tes).
//
// Metrik per produk:
//   - orders = jumlah invoice berbeda (invoice NULL tidak dihitung);
//   - customers = jumlah pelanggan teridentifikasi berbeda (customer_key yang ada di marts.dim_customer).
//     fact_sales tidak punya baris tanpa Customer ID (pipeline menolaknya sebagai missing_customer_id),
//     jadi join ke dim_customer hanya defensif dan hitungan ini sama dengan kpis/countrySummary (5852);
//   - maxOrderUnits = unit terbesar dalam satu invoice (SUM quantity per invoice, bukan baris terbesar);
//     baris ber-invoice NULL tetap masuk units/revenue tetapi bukan pseudo-invoice untuk maxOrderUnits;
//   - bulkDriven = units > 0 AND 2 x maxOrderUnits >= units; maxOrderUnitsSharePct = maxOrderUnits/units x 100
//     (0 bila units <= 0).
//
// Hitungan berbeda memakai GROUP BY bertingkat (hash aggregate), bukan COUNT(DISTINCT) yang mengurutkan
// kunci teks: sekitar 1,7 s vs 3,4 s pada seluruh data (diukur dengan psql).
func TopProductsOn(ctx context.Context, db Querier, r ResolvedFilter, first int, excludeServiceCodes bool, sort model.ProductSort) ([]*model.ProductStat, error) {
	if err := ValidateFirst(first); err != nil {
		return nil, err
	}
	orderBy, ok := productSortExpr[sort]
	if !ok {
		return nil, badInput("sort tidak dikenal")
	}
	out := []*model.ProductStat{}
	q := topProductsWindowSQL("f.product_key, f.quantity, f.revenue, f.invoice, f.customer_key") + `,
inv AS (
  SELECT product_key, invoice, SUM(quantity) AS units, SUM(revenue) AS revenue FROM w GROUP BY product_key, invoice
), agg AS (
  SELECT product_key, COALESCE(SUM(units), 0)::bigint AS units, COALESCE(SUM(revenue), 0) AS revenue,
         COUNT(invoice) AS orders, COALESCE(MAX(units) FILTER (WHERE invoice IS NOT NULL), 0)::bigint AS max_units
  FROM inv GROUP BY product_key
), cust AS (
  SELECT product_key, COUNT(*) AS customers
  FROM (SELECT DISTINCT w.product_key, w.customer_key FROM w
        JOIN marts.dim_customer dc ON dc.customer_key = w.customer_key) x
  GROUP BY product_key
), a AS (
  SELECT COALESCE(p.stock_code, '') AS stock_code, COALESCE(p.description, '') AS description,
         agg.units, agg.revenue, agg.orders, COALESCE(cust.customers, 0) AS customers, agg.max_units
  FROM agg
  JOIN marts.dim_product p ON p.product_key = agg.product_key
  LEFT JOIN cust ON cust.product_key = agg.product_key
  WHERE ` + productExcludeSQL(4, 5, 6) + `
)
SELECT a.stock_code, a.description, a.units, a.revenue::numeric(14,2)::text,
       CASE WHEN tot.revenue IS NOT NULL AND tot.revenue <> 0 THEN (a.revenue / tot.revenue * 100)::float8 ELSE 0 END,
       a.orders, a.customers, a.max_units,
       CASE WHEN a.units > 0 THEN (a.max_units::numeric / a.units * 100)::float8 ELSE 0 END,
       a.units > 0 AND 2 * a.max_units >= a.units
FROM a CROSS JOIN tot
ORDER BY a.` + orderBy + ` DESC, a.stock_code
LIMIT $7`
	rows, err := db.Query(ctx, q, r.From, r.To, r.Countries, excludeServiceCodes,
		serviceCodePatterns.Exact, serviceCodePatterns.Prefixes, first)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p model.ProductStat
		var units, orders, customers, maxUnits int64
		if err := rows.Scan(&p.StockCode, &p.Description, &units, &p.Revenue, &p.SharePct,
			&orders, &customers, &maxUnits, &p.MaxOrderUnitsSharePct, &p.BulkDriven); err != nil {
			return nil, err
		}
		p.Units, p.Orders, p.Customers, p.MaxOrderUnits = int(units), int(orders), int(customers), int(maxUnits)
		out = append(out, &p)
	}
	return out, rows.Err()
}

// TopProductsBasicOn: query ringkas (stockCode, description, units, revenue, sharePct) untuk sort
// REVENUE atau UNITS; metrik tambahan dibiarkan nol. Urutan dan nilai kolom dasar identik dengan
// TopProductsOn (dijaga tes).
func TopProductsBasicOn(ctx context.Context, db Querier, r ResolvedFilter, first int, excludeServiceCodes bool, sort model.ProductSort) ([]*model.ProductStat, error) {
	if err := ValidateFirst(first); err != nil {
		return nil, err
	}
	if sort != model.ProductSortRevenue && sort != model.ProductSortUnits {
		return nil, badInput("sort tidak didukung query ringkas")
	}
	out := []*model.ProductStat{}
	// Bentuk query sama dengan topProducts sebelum metrik tambahan (GROUP BY stock_code, description
	// sesudah join; sekitar 0,7 s pada seluruh data). Mengelompokkan per product_key lebih dulu terukur 1,4 s.
	orderBy := "SUM(w.revenue)"
	if sort == model.ProductSortUnits {
		orderBy = "SUM(w.quantity)"
	}
	q := topProductsWindowSQL("f.product_key, f.quantity, f.revenue") + `
SELECT COALESCE(p.stock_code, ''), COALESCE(p.description, ''), COALESCE(SUM(w.quantity), 0)::bigint,
       COALESCE(SUM(w.revenue), 0)::numeric(14,2)::text,
       CASE WHEN tot.revenue IS NOT NULL AND tot.revenue <> 0 THEN (SUM(w.revenue) / tot.revenue * 100)::float8 ELSE 0 END
FROM w CROSS JOIN tot
JOIN marts.dim_product p ON p.product_key = w.product_key
WHERE ` + productExcludeSQL(4, 5, 6) + `
GROUP BY p.stock_code, p.description, tot.revenue
ORDER BY ` + orderBy + ` DESC, COALESCE(p.stock_code, '')
LIMIT $7`
	rows, err := db.Query(ctx, q, r.From, r.To, r.Countries, excludeServiceCodes,
		serviceCodePatterns.Exact, serviceCodePatterns.Prefixes, first)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p model.ProductStat
		var units int64
		if err := rows.Scan(&p.StockCode, &p.Description, &units, &p.Revenue, &p.SharePct); err != nil {
			return nil, err
		}
		p.Units = int(units)
		out = append(out, &p)
	}
	return out, rows.Err()
}
