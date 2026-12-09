package store

import (
	"context"

	"capstone/bi-api/internal/graph/model"
)

// CountryRetention mengembalikan retensi per negara pelanggan (marts.country_retention) beserta
// segmen RFM global per negara (marts.country_rfm_segments). Statis: seluruh data, tanpa filter.
// Negara = negara transaksi pertama pelanggan. Rasio diambil apa adanya dari mart; uang sebagai
// teks numeric 2 desimal. Urut customers turun lalu negara (collation "C"); segmen urut nama A-Z.
func (s *Store) CountryRetention(ctx context.Context) ([]*model.CountryRetention, error) {
	const q = `
SELECT r.country, r.customers, r.repeat_customers, r.repeat_rate_pct::float8, r.orders_per_customer::float8,
       g.segment, g.customers, g.revenue::numeric(14,2)::text
FROM marts.country_retention r
LEFT JOIN marts.country_rfm_segments g ON g.country = r.country
ORDER BY r.customers DESC, r.country COLLATE "C", g.segment COLLATE "C"`
	rows, err := s.Pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*model.CountryRetention{}
	var cur *model.CountryRetention
	for rows.Next() {
		var c model.CountryRetention
		var seg *string
		var segCustomers *int
		var segRevenue *string
		if err := rows.Scan(&c.Country, &c.Customers, &c.RepeatCustomers, &c.RepeatRatePct, &c.OrdersPerCustomer,
			&seg, &segCustomers, &segRevenue); err != nil {
			return nil, err
		}
		if cur == nil || cur.Country != c.Country {
			c.Segments = []*model.CountrySegment{}
			cur = &c
			out = append(out, cur)
		}
		if seg != nil { // LEFT JOIN: negara tanpa baris segmen -> daftar kosong
			cur.Segments = append(cur.Segments, &model.CountrySegment{Segment: *seg, Customers: *segCustomers, Revenue: *segRevenue})
		}
	}
	return out, rows.Err()
}
