package store

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"capstone/bi-api/internal/graph/model"
)

// NewEntrantSegment adalah asal sentinel pelanggan yang belum ada pada potret awal.
const NewEntrantSegment = "NEW_ENTRANT"

func scanOne(ctx context.Context, db Querier, dest []any, sql string, args ...any) (bool, error) {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	if !rows.Next() {
		return false, rows.Err()
	}
	if err := rows.Scan(dest...); err != nil {
		return false, err
	}
	rows.Close()
	return true, rows.Err()
}

// insightYears menentukan tahun retail berjalan (yang memuat tanggal data terakhir), tahun basis (tahun retail
// terakhir sebelum itu yang penuh: semua minggu ada dan tidak ada minggu parsial) dan k (minggu penuh terakhir
// tahun berjalan). ok=false bila tidak ada data, tahun basis, atau minggu penuh.
type insightYearsInfo struct {
	Year, BasisYear, K int
	YearStart          time.Time
}

func insightYears(ctx context.Context, db Querier) (info insightYearsInfo, ok bool, err error) {
	var year *int
	var ys *time.Time
	if _, err = scanOne(ctx, db, []any{&year, &ys}, `
SELECT retail_year, retail_year_start FROM marts.dim_retail_calendar
WHERE date_key = (SELECT MAX(date_key) FROM marts.fact_sales) LIMIT 1`); err != nil {
		return
	}
	if year == nil || ys == nil {
		return
	}
	info.Year, info.YearStart = *year, *ys
	var basis, k *int
	if _, err = scanOne(ctx, db, []any{&basis, &k}, `
SELECT (SELECT w.retail_year FROM marts.weekly_sales w
         WHERE w.retail_year < $1
         GROUP BY w.retail_year
        HAVING count(*) = (SELECT MAX(c.weeks_in_year) FROM marts.dim_retail_calendar c WHERE c.retail_year = w.retail_year)
           AND bool_and(NOT w.is_partial_week)
         ORDER BY w.retail_year DESC LIMIT 1),
       (SELECT MAX(retail_week) FROM marts.weekly_sales WHERE retail_year = $1 AND NOT is_partial_week)`, info.Year); err != nil {
		return
	}
	if basis == nil || k == nil {
		return
	}
	info.BasisYear, info.K = *basis, *k
	return info, true, nil
}

