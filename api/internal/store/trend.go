package store

import (
	"context"

	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
)

func notImplemented() error {
	return &gqlerror.Error{Message: "belum diimplementasikan", Extensions: map[string]any{"code": "NOT_IMPLEMENTED"}}
}

// Parameter terikat bersama semua query trend:
//
//	$1 From, $2 To (rentang filter efektif), $3 countries (NULL = semua), $4 DataFrom, $5 DataTo,
//	$6 compareLastYear.
const (
	factFrom = `
  FROM gold.fact_sales f
  LEFT JOIN gold.dim_country c ON c.country_key = f.country_key`
	countryCond = `($3::text[] IS NULL OR c.country = ANY($3::text[]))`
	aggs        = `SUM(f.revenue) AS revenue, COUNT(DISTINCT f.invoice) AS orders,
         SUM(f.quantity) AS units, COUNT(DISTINCT f.customer_key) AS customers`
	retailJoin = `
  JOIN gold.dim_retail_calendar r ON r.date_key = f.date_key`
)

// factPoints: satu titik per periode yang punya minimal satu baris fakta di rentang filter.
// key = (period, ps, pe); extraJoin hanya fragmen konstanta di atas.
func factPoints(key, extraJoin string) string {
	return `
  SELECT ` + key + `, ` + aggs + factFrom + extraJoin + `
  WHERE f.date_key BETWEEN $1::date AND $2::date AND ` + countryCond + `
  GROUP BY 1, 2, 3`
}

// Jalur fakta per grain. Batas periode: minggu dari retail_week_start/end, periode retail dari
// MIN/MAX date_key periode itu di dim_retail_calendar (dim mencakup tahun retail utuh), bulan/tahun
// kalender, tahun retail dari retail_year_start/end.
var factSQL = map[model.TimeGrain]string{
	model.TimeGrainDay: factPoints(`to_char(f.date_key, 'YYYY-MM-DD') AS period, f.date_key AS ps, f.date_key AS pe`, ""),
	model.TimeGrainWeekRetail: factPoints(
		`r.retail_year || '-W' || r.retail_week AS period, r.retail_week_start AS ps, r.retail_week_end AS pe`, retailJoin),
	model.TimeGrainPeriodRetail: factPoints(
		`r.retail_year || '-P' || r.retail_period AS period, rp.ps, rp.pe`, retailJoin+`
  JOIN (SELECT retail_year, retail_period, MIN(date_key) AS ps, MAX(date_key) AS pe
        FROM gold.dim_retail_calendar GROUP BY 1, 2) rp
    ON rp.retail_year = r.retail_year AND rp.retail_period = r.retail_period`),
	model.TimeGrainMonth: factPoints(
		`to_char(f.date_key, 'YYYY-MM') AS period, date_trunc('month', f.date_key)::date AS ps,
         (date_trunc('month', f.date_key) + interval '1 month - 1 day')::date AS pe`, ""),
	model.TimeGrainQuarter: factPoints(
		`extract(year FROM f.date_key)::int || '-Q' || extract(quarter FROM f.date_key)::int AS period,
         date_trunc('quarter', f.date_key)::date AS ps,
         (date_trunc('quarter', f.date_key) + interval '3 months - 1 day')::date AS pe`, ""),
	model.TimeGrainYear: factPoints(
		`extract(year FROM f.date_key)::int::text AS period, make_date(extract(year FROM f.date_key)::int, 1, 1) AS ps,
         make_date(extract(year FROM f.date_key)::int, 12, 31) AS pe`, ""),
	model.TimeGrainRetailYear: factPoints(
		`r.retail_year::text AS period, r.retail_year_start AS ps, r.retail_year_end AS pe`, retailJoin),
}

