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

// TopProducts mengembalikan first produk teratas (first 1..50) menurut revenue pada jendela filter
// penuh. sharePct dibagi total revenue SELURUH jendela (semua produk, termasuk kode layanan, setelah
// filter tanggal dan negara yang sama). Urut revenue turun lalu stock_code. Jendela kosong -> slice kosong.
func (s *Store) TopProducts(ctx context.Context, f *model.SalesFilter, first int, excludeServiceCodes bool) ([]*model.ProductStat, error) {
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
	return TopProductsOn(ctx, s.Pool, r, first, excludeServiceCodes)
}

// ValidateFirst menolak first di luar 1..50.
func ValidateFirst(first int) error {
	if first < MinTopProducts || first > MaxTopProducts {
		return badInput(fmt.Sprintf("first harus %d..%d", MinTopProducts, MaxTopProducts))
	}
	return nil
}

// TopProductsOn menjalankan query pada filter yang sudah diresolusi, lewat db (pool atau transaksi tes).
func TopProductsOn(ctx context.Context, db Querier, r ResolvedFilter, first int, excludeServiceCodes bool) ([]*model.ProductStat, error) {
	if err := ValidateFirst(first); err != nil {
		return nil, err
	}
	out := []*model.ProductStat{}
	const q = `
WITH w AS (
  SELECT f.product_key, f.quantity, f.revenue
  FROM marts.fact_sales f
  LEFT JOIN marts.dim_country c ON c.country_key = f.country_key
  WHERE f.date_key BETWEEN $1::date AND $2::date
    AND ($3::text[] IS NULL OR c.country = ANY($3::text[]))
), tot AS (SELECT SUM(revenue) AS revenue FROM w)
SELECT COALESCE(p.stock_code, ''), COALESCE(p.description, ''), COALESCE(SUM(w.quantity), 0)::bigint,
       COALESCE(SUM(w.revenue), 0)::numeric(14,2)::text,
       CASE WHEN tot.revenue IS NOT NULL AND tot.revenue <> 0 THEN (SUM(w.revenue) / tot.revenue * 100)::float8 ELSE 0 END
FROM w CROSS JOIN tot
JOIN marts.dim_product p ON p.product_key = w.product_key
WHERE NOT ($4::boolean AND (COALESCE(UPPER(TRIM(p.stock_code)), '') = ANY($5::text[])
      OR EXISTS (SELECT 1 FROM unnest($6::text[]) x WHERE starts_with(COALESCE(UPPER(TRIM(p.stock_code)), ''), x))))
GROUP BY p.stock_code, p.description, tot.revenue
ORDER BY SUM(w.revenue) DESC, COALESCE(p.stock_code, '')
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
