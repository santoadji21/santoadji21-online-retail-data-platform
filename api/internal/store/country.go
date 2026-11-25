package store

import (
	"context"

	"capstone/bi-api/internal/graph/model"
)

// CountrySummary meringkas penjualan per negara pada jendela filter. filter.countries sengaja
// diabaikan (negara terpilih hanya disorot UI). Urut revenue turun lalu nama negara. sharePct =
// revenue negara / total revenue jendela x 100. yoyPct memakai jendela LY yang sama dengan kpisYoy
// (ly_date dari dim_retail_calendar, tersedia hanya bila seluruh jendela LY di dalam data), per
// negara; NULL bila jendela LY tidak tersedia atau revenue LY negara itu 0.
// Jendela kosong menghasilkan slice kosong, bukan error.
func (s *Store) CountrySummary(ctx context.Context, f *model.SalesFilter) ([]*model.CountryStat, error) {
	var nf model.SalesFilter
	if f != nil {
		nf = *f
		nf.Countries = nil
	}
	r, err := s.ResolveFilter(ctx, &nf)
	if err != nil {
		return nil, err
	}
	if r.Empty {
		return []*model.CountryStat{}, nil
	}
	return CountrySummaryOn(ctx, s.Pool, r)
}

// CountrySummaryOn menjalankan query pada filter yang sudah diresolusi (countries diabaikan), lewat
// db (pool atau transaksi tes).
func CountrySummaryOn(ctx context.Context, db Querier, r ResolvedFilter) ([]*model.CountryStat, error) {
	out := []*model.CountryStat{}
	const q = `
WITH w AS (
  SELECT (SELECT ly_date FROM marts.dim_retail_calendar WHERE date_key = GREATEST($1::date, $3::date)) AS lys,
         (SELECT ly_date FROM marts.dim_retail_calendar WHERE date_key = LEAST($2::date, $4::date)) AS lye
), cur AS (
  SELECT f.country_key, SUM(f.revenue) AS revenue, COUNT(DISTINCT f.invoice) AS orders,
         COUNT(DISTINCT f.customer_key) AS customers
  FROM marts.fact_sales f
  WHERE f.date_key BETWEEN $1::date AND $2::date
  GROUP BY f.country_key
), ly AS (
  SELECT f.country_key, SUM(f.revenue) AS revenue
  FROM marts.fact_sales f, w
  WHERE w.lys >= $3::date AND w.lye <= $4::date AND f.date_key BETWEEN w.lys AND w.lye
  GROUP BY f.country_key
), tot AS (SELECT SUM(revenue) AS revenue FROM cur)
SELECT COALESCE(c.country, 'Unknown'), COALESCE(c.continent, 'Unspecified'), cur.revenue::numeric(14,2)::text, cur.orders, cur.customers,
       CASE WHEN tot.revenue > 0 THEN (cur.revenue / tot.revenue * 100)::float8 ELSE 0 END,
       CASE WHEN ly.revenue > 0 THEN ((cur.revenue - ly.revenue) / ly.revenue * 100)::float8 END
FROM cur CROSS JOIN tot
LEFT JOIN marts.dim_country c ON c.country_key = cur.country_key
LEFT JOIN ly ON ly.country_key = cur.country_key
ORDER BY cur.revenue DESC, 1`
	rows, err := db.Query(ctx, q, r.From, r.To, r.DataFrom, r.DataTo)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var c model.CountryStat
		if err := rows.Scan(&c.Country, &c.Continent, &c.Revenue, &c.Orders, &c.Customers, &c.SharePct, &c.YoyPct); err != nil {
			return nil, err
		}
		out = append(out, &c)
	}
	return out, rows.Err()
}
