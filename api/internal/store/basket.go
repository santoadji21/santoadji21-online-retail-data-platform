package store

import (
	"context"
	"fmt"
	"time"

	"capstone/bi-api/internal/graph/model"
)

const (
	MaxBasketLimit        = 100
	DefaultMinPairOrders  = 30
	DefaultBasketLimit    = 20
	DefaultCompanionLimit = 5
)

// ValidateBasketArgs memeriksa batas limit (1..100) dan minPairOrders (>= 1); pelanggaran = BAD_USER_INPUT.
func ValidateBasketArgs(limit, minPairOrders int) error {
	if limit < 1 || limit > MaxBasketLimit {
		return badInput(fmt.Sprintf("limit harus 1..%d", MaxBasketLimit))
	}
	if minPairOrders < 1 {
		return badInput("minPairOrders harus >= 1")
	}
	return nil
}

// ValidateBasketFilter: batas input filter plus from <= to. Tidak butuh DB.
func ValidateBasketFilter(f *model.SalesFilter) error {
	if err := ValidateFilter(f); err != nil {
		return err
	}
	if f != nil && f.From != nil && f.To != nil && f.From.After(*f.To) {
		return badInput("from tidak boleh setelah to")
	}
	return nil
}

// Minggu retail terpilih = minggu weekly_sales yang beririsan dengan [from,to] (week_end >= from AND
// week_start <= to); tanpa from/to = semua minggu. $1 = from, $2 = to (boleh NULL). Hanya filter.from/to yang
// dipakai: countries diabaikan (mart tanpa grain negara), fiscalYear/retailYear juga tidak diterapkan.
const basketWeeks = `
wk AS (
  SELECT retail_year, retail_week, week_start, week_end, orders
  FROM marts.weekly_sales
  WHERE ($1::date IS NULL OR week_end >= $1::date) AND ($2::date IS NULL OR week_start <= $2::date))`

func basketDates(f *model.SalesFilter) (from, to *time.Time) {
	if f != nil {
		return f.From, f.To
	}
	return nil, nil
}

// BasketPairs mengembalikan pasangan produk teratas. Bila tidak ada minggu terpilih, pairs = [] dan
// appliedFrom/appliedTo jatuh ke filter.from/to, lalu ke batas data (MIN/MAX fact_sales) untuk sisi yang kosong.
func (s *Store) BasketPairs(ctx context.Context, f *model.SalesFilter, sort model.BasketSort, minPairOrders, limit int) (*model.BasketSummary, error) {
	return BasketPairsOn(ctx, s.Pool, f, sort, minPairOrders, limit)
}

func BasketPairsOn(ctx context.Context, db Querier, f *model.SalesFilter, sort model.BasketSort, minPairOrders, limit int) (*model.BasketSummary, error) {
	if err := ValidateBasketFilter(f); err != nil {
		return nil, err
	}
	if err := ValidateBasketArgs(limit, minPairOrders); err != nil {
		return nil, err
	}
	from, to := basketDates(f)
	out := &model.BasketSummary{Pairs: []*model.BasketPair{}}
	var ws, we *time.Time
	var total *int64
	var weeks int64
	if _, err := scanOne(ctx, db, []any{&ws, &we, &total, &weeks}, `
WITH `+basketWeeks[1:]+`
SELECT MIN(week_start), MAX(week_end), SUM(orders)::bigint, COUNT(*) FROM wk`, from, to); err != nil {
		return nil, err
	}
	if weeks == 0 || ws == nil || we == nil {
		var df, dt time.Time
		if _, err := scanOne(ctx, db, []any{&df, &dt}, `SELECT MIN(date_key), MAX(date_key) FROM marts.fact_sales`); err != nil {
			return nil, err
		}
		out.AppliedFrom, out.AppliedTo = df, dt
		if from != nil {
			out.AppliedFrom = *from
		}
		if to != nil {
			out.AppliedTo = *to
		}
		return out, nil
	}
	out.AppliedFrom, out.AppliedTo = *ws, *we
	if total != nil {
		out.TotalOrders = int(*total)
	}
	n := int64(out.TotalOrders)

	// Urutan dihitung di SQL dengan rumus yang sama dengan PairMetrics; nilai yang dilaporkan dihitung PairMetrics.
	order := map[model.BasketSort]string{
		model.BasketSortLift:       `p.pair::float8 * %d::float8 / (a.o::float8 * b.o::float8) DESC`,
		model.BasketSortPairOrders: `p.pair DESC`,
		model.BasketSortConfidence: `GREATEST(p.pair::float8 / a.o, p.pair::float8 / b.o) DESC`,
	}[sort]
	if order == "" {
		return nil, badInput("sort tidak dikenal")
	}
	if sort == model.BasketSortLift {
		order = fmt.Sprintf(order, n) // n adalah int64 dari DB, bukan input pengguna
	}
	rows, err := db.Query(ctx, `
WITH `+basketWeeks[1:]+`,
p AS (
  SELECT x.product_a, x.product_b, SUM(x.pair_orders)::bigint AS pair
  FROM marts.basket_pair_weekly x JOIN wk USING (retail_year, retail_week)
  GROUP BY 1, 2 HAVING SUM(x.pair_orders) >= $3),
pr AS (
  SELECT x.product_key, SUM(x.orders)::bigint AS o
  FROM marts.basket_product_weekly x JOIN wk USING (retail_year, retail_week) GROUP BY 1)
SELECT p.product_a, COALESCE(da.description, ''), p.product_b, COALESCE(db.description, ''), p.pair, a.o, b.o
FROM p
JOIN pr a ON a.product_key = p.product_a
JOIN pr b ON b.product_key = p.product_b
LEFT JOIN marts.dim_product da ON da.product_key = p.product_a
LEFT JOIN marts.dim_product db ON db.product_key = p.product_b
WHERE a.o > 0 AND b.o > 0
ORDER BY `+order+`, p.pair DESC, p.product_a COLLATE "C", p.product_b COLLATE "C"
LIMIT $4`, from, to, minPairOrders, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var bp model.BasketPair
		var pair, oa, ob int64
		if err := rows.Scan(&bp.ProductA, &bp.NameA, &bp.ProductB, &bp.NameB, &pair, &oa, &ob); err != nil {
			return nil, err
		}
		m := PairMetrics(pair, oa, ob, n)
		bp.PairOrders = int(pair)
		bp.SupportPct, bp.ConfidenceAb, bp.ConfidenceBa, bp.Lift = m.SupportPct, m.ConfidenceAB, m.ConfidenceBA, m.Lift
		out.Pairs = append(out.Pairs, &bp)
	}
	return out, rows.Err()
}