func weekInputs(ctx context.Context, db Querier, year int) ([]WeekInput, error) {
	rows, err := db.Query(ctx, `
SELECT retail_week, week_start, (revenue * 100)::bigint, is_partial_week
FROM marts.weekly_sales WHERE retail_year = $1 ORDER BY retail_week`, year)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []WeekInput
	for rows.Next() {
		var w WeekInput
		if err := rows.Scan(&w.Week, &w.Start, &w.Cents, &w.Partial); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, rows.Err()
}

// YearForecast memproyeksikan total tahun retail berjalan; nil bila data tidak cukup.
func (s *Store) YearForecast(ctx context.Context) (*model.YearForecast, error) {
	return YearForecastOn(ctx, s.Pool)
}

func YearForecastOn(ctx context.Context, db Querier) (*model.YearForecast, error) {
	info, ok, err := insightYears(ctx, db)
	if err != nil || !ok {
		return nil, err
	}
	cur, err := weekInputs(ctx, db, info.Year)
	if err != nil {
		return nil, err
	}
	basis, err := weekInputs(ctx, db, info.BasisYear)
	if err != nil {
		return nil, err
	}
	f := Forecast(info.Year, info.BasisYear, info.YearStart, basis, cur)
	if f == nil {
		return nil, nil
	}
	m := func(p *int64) *string {
		if p == nil {
			return nil
		}
		s := formatCents(*p)
		return &s
	}
	out := &model.YearForecast{
		Year: f.Year, BasisYear: f.BasisYear, WeeksObserved: f.WeeksObserved, GrowthRatio: f.Growth, Sigma: f.Sigma,
		ActualToDate: formatCents(f.ActualToDateCents), ProjectedTotal: formatCents(f.ProjectedTotalCents),
		Low: formatCents(f.LowCents), High: formatCents(f.HighCents), Points: make([]*model.ForecastPoint, 0, len(f.Points)),
	}
	for _, p := range f.Points {
		out.Points = append(out.Points, &model.ForecastPoint{
			RetailWeek: p.Week, WeekStart: p.Start, Actual: m(p.Actual), Projected: m(p.Projected), Low: m(p.Low), High: m(p.High),
		})
	}
	return out, nil
}

// GrowthBridge menguraikan selisih revenue minggu 1..k tahun berjalan vs tahun basis (pelanggan teridentifikasi).
func (s *Store) GrowthBridge(ctx context.Context) (*model.GrowthBridge, error) {
	return GrowthBridgeOn(ctx, s.Pool)
}

func GrowthBridgeOn(ctx context.Context, db Querier) (*model.GrowthBridge, error) {
	info, ok, err := insightYears(ctx, db)
	if err != nil || !ok {
		return nil, err
	}
	rows, err := db.Query(ctx, `
SELECT c.retail_year, (SUM(f.revenue) * 100)::bigint, COUNT(DISTINCT f.customer_key), COUNT(DISTINCT f.invoice), SUM(f.quantity)::bigint
FROM marts.fact_sales f JOIN marts.dim_retail_calendar c ON c.date_key = f.date_key
WHERE f.customer_key IS NOT NULL AND c.retail_year IN ($1, $2) AND c.retail_week <= $3
GROUP BY c.retail_year`, info.BasisYear, info.Year, info.K)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	agg := map[int]BridgeInput{}
	for rows.Next() {
		var y int
		var b BridgeInput
		if err := rows.Scan(&y, &b.RevenueCents, &b.Customers, &b.Orders, &b.Units); err != nil {
			return nil, err
		}
		agg[y] = b
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	from, to := agg[info.BasisYear], agg[info.Year]
	eff := Bridge(from, to)
	if eff == nil {
		return nil, nil
	}
	out := &model.GrowthBridge{
		YearFrom: info.BasisYear, YearTo: info.Year, ThroughWeek: info.K,
		RevenueFrom: formatCents(from.RevenueCents), RevenueTo: formatCents(to.RevenueCents),
	}
	for _, e := range eff {
		out.Effects = append(out.Effects, &model.BridgeEffect{Key: e.Key, Amount: formatCents(e.AmountCents), Pct: e.Pct})
	}
	return out, nil
}

// RfmSnapshots mengembalikan potret RFM kuartalan yang tersedia, urut tanggal naik.
func (s *Store) RfmSnapshots(ctx context.Context) ([]*model.SnapshotInfo, error) {
	return RfmSnapshotsOn(ctx, s.Pool)
}

func RfmSnapshotsOn(ctx context.Context, db Querier) ([]*model.SnapshotInfo, error) {
	rows, err := db.Query(ctx, `
SELECT DISTINCT snapshot_date, retail_year, retail_quarter FROM marts.customer_rfm_quarterly ORDER BY snapshot_date`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*model.SnapshotInfo{}
	for rows.Next() {
		var si model.SnapshotInfo
		if err := rows.Scan(&si.SnapshotDate, &si.RetailYear, &si.RetailQuarter); err != nil {
			return nil, err
		}
		out = append(out, &si)
	}
	return out, rows.Err()
}

// SegmentTransitions menghitung matriks asal x tujuan pelanggan antara dua potret. from dan to harus potret
// yang ada dan from <= to (selain itu BAD_USER_INPUT). Pelanggan yang belum ada pada potret awal berasal
// dari NEW_ENTRANT. Potret bersifat kumulatif (pelanggan di from selalu ada di to), sehingga tidak ada keadaan "hilang".
func (s *Store) SegmentTransitions(ctx context.Context, from, to time.Time) (*model.SegmentTransitions, error) {
	return SegmentTransitionsOn(ctx, s.Pool, from, to)
}

func SegmentTransitionsOn(ctx context.Context, db Querier, from, to time.Time) (*model.SegmentTransitions, error) {
	snaps, err := RfmSnapshotsOn(ctx, db)
	if err != nil {
		return nil, err
	}
	find := func(d time.Time) *model.SnapshotInfo {
		for _, s := range snaps {
			if s.SnapshotDate.Equal(d) {
				return s
			}
		}
		return nil
	}
	fs, ts := find(from), find(to)
	if fs == nil || ts == nil {
		return nil, badInput("tanggal potret tidak ditemukan; pilih dari rfmSnapshots")
	}
	if from.After(to) {
		return nil, badInput("from harus lebih awal atau sama dengan to")
	}
	rows, err := db.Query(ctx, `
SELECT from_seg, to_seg, count(*)::bigint FROM (
  SELECT COALESCE(f.segment, $3::text) AS from_seg, t.segment AS to_seg
  FROM marts.customer_rfm_quarterly t
  LEFT JOIN marts.customer_rfm_quarterly f ON f.customer_key = t.customer_key AND f.snapshot_date = $1
  WHERE t.snapshot_date = $2) x
GROUP BY from_seg, to_seg ORDER BY from_seg COLLATE "C", to_seg COLLATE "C"`, from, to, NewEntrantSegment)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := &model.SegmentTransitions{
		FromLabel: snapshotLabel(fs), ToLabel: snapshotLabel(ts),
		Segments: append(slices.Clone(rfmSegmentNames), NewEntrantSegment), Flows: []*model.SegmentFlow{},
	}
	var inTo int
	for rows.Next() {
		var fl model.SegmentFlow
		var n int64
		if err := rows.Scan(&fl.From, &fl.To, &n); err != nil {
			return nil, err
		}
		fl.Customers = int(n)
		if !slices.Contains(out.Segments, fl.From) || !slices.Contains(rfmSegmentNames, fl.To) {
			return nil, fmt.Errorf("transitions: segment drift (nama segmen tidak dikenal)")
		}
		if fl.From != NewEntrantSegment {
			inTo += fl.Customers
		}
		out.Flows = append(out.Flows, &fl)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()
	// Invarian kumulatif: setiap pelanggan potret awal harus ada di potret akhir.
	var inFrom int64
	if _, err := scanOne(ctx, db, []any{&inFrom}, `SELECT count(*)::bigint FROM marts.customer_rfm_quarterly WHERE snapshot_date = $1`, from); err != nil {
		return nil, err
	}
	if int64(inTo) != inFrom {
		return nil, errors.New("transitions: pelanggan potret awal hilang pada potret akhir (data tidak kumulatif)")
	}
	return out, nil
}

func snapshotLabel(s *model.SnapshotInfo) string {
	return fmt.Sprintf("%d Q%d", s.RetailYear, s.RetailQuarter)
}