// Jalur agregat gold: hanya tanpa filter sama sekali (rentang = rentang data, semua negara). Tabel agregat gold
// menghitung customers sebagai COUNT(DISTINCT) per periode langsung dari fakta, jadi semua kolom
// tepat sama dengan jalur fakta (dibuktikan TestTrendGoldAggregateParity). Bendera parsial tidak diambil dari
// tabel, tetapi dari aturan tunggal di trendSQL (yang terbukti sama dengan is_partial_month/is_partial).
var goldAggSQL = map[model.TimeGrain]string{
	model.TimeGrainDay: `
  SELECT to_char(sales_date, 'YYYY-MM-DD') AS period, sales_date AS ps, sales_date AS pe,
         revenue, orders, units, customers
  FROM gold.daily_sales WHERE sales_date BETWEEN $1::date AND $2::date`,
	model.TimeGrainMonth: `
  SELECT to_char(month_start, 'YYYY-MM') AS period, month_start AS ps,
         (month_start + interval '1 month - 1 day')::date AS pe, revenue, orders, units, customers
  FROM gold.monthly_sales WHERE month_start BETWEEN $1::date AND $2::date`,
	model.TimeGrainYear: `
  SELECT year::text AS period, period_start AS ps, period_end AS pe, revenue, orders, units, customers
  FROM gold.yearly_sales WHERE year_type = 'calendar' AND period_end >= $1::date AND period_start <= $2::date`,
}

// trendSQL membungkus titik dengan bendera parsial dan YoY.
//
// isPartial: periode titik [ps, pe] tidak seluruhnya di dalam [max(From, DataFrom), min(To, DataTo)].
// Jadi titik yang terpotong rentang filter tetap muncul (berisi penjualan yang masuk rentang) dan
// ditandai parsial; DAY tidak pernah parsial.
//
// lastYearRevenue: revenue fakta (filter negara sama, tanpa filter tanggal) pada [ly_date(ps), ly_date(pe)]
// (ly_date = tanggal - 364 dari dim_retail_calendar). Diisi hanya bila $6, titik tidak parsial, dan rentang
// LY seluruhnya di dalam [DataFrom, DataTo]; selain itu NULL. Rentang LY tanpa penjualan -> 0.00.
// yoyPct = (revenue - LY) / LY * 100 bila LY > 0, selain itu NULL.
func trendSQL(points string) string {
	return `
WITH pts AS (` + points + `
),
dr AS MATERIALIZED (
  SELECT f.date_key, SUM(f.revenue) AS rev` + factFrom + `
  WHERE $6::boolean AND ` + countryCond + `
  GROUP BY 1
),
p AS (
  SELECT pts.*,
         (pts.ps < GREATEST($1::date, $4::date) OR pts.pe > LEAST($2::date, $5::date)) AS partial,
         ls.ly_date AS lys, le.ly_date AS lye
  FROM pts
  LEFT JOIN gold.dim_retail_calendar ls ON ls.date_key = pts.ps
  LEFT JOIN gold.dim_retail_calendar le ON le.date_key = pts.pe
),
q AS (
  SELECT p.*,
         CASE WHEN $6::boolean AND NOT p.partial AND p.lys >= $4::date AND p.lye <= $5::date
              THEN (SELECT COALESCE(SUM(dr.rev), 0) FROM dr WHERE dr.date_key BETWEEN p.lys AND p.lye)
         END::numeric(14,2) AS ly
  FROM p
)
SELECT period, ps, pe, revenue::numeric(14,2)::text, orders, units, customers,
       ly::text, CASE WHEN ly > 0 THEN ((revenue - ly) / ly * 100)::float8 END, partial
FROM q
ORDER BY ps`
}

// SalesTrend mengembalikan satu titik per periode grain yang punya minimal satu baris fakta, naik menurut
// periodStart (tanpa isian nol). Grain fiskal -> NOT_IMPLEMENTED (sebelum menyentuh DB).
func (s *Store) SalesTrend(ctx context.Context, f *model.SalesFilter, grain model.TimeGrain, compareLastYear bool) ([]*model.TrendPoint, error) {
	points, ok := factSQL[grain]
	if !ok {
		return nil, notImplemented()
	}
	r, err := s.ResolveFilter(ctx, f)
	if err != nil {
		return nil, err
	}
	out := []*model.TrendPoint{}
	if r.Empty {
		return out, nil
	}
	if c, ok := goldAggSQL[grain]; ok && !r.Filtered {
		points = c
	}
	rows, err := s.Pool.Query(ctx, trendSQL(points), r.From, r.To, r.Countries, r.DataFrom, r.DataTo, compareLastYear)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		p := &model.TrendPoint{}
		if err := rows.Scan(&p.Period, &p.PeriodStart, &p.PeriodEnd, &p.Revenue, &p.Orders, &p.Units, &p.Customers,
			&p.LastYearRevenue, &p.YoyPct, &p.IsPartial); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