// ProductCompanions: produk yang paling sering dibeli bersama stockCode (UPPER(TRIM) dinormalisasi seperti
// pipeline), urut pair_orders turun. confidence = pair / orders(produk). Kode tak dikenal, di luar 300 teratas,
// atau tanpa minggu terpilih -> daftar kosong. Pasangan tunggal (pair_orders kecil) tetap dikembalikan.
func (s *Store) ProductCompanions(ctx context.Context, stockCode string, f *model.SalesFilter, limit int) ([]*model.Companion, error) {
	return ProductCompanionsOn(ctx, s.Pool, stockCode, f, limit)
}

func ProductCompanionsOn(ctx context.Context, db Querier, stockCode string, f *model.SalesFilter, limit int) ([]*model.Companion, error) {
	if err := ValidateBasketFilter(f); err != nil {
		return nil, err
	}
	if err := ValidateBasketArgs(limit, 1); err != nil {
		return nil, err
	}
	from, to := basketDates(f)
	var total *int64
	if _, err := scanOne(ctx, db, []any{&total}, `
WITH `+basketWeeks[1:]+`
SELECT SUM(orders)::bigint FROM wk`, from, to); err != nil {
		return nil, err
	}
	out := []*model.Companion{}
	if total == nil || *total <= 0 {
		return out, nil
	}
	n := *total
	rows, err := db.Query(ctx, `
WITH `+basketWeeks[1:]+`,
me AS (SELECT product_key FROM marts.dim_product WHERE UPPER(TRIM(stock_code)) = UPPER(TRIM($3::text))),
pr AS (
  SELECT x.product_key, SUM(x.orders)::bigint AS o
  FROM marts.basket_product_weekly x JOIN wk USING (retail_year, retail_week) GROUP BY 1),
p AS (
  SELECT CASE WHEN x.product_a = me.product_key THEN x.product_b ELSE x.product_a END AS other, SUM(x.pair_orders)::bigint AS pair
  FROM marts.basket_pair_weekly x JOIN wk USING (retail_year, retail_week)
  JOIN me ON me.product_key IN (x.product_a, x.product_b)
  GROUP BY 1)
SELECT d.stock_code, COALESCE(d.description, ''), p.pair, self.o, o.o
FROM p
JOIN pr o ON o.product_key = p.other
JOIN me ON true JOIN pr self ON self.product_key = me.product_key
JOIN marts.dim_product d ON d.product_key = p.other
WHERE self.o > 0 AND o.o > 0
ORDER BY p.pair DESC, d.stock_code COLLATE "C"
LIMIT $4`, from, to, stockCode, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var c model.Companion
		var pair, self, other int64
		if err := rows.Scan(&c.StockCode, &c.Name, &pair, &self, &other); err != nil {
			return nil, err
		}
		m := PairMetrics(pair, self, other, n)
		c.PairOrders, c.Confidence, c.Lift = int(pair), m.ConfidenceAB, m.Lift
		out = append(out, &c)
	}
	return out, rows.Err()
}
