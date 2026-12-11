package store

import (
	"context"
	"errors"
	"strconv"

	"github.com/jackc/pgx/v5"

	"capstone/bi-api/internal/graph/model"
)

// Kpis dihitung dari gold.fact_sales untuk SEMUA kombinasi filter (termasuk tanpa filter).
// Jalur agregat gold (daily_sales dst.) sengaja tidak dipakai: customers harus COUNT(DISTINCT customer_key) atas seluruh
// rentang dan tidak bisa dijumlahkan dari baris harian/bulanan, jadi satu jalur fakta menjaga angka tepat.
func (s *Store) Kpis(ctx context.Context, f *model.SalesFilter) (*model.Kpis, error) {
	r, err := s.ResolveFilter(ctx, f)
	if err != nil {
		return nil, err
	}
	out := &model.Kpis{Revenue: "0.00", DataFrom: r.DataFrom, DataTo: r.DataTo, IsPartial: r.IsPartial(), Yoy: &model.KpiYoy{}}
	if r.Empty {
		return out, nil
	}
	const q = `
WITH a AS (
  SELECT COALESCE(SUM(f.revenue), 0)::numeric(14,2) AS revenue,
         COUNT(DISTINCT f.invoice) AS orders,
         COALESCE(SUM(f.quantity), 0) AS units,
         COUNT(DISTINCT f.customer_key) AS customers
  FROM gold.fact_sales f
  LEFT JOIN gold.dim_country c ON c.country_key = f.country_key
  WHERE f.date_key BETWEEN $1::date AND $2::date
    AND ($3::text[] IS NULL OR c.country = ANY($3::text[]))
)
SELECT revenue::text, orders, units, customers,
       CASE WHEN orders = 0 THEN NULL ELSE round(revenue / orders, 2)::text END
FROM a`
	if err := s.Pool.QueryRow(ctx, q, r.From, r.To, r.Countries).
		Scan(&out.Revenue, &out.Orders, &out.Units, &out.Customers, &out.AvgOrderValue); err != nil {
		return nil, err
	}
	if err := s.kpisYoy(ctx, r, out); err != nil {
		return nil, err
	}
	return out, nil
}

// kpisYoy mengisi out.Yoy. Jendela sekarang [From, To] (dipotong ke rentang data) dibandingkan dengan
// [ly_date(From), ly_date(To)] (ly_date = tanggal - 364 dari dim_retail_calendar, filter negara sama).
// Tersedia hanya bila seluruh jendela LY di dalam [DataFrom, DataTo]; tiap persen NULL bila nilai LY = 0.
// customers LY adalah COUNT(DISTINCT) langsung pada jendela LY, bukan jumlah.
func (s *Store) kpisYoy(ctx context.Context, r ResolvedFilter, out *model.Kpis) error {
	const q = `
WITH w AS (
  SELECT (SELECT ly_date FROM gold.dim_retail_calendar WHERE date_key = GREATEST($1::date, $4::date)) AS lys,
         (SELECT ly_date FROM gold.dim_retail_calendar WHERE date_key = LEAST($2::date, $5::date)) AS lye
)
SELECT ly.revenue, ly.orders, ly.customers
FROM w, LATERAL (
  SELECT COALESCE(SUM(f.revenue), 0) AS revenue, COUNT(DISTINCT f.invoice) AS orders,
         COUNT(DISTINCT f.customer_key) AS customers
  FROM gold.fact_sales f
  LEFT JOIN gold.dim_country c ON c.country_key = f.country_key
  WHERE f.date_key BETWEEN w.lys AND w.lye
    AND ($3::text[] IS NULL OR c.country = ANY($3::text[]))
) ly
WHERE w.lys >= $4::date AND w.lye <= $5::date`
	var rev float64
	var orders, customers int
	err := s.Pool.QueryRow(ctx, q, r.From, r.To, r.Countries, r.DataFrom, r.DataTo).Scan(&rev, &orders, &customers)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // jendela LY tidak seluruhnya di dalam data
	}
	if err != nil {
		return err
	}
	pct := func(now, ly float64) *float64 {
		if ly <= 0 {
			return nil
		}
		v := (now - ly) / ly * 100
		return &v
	}
	// out.Revenue adalah numeric(14,2) berbentuk teks desimal; ParseFloat setara dengan ::numeric::float8
	// tanpa satu round trip DB tambahan.
	nowRev, err := strconv.ParseFloat(out.Revenue, 64)
	if err != nil {
		return err
	}
	y := out.Yoy
	y.RevenuePct = pct(nowRev, rev)
	y.OrdersPct = pct(float64(out.Orders), float64(orders))
	y.CustomersPct = pct(float64(out.Customers), float64(customers))
	if orders > 0 && out.Orders > 0 {
		y.AvgOrderValuePct = pct(nowRev/float64(out.Orders), rev/float64(orders))
	}
	return nil
}
