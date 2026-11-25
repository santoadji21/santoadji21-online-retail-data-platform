package store

import (
	"context"
	"fmt"

	"capstone/bi-api/internal/graph/model"
)

// Batas argumen first pada productComparison. Di luar rentang ini ditolak (BAD_USER_INPUT), tidak di-clamp.
const (
	MinProductComparison     = 1
	MaxProductComparison     = 100
	DefaultProductComparison = 20
)

// comparisonSortExpr: ekspresi ORDER BY per ComparisonSort atas kolom CTE j (daftar tetap; nilai sort
// tidak pernah masuk SQL mentah). Seri selalu dipecah stock_code naik.
//   - DIFF: |diff| turun (penaik dan penurun terbesar sama-sama muncul);
//   - PCT: |pct_change| turun, null (revenue A = 0) di akhir;
//   - REVENUE_B: revenue B turun;
//   - RANK_CHANGE: |rank_change| turun, null (produk hanya di satu jendela) di akhir.
var comparisonSortExpr = map[model.ComparisonSort]string{
	model.ComparisonSortDiff:       "ABS(j.diff) DESC",
	model.ComparisonSortPct:        "ABS(j.pct_change) DESC NULLS LAST",
	model.ComparisonSortRevenueB:   "j.rev_b DESC",
	model.ComparisonSortRankChange: "ABS(j.rank_a - j.rank_b) DESC NULLS LAST",
}

// ValidateComparison memeriksa argumen productComparison yang tidak butuh DB: a dan b wajib punya from
// dan to, from <= to, batas negara (ValidateFilter), dan first 1..100. Dipanggil resolver sebelum cache.
func ValidateComparison(a, b model.SalesFilter, first int) error {
	for _, w := range []struct {
		name string
		f    model.SalesFilter
	}{{"a", a}, {"b", b}} {
		if w.f.From == nil || w.f.To == nil {
			return badInput(fmt.Sprintf("%s wajib punya from dan to", w.name))
		}
		if w.f.From.After(*w.f.To) {
			return badInput(fmt.Sprintf("%s: from tidak boleh setelah to", w.name))
		}
		if err := ValidateFilter(&w.f); err != nil {
			return err
		}
	}
	if first < MinProductComparison || first > MaxProductComparison {
		return badInput(fmt.Sprintf("first harus %d..%d", MinProductComparison, MaxProductComparison))
	}
	return nil
}

// ProductComparison membandingkan revenue produk jendela A vs B. Kedua filter diresolusi terpisah
// (negara, fiscalYear, retailYear boleh berbeda per jendela).
func (s *Store) ProductComparison(ctx context.Context, a, b model.SalesFilter, first int, sort model.ComparisonSort, excludeServiceCodes bool) ([]*model.ProductDelta, error) {
	if err := ValidateComparison(a, b, first); err != nil {
		return nil, err
	}
	ra, err := s.ResolveFilter(ctx, &a)
	if err != nil {
		return nil, err
	}
	rb, err := s.ResolveFilter(ctx, &b)
	if err != nil {
		return nil, err
	}
	return ProductComparisonOn(ctx, s.Pool, ra, rb, first, sort, excludeServiceCodes)
}

