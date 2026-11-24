package store

import (
	"context"

	"capstone/bi-api/internal/graph/model"
)

// Kpis dihitung dari marts.fact_sales untuk SEMUA kombinasi filter (termasuk tanpa filter).
// Jalur curated sengaja tidak dipakai: customers harus COUNT(DISTINCT customer_key) atas seluruh
// rentang dan tidak bisa dijumlahkan dari baris harian/bulanan, jadi satu jalur fakta menjaga angka tepat.
func (s *Store) Kpis(ctx context.Context, f *model.SalesFilter) (*model.Kpis, error) {
	r, err := s.ResolveFilter(ctx, f)
	if err != nil {
		return nil, err
	}
	out := &model.Kpis{Revenue: "0.00", DataFrom: r.DataFrom, DataTo: r.DataTo, IsPartial: r.IsPartial()}
	if r.Empty {
		return out, nil
	}
	const q = `
WITH a AS (
  SELECT COALESCE(SUM(f.revenue), 0)::numeric(14,2) AS revenue,
         COUNT(DISTINCT f.invoice) AS orders,
         COALESCE(SUM(f.quantity), 0) AS units,
         COUNT(DISTINCT f.customer_key) AS customers
  FROM marts.fact_sales f
  LEFT JOIN marts.dim_country c ON c.country_key = f.country_key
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
	return out, nil
}
