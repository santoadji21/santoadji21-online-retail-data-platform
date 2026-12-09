package store_test

import (
	"context"
	"math"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/store"
)

func TestInsightReadonlyRoleCanSelect(t *testing.T) {
	_, pool := setup(t)
	for _, tbl := range []string{"marts.weekly_sales", "marts.customer_rfm_quarterly"} {
		var ok bool
		if err := pool.QueryRow(context.Background(), `SELECT has_table_privilege(current_user, $1, 'SELECT')`, tbl).Scan(&ok); err != nil || !ok {
			t.Fatalf("bi_readonly tanpa SELECT pada %s (%v)", tbl, err)
		}
	}
}

func cents(t *testing.T, s string) int64 {
	t.Helper()
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		t.Fatal(err)
	}
	return int64(math.Round(f * 100))
}

func TestGrowthBridgeMatchesFactSales(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	b, err := s.GrowthBridge(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if b == nil {
		t.Skip("data asli tidak punya dua tahun retail yang bisa dibandingkan")
	}
	var wantTo, wantFrom string
	if err := pool.QueryRow(ctx, `
SELECT COALESCE(SUM(f.revenue) FILTER (WHERE c.retail_year = $1), 0)::numeric(14,2)::text,
       COALESCE(SUM(f.revenue) FILTER (WHERE c.retail_year = $2), 0)::numeric(14,2)::text
FROM marts.fact_sales f JOIN marts.dim_retail_calendar c ON c.date_key = f.date_key
WHERE c.retail_week <= $3 AND f.customer_key IS NOT NULL`, b.YearTo, b.YearFrom, b.ThroughWeek).Scan(&wantTo, &wantFrom); err != nil {
		t.Fatal(err)
	}
	if b.RevenueTo != wantTo || b.RevenueFrom != wantFrom {
		t.Fatalf("revenue %s/%s want %s/%s", b.RevenueFrom, b.RevenueTo, wantFrom, wantTo)
	}
	if len(b.Effects) != 4 {
		t.Fatalf("efek %d", len(b.Effects))
	}
	var sum int64
	for _, e := range b.Effects {
		if !strings.Contains(e.Amount, ".") || len(e.Amount)-strings.Index(e.Amount, ".") != 3 {
			t.Fatalf("amount bukan 2 desimal: %q", e.Amount)
		}
		sum += cents(t, e.Amount)
	}
	if want := cents(t, b.RevenueTo) - cents(t, b.RevenueFrom); sum != want {
		t.Fatalf("jumlah efek %d want %d", sum, want)
	}
	if b.YearTo <= b.YearFrom {
		t.Fatalf("tahun %d -> %d", b.YearFrom, b.YearTo)
	}
}

func TestYearForecastConsistent(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	f, err := s.YearForecast(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if f == nil {
		t.Skip("data asli tidak cukup untuk prakiraan")
	}
	var want string
	if err := pool.QueryRow(ctx, `SELECT SUM(revenue)::numeric(14,2)::text FROM marts.weekly_sales WHERE retail_year = $1 AND retail_week <= $2`,
		f.Year, f.WeeksObserved).Scan(&want); err != nil {
		t.Fatal(err)
	}
	if f.ActualToDate != want {
		t.Fatalf("actualToDate %s want %s", f.ActualToDate, want)
	}
	if f.WeeksObserved < 8 || f.BasisYear >= f.Year || f.GrowthRatio <= 0 {
		t.Fatalf("meta %+v", f)
	}
	if !(cents(t, f.Low) <= cents(t, f.ProjectedTotal) && cents(t, f.ProjectedTotal) <= cents(t, f.High)) {
		t.Fatalf("pita %s %s %s", f.Low, f.ProjectedTotal, f.High)
	}
	if cents(t, f.ProjectedTotal) < cents(t, f.ActualToDate) {
		t.Fatal("proyeksi < aktual")
	}
	// Aktual minggu 1..k menjumlah ke actualToDate; minggu > k tidak punya aktual (kecuali parsial k+1).
	var sum int64
	for _, p := range f.Points {
		if p.RetailWeek <= f.WeeksObserved {
			if p.Actual == nil || p.Projected != nil {
				t.Fatalf("minggu %d: %+v", p.RetailWeek, p)
			}
			sum += cents(t, *p.Actual)
		} else if p.Projected == nil || p.Low == nil || p.High == nil {
			t.Fatalf("minggu %d tanpa proyeksi", p.RetailWeek)
		}
	}
	if sum != cents(t, f.ActualToDate) {
		t.Fatalf("jumlah aktual titik %d want %s", sum, f.ActualToDate)
	}
}

func TestRfmSnapshotsAscendingAndMatchTable(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	got, err := s.RfmSnapshots(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) < 2 {
		t.Fatalf("potret %d", len(got))
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(DISTINCT snapshot_date) FROM marts.customer_rfm_quarterly`).Scan(&n); err != nil || n != len(got) {
		t.Fatalf("jumlah %d want %d (%v)", len(got), n, err)
	}
	for i := 1; i < len(got); i++ {
		if !got[i-1].SnapshotDate.Before(got[i].SnapshotDate) {
			t.Fatal("tidak urut naik")
		}
	}
}

func TestSegmentTransitionsToSumsEqualSnapshotCounts(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	snaps, err := s.RfmSnapshots(ctx)
	if err != nil || len(snaps) < 2 {
		t.Fatalf("potret %v %v", snaps, err)
	}
	pairs := [][2]time.Time{}
	for i := 1; i < len(snaps); i++ {
		pairs = append(pairs, [2]time.Time{snaps[i-1].SnapshotDate, snaps[i].SnapshotDate})
	}
	pairs = append(pairs, [2]time.Time{snaps[0].SnapshotDate, snaps[len(snaps)-1].SnapshotDate}, [2]time.Time{snaps[1].SnapshotDate, snaps[1].SnapshotDate})
	for _, p := range pairs {
		tr, err := s.SegmentTransitions(ctx, p[0], p[1])
		if err != nil {
			t.Fatal(err)
		}
		if len(tr.Segments) != 7 || tr.Segments[6] != store.NewEntrantSegment || tr.Segments[0] != "At Risk" {
			t.Fatalf("segmen %v", tr.Segments)
		}
		byTo := map[string]int{}
		byFrom := map[string]int{}
		for _, f := range tr.Flows {
			byTo[f.To] += f.Customers
			byFrom[f.From] += f.Customers
			if f.Customers <= 0 {
				t.Fatalf("aliran nol/negatif %+v", f)
			}
		}
		rows, err := pool.Query(ctx, `SELECT segment, count(*) FROM marts.customer_rfm_quarterly WHERE snapshot_date = $1 GROUP BY 1`, p[1])
		if err != nil {
			t.Fatal(err)
		}
		want := map[string]int{}
		for rows.Next() {
			var seg string
			var n int
			if err := rows.Scan(&seg, &n); err != nil {
				t.Fatal(err)
			}
			want[seg] = n
		}
		rows.Close()
		for seg, n := range want {
			if byTo[seg] != n {
				t.Fatalf("%v: to=%s %d want %d", p, seg, byTo[seg], n)
			}
		}
		if len(byTo) != len(want) {
			t.Fatalf("%v: segmen tujuan %v vs %v", p, byTo, want)
		}
		var inFrom int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM marts.customer_rfm_quarterly WHERE snapshot_date = $1`, p[0]).Scan(&inFrom); err != nil {
			t.Fatal(err)
		}
		total := 0
		for seg, n := range byFrom {
			if seg != store.NewEntrantSegment {
				total += n
			}
		}
		if total != inFrom {
			t.Fatalf("%v: asal non-baru %d want %d", p, total, inFrom)
		}
		if p[0].Equal(p[1]) && byFrom[store.NewEntrantSegment] != 0 {
			t.Fatal("from == to tidak boleh punya NEW_ENTRANT")
		}
	}
}

func TestSegmentTransitionsRejectsBadDates(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	snaps, err := s.RfmSnapshots(ctx)
	if err != nil || len(snaps) < 2 {
		t.Fatal("potret", err)
	}
	first, last := snaps[0].SnapshotDate, snaps[len(snaps)-1].SnapshotDate
	cases := map[string][2]time.Time{
		"bukan potret": {first.AddDate(0, 0, 1), last},
		"to bukan":     {first, last.AddDate(0, 0, 1)},
		"terbalik":     {last, first},
	}
	for name, c := range cases {
		_, err := s.SegmentTransitions(ctx, c[0], c[1])
		ge, ok := err.(*gqlerror.Error)
		if !ok || ge.Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("%s: err = %v, want BAD_USER_INPUT", name, err)
		}
	}
}