// ProductComparisonOn menghitung perbandingan atas SELURUH produk di kedua jendela (bukan dua daftar
// top-N): peringkat revenue turun (seri dipecah stock_code) dihitung per jendela atas semua produk
// yang lolos filter kode layanan, lalu baris digabung (FULL JOIN), diurutkan menurut sort, dan baru
// dipotong first. Produk yang tidak ada di satu jendela: revenue/unit 0 dan peringkat null.
// pctChange = diff / revenueA x 100, null bila revenueA = 0; rankChange = rankA - rankB (positif = naik).
// Jendela Empty tidak menyumbang baris; kedua jendela kosong -> slice kosong.
func ProductComparisonOn(ctx context.Context, db Querier, a, b ResolvedFilter, first int, sort model.ComparisonSort, excludeServiceCodes bool) ([]*model.ProductDelta, error) {
	if first < MinProductComparison || first > MaxProductComparison {
		return nil, badInput(fmt.Sprintf("first harus %d..%d", MinProductComparison, MaxProductComparison))
	}
	orderBy, ok := comparisonSortExpr[sort]
	if !ok {
		return nil, badInput("sort tidak dikenal")
	}
	out := []*model.ProductDelta{}
	if a.Empty && b.Empty {
		return out, nil
	}
	// win: satu jendela -> agregat per produk + peringkat atas semua produk jendela itu.
	win := func(from, to, countries, empty int) string {
		return fmt.Sprintf(`
  SELECT p.product_key, SUM(f.revenue) AS rev, SUM(f.quantity)::bigint AS units,
         ROW_NUMBER() OVER (ORDER BY SUM(f.revenue) DESC, COALESCE(p.stock_code, '')) AS rnk
  FROM marts.fact_sales f
  JOIN marts.dim_product p ON p.product_key = f.product_key
  LEFT JOIN marts.dim_country c ON c.country_key = f.country_key
  WHERE NOT $%d::boolean
    AND f.date_key BETWEEN $%d::date AND $%d::date
    AND ($%d::text[] IS NULL OR c.country = ANY($%d::text[]))
    AND %s
  GROUP BY p.product_key, p.stock_code`, empty, from, to, countries, countries, productExcludeSQL(9, 10, 11))
	}
	q := `
WITH wa AS (` + win(1, 2, 3, 4) + `
), wb AS (` + win(5, 6, 7, 8) + `
), j AS (
  SELECT COALESCE(wa.product_key, wb.product_key) AS product_key,
         COALESCE(wa.rev, 0) AS rev_a, COALESCE(wb.rev, 0) AS rev_b,
         COALESCE(wb.rev, 0) - COALESCE(wa.rev, 0) AS diff,
         CASE WHEN COALESCE(wa.rev, 0) <> 0 THEN ((COALESCE(wb.rev, 0) - wa.rev) / wa.rev * 100)::float8 END AS pct_change,
         COALESCE(wa.units, 0) AS units_a, COALESCE(wb.units, 0) AS units_b,
         wa.rnk AS rank_a, wb.rnk AS rank_b
  FROM wa FULL JOIN wb ON wb.product_key = wa.product_key
)
SELECT COALESCE(p.stock_code, ''), COALESCE(p.description, ''),
       j.rev_a::numeric(14,2)::text, j.rev_b::numeric(14,2)::text, j.diff::numeric(14,2)::text, j.pct_change,
       j.units_a, j.units_b, j.rank_a, j.rank_b, j.rank_a - j.rank_b
FROM j JOIN marts.dim_product p ON p.product_key = j.product_key
ORDER BY ` + orderBy + `, COALESCE(p.stock_code, '')
LIMIT $12`
	rows, err := db.Query(ctx, q,
		a.From, a.To, a.Countries, a.Empty,
		b.From, b.To, b.Countries, b.Empty,
		excludeServiceCodes, serviceCodePatterns.Exact, serviceCodePatterns.Prefixes, first)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var d model.ProductDelta
		var unitsA, unitsB int64
		var rankA, rankB, change *int64
		if err := rows.Scan(&d.StockCode, &d.Description, &d.RevenueA, &d.RevenueB, &d.Diff, &d.PctChange,
			&unitsA, &unitsB, &rankA, &rankB, &change); err != nil {
			return nil, err
		}
		d.UnitsA, d.UnitsB = int(unitsA), int(unitsB)
		d.RankA, d.RankB, d.RankChange = intPtr(rankA), intPtr(rankB), intPtr(change)
		out = append(out, &d)
	}
	return out, rows.Err()
}

func intPtr(p *int64) *int {
	if p == nil {
		return nil
	}
	v := int(*p)
	return &v
}
