package store

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"capstone/bi-api/internal/graph/model"
)

// rfmSegmentNames adalah enam segmen marts.customer_rfm, urut A-Z. Selalu dikembalikan semua
// (segmen kosong bernilai nol) agar UI stabil. Tidak diekspor supaya paket lain tidak bisa
// mengubahnya; query memakai salinan (slices.Clone).
var rfmSegmentNames = []string{"At Risk", "Champions", "Lost", "Loyal Customers", "Needs Attention", "New Customers"}

// RfmSegments mengembalikan ringkasan RFM statis (tanpa filter).
func (s *Store) RfmSegments(ctx context.Context) (*model.RfmSummary, error) {
	return RfmSegmentsOn(ctx, s.Pool)
}

// RfmSegmentsOn menjalankan query lewat db (pool atau transaksi tes). Seluruh hitungan uang
// dilakukan di SQL numeric.
func RfmSegmentsOn(ctx context.Context, db Querier) (*model.RfmSummary, error) {
	const q = `
WITH names AS (SELECT unnest($1::text[]) AS segment),
agg AS (
  SELECT n.segment, count(r.customer_key) AS customers, COALESCE(SUM(r.revenue), 0) AS revenue
  FROM names n LEFT JOIN marts.customer_rfm r ON r.segment = n.segment
  GROUP BY n.segment
), tot AS (SELECT SUM(revenue) AS revenue FROM agg)
SELECT a.segment, a.customers::bigint, a.revenue::numeric(14,2)::text,
       CASE WHEN tot.revenue <> 0 THEN (a.revenue / tot.revenue * 100)::float8 ELSE 0 END,
       CASE WHEN a.customers > 0 THEN (a.revenue / a.customers)::numeric(14,2)::text ELSE '0.00' END,
       (SELECT MAX(date_key) FROM marts.fact_sales),
       tot.revenue::numeric(14,2)::text,
       (SELECT count(*) FROM marts.customer_rfm)
FROM agg a CROSS JOIN tot
ORDER BY a.segment COLLATE "C"`
	rows, err := db.Query(ctx, q, slices.Clone(rfmSegmentNames))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := &model.RfmSummary{Segments: []*model.RfmSegment{}}
	var asOf *time.Time // NULL bila marts.fact_sales kosong
	var tableRows int64
	for rows.Next() {
		var g model.RfmSegment
		var n int64
		if err := rows.Scan(&g.Segment, &n, &g.Revenue, &g.RevenueSharePct, &g.RevenuePerCustomer, &asOf, &out.TotalRevenue, &tableRows); err != nil {
			return nil, err
		}
		g.Customers = int(n)
		out.TotalCustomers += g.Customers
		out.Segments = append(out.Segments, &g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// fact_sales kosong: tanggal acuan tidak ada. Gagal dengan error yang jelas (klien hanya menerima
	// pesan generik) daripada mengarang tanggal nol.
	if asOf == nil {
		return nil, errors.New("rfm: marts.fact_sales kosong, tanggal acuan (asOf) tidak tersedia")
	}
	out.AsOf = *asOf
	// Drift segmen: dbt menambah nama segmen baru yang tidak ada di rfmSegmentNames. Pelanggannya tidak
	// boleh hilang diam-diam dari ringkasan, jadi gagal keras (pesan hanya angka agregat).
	if int64(out.TotalCustomers) != tableRows {
		return nil, fmt.Errorf("rfm: segment drift, customer_rfm punya %d baris tetapi enam segmen dikenal hanya %d pelanggan",
			tableRows, out.TotalCustomers)
	}
	return out, nil
}
