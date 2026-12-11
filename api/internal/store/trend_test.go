package store_test

import (
	"context"
	"errors"
	"fmt"
	"math"
	"math/big"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

var implGrains = []model.TimeGrain{
	model.TimeGrainDay, model.TimeGrainWeekRetail, model.TimeGrainPeriodRetail,
	model.TimeGrainMonth, model.TimeGrainQuarter, model.TimeGrainYear, model.TimeGrainRetailYear,
}

func rat(t *testing.T, s string) *big.Rat {
	t.Helper()
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		t.Fatalf("bukan desimal: %q", s)
	}
	return r
}

func trend(t *testing.T, s *store.Store, f *model.SalesFilter, g model.TimeGrain, ly bool) []*model.TrendPoint {
	t.Helper()
	pts, err := s.SalesTrend(context.Background(), f, g, ly)
	if err != nil {
		t.Fatalf("SalesTrend(%s): %v", g, err)
	}
	return pts
}

func ymd(x time.Time) string { return x.Format("2006-01-02") }

// Jumlah revenue dan orders semua titik = kpis untuk filter yang sama. orders boleh dijumlah antar titik
// karena satu faktur hanya punya satu tanggal (diperiksa langsung di bawah: 0 faktur melintas hari).
func TestTrendSumsToKpisRevenue(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	var crossing int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM (SELECT invoice FROM gold.fact_sales GROUP BY invoice HAVING count(DISTINCT date_key) > 1) x`).Scan(&crossing); err != nil {
		t.Fatal(err)
	}
	if crossing != 0 {
		t.Fatalf("%d faktur melintas hari; asumsi orders dapat dijumlah tidak berlaku", crossing)
	}
	filters := map[string]*model.SalesFilter{
		"tanpa filter":   nil,
		"negara+rentang": {Countries: []string{"United Kingdom", "Germany"}, From: d("2010-03-17"), To: d("2011-05-04")},
		"retailYear":     {RetailYear: ptr(2010)},
	}
	for name, f := range filters {
		k, err := s.Kpis(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		for _, g := range implGrains {
			pts := trend(t, s, f, g, false)
			sum := new(big.Rat)
			orders, units := 0, 0
			for _, p := range pts {
				sum.Add(sum, rat(t, p.Revenue))
				orders += p.Orders
				units += p.Units
			}
			if sum.Cmp(rat(t, k.Revenue)) != 0 || orders != k.Orders || units != k.Units {
				t.Errorf("%s/%s: revenue %s orders %d units %d, kpis %s %d %d", name, g, sum.FloatString(2), orders, units, k.Revenue, k.Orders, k.Units)
			}
		}
	}
}

func ptr[T any](v T) *T { return &v }

func TestTrendCustomersNotSummable(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	pts := trend(t, s, nil, model.TimeGrainMonth, false)
	if len(pts) == 0 {
		t.Fatal("tidak ada titik")
	}
	naiveDiffers := false
	total := 0
	for _, p := range pts {
		var distinct, naiveDaily int
		err := pool.QueryRow(ctx, `
SELECT (SELECT COUNT(DISTINCT customer_key) FROM gold.fact_sales WHERE date_key BETWEEN $1 AND $2),
       (SELECT COALESCE(SUM(c), 0) FROM (SELECT COUNT(DISTINCT customer_key) c FROM gold.fact_sales WHERE date_key BETWEEN $1 AND $2 GROUP BY date_key) x)`,
			p.PeriodStart, p.PeriodEnd).Scan(&distinct, &naiveDaily)
		if err != nil {
			t.Fatal(err)
		}
		if p.Customers != distinct {
			t.Errorf("%s: customers %d, distinct langsung %d", p.Period, p.Customers, distinct)
		}
		if p.Customers != naiveDaily {
			naiveDiffers = true
		}
		total += p.Customers
	}
	if !naiveDiffers {
		t.Error("tidak ada bulan dengan customers != jumlah naif harian; customers mungkin dijumlahkan")
	}
	k, _ := s.Kpis(ctx, nil)
	if total == k.Customers {
		t.Errorf("jumlah customers bulanan %d sama dengan distinct total %d; tidak terduga", total, k.Customers)
	}
}

type goldAggRow struct {
	start                    time.Time
	revenue                  string
	orders, units, customers int
	partial                  bool
}

func goldAgg(t *testing.T, pool *pgxpool.Pool, q string) []goldAggRow {
	t.Helper()
	rows, err := pool.Query(context.Background(), q)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []goldAggRow
	for rows.Next() {
		var r goldAggRow
		if err := rows.Scan(&r.start, &r.revenue, &r.orders, &r.units, &r.customers, &r.partial); err != nil {
			t.Fatal(err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// Tanpa filter (jalur agregat gold) dan dengan filter = rentang data penuh (jalur fakta) harus sama persis
// dengan tabel agregat gold, termasuk customers dan bendera parsial.
func TestTrendGoldAggregateParity(t *testing.T) {
	s, pool := setup(t)
	from, to, err := s.DataRange(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		g model.TimeGrain
		q string
	}{
		{model.TimeGrainDay, `SELECT sales_date, revenue::text, orders, units, customers, false FROM gold.daily_sales ORDER BY 1`},
		{model.TimeGrainMonth, `SELECT month_start, revenue::text, orders, units, customers, is_partial_month FROM gold.monthly_sales ORDER BY 1`},
		{model.TimeGrainYear, `SELECT period_start, revenue::text, orders, units, customers, is_partial FROM gold.yearly_sales WHERE year_type = 'calendar' ORDER BY 1`},
		{model.TimeGrainRetailYear, `SELECT period_start, revenue::text, orders, units, customers, is_partial FROM gold.yearly_sales WHERE year_type = 'retail' ORDER BY 1`},
	}
	for _, c := range cases {
		want := goldAgg(t, pool, c.q)
		for name, f := range map[string]*model.SalesFilter{"agregat gold": nil, "fakta": {From: &from, To: &to}} {
			got := trend(t, s, f, c.g, false)
			if len(got) != len(want) {
				t.Errorf("%s/%s: %d titik, agregat gold %d", c.g, name, len(got), len(want))
				continue
			}
			for i, w := range want {
				p := got[i]
				if !p.PeriodStart.Equal(w.start) || p.Revenue != w.revenue || p.Orders != w.orders || p.Units != w.units || p.Customers != w.customers || p.IsPartial != w.partial {
					t.Errorf("%s/%s[%d]: got %s %s %d %d %d %v, want %s %s %d %d %d %v", c.g, name, i,
						ymd(p.PeriodStart), p.Revenue, p.Orders, p.Units, p.Customers, p.IsPartial,
						ymd(w.start), w.revenue, w.orders, w.units, w.customers, w.partial)
					break
				}
			}
		}
	}
}

func TestTrendYoYNullForFirst364Days(t *testing.T) {
	s, _ := setup(t)
	from, _, _ := s.DataRange(context.Background())
	limit := from.AddDate(0, 0, 364)
	for _, g := range []model.TimeGrain{model.TimeGrainDay, model.TimeGrainWeekRetail, model.TimeGrainMonth} {
		pts := trend(t, s, nil, g, true)
		filled := 0
		for _, p := range pts {
			if p.PeriodStart.AddDate(0, 0, -364).Before(from) {
				if p.LastYearRevenue != nil || p.YoyPct != nil {
					t.Errorf("%s %s: LY harus null (bukan 0), dapat %v %v", g, p.Period, deref(p.LastYearRevenue), p.YoyPct)
				}
			} else if !p.IsPartial && p.LastYearRevenue != nil {
				filled++
			}
		}
		if len(pts) == 0 || !pts[0].PeriodStart.Before(limit) {
			t.Fatalf("%s: titik pertama tidak di 364 hari awal", g)
		}
		if filled == 0 {
			t.Errorf("%s: tidak ada titik dengan LY terisi setelah 364 hari", g)
		}
	}
}

func deref(p *string) string {
	if p == nil {
		return "<nil>"
	}
	return *p
}

// lyOracle: revenue fakta pada tanggal-tanggal ly_date dari hari di [start, end], filter negara opsional.
func lyOracle(t *testing.T, pool *pgxpool.Pool, start, end time.Time, countries []string) string {
	t.Helper()
	var v string
	err := pool.QueryRow(context.Background(), `
SELECT COALESCE(SUM(f.revenue), 0)::numeric(14,2)::text
FROM gold.fact_sales f JOIN gold.dim_country c USING (country_key)
WHERE f.date_key IN (SELECT r.ly_date FROM gold.dim_retail_calendar r WHERE r.date_key BETWEEN $1 AND $2)
  AND ($3::text[] IS NULL OR c.country = ANY($3))`, start, end, countries).Scan(&v)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func checkYoY(t *testing.T, label string, p *model.TrendPoint, ly string) {
	t.Helper()
	if p.LastYearRevenue == nil || *p.LastYearRevenue != ly {
		t.Errorf("%s %s: lastYearRevenue %s, oracle %s", label, p.Period, deref(p.LastYearRevenue), ly)
		return
	}
	l := rat(t, ly)
	if l.Sign() <= 0 {
		if p.YoyPct != nil {
			t.Errorf("%s %s: yoyPct harus null bila LY <= 0", label, p.Period)
		}
		return
	}
	want, _ := new(big.Rat).Mul(new(big.Rat).Quo(new(big.Rat).Sub(rat(t, p.Revenue), l), l), big.NewRat(100, 1)).Float64()
	if p.YoyPct == nil || math.Abs(*p.YoyPct-want) > 1e-9*math.Max(1, math.Abs(want)) {
		t.Errorf("%s %s: yoyPct %v, want %v", label, p.Period, p.YoyPct, want)
	}
}

func TestTrendYoYMatchesLyDate(t *testing.T) {
	s, pool := setup(t)
	from, to, _ := s.DataRange(context.Background())
	pts := trend(t, s, nil, model.TimeGrainWeekRetail, true)
	checked := 0
	for _, p := range pts {
		lyFull := !p.PeriodStart.AddDate(0, 0, -364).Before(from) && !p.PeriodEnd.AddDate(0, 0, -364).After(to)
		if p.IsPartial || !lyFull {
			if p.LastYearRevenue != nil {
				t.Errorf("%s: LY harus null (parsial=%v)", p.Period, p.IsPartial)
			}
			continue
		}
		checkYoY(t, "WEEK_RETAIL", p, lyOracle(t, pool, p.PeriodStart, p.PeriodEnd, nil))
		checked++
	}
	if checked < 40 {
		t.Fatalf("hanya %d minggu diperiksa", checked)
	}
}

func TestTrendYoYNullForPartialPoint(t *testing.T) {
	s, _ := setup(t)
	pts := trend(t, s, nil, model.TimeGrainMonth, true)
	last := pts[len(pts)-1]
	if last.Period != "2011-12" || !last.IsPartial || last.LastYearRevenue != nil || last.YoyPct != nil {
		t.Errorf("2011-12: partial %v ly %s yoy %v", last.IsPartial, deref(last.LastYearRevenue), last.YoyPct)
	}
	// Titik dipotong filter: Jan 2011 sebagian -> parsial, LY null walau LY-nya ada di dalam data.
	pts = trend(t, s, &model.SalesFilter{From: d("2011-01-15"), To: d("2011-03-31")}, model.TimeGrainMonth, true)
	if len(pts) != 3 || pts[0].Period != "2011-01" || !pts[0].IsPartial || pts[0].LastYearRevenue != nil {
		t.Fatalf("Jan 2011 terpotong: %+v", pts[0])
	}
	if pts[1].IsPartial || pts[1].LastYearRevenue == nil {
		t.Errorf("Feb 2011 penuh harus punya LY: %+v", pts[1])
	}
}

func TestTrendYoYRespectsCountryFilter(t *testing.T) {
	s, pool := setup(t)
	countries := []string{"Germany"}
	all := map[string]*model.TrendPoint{}
	for _, p := range trend(t, s, nil, model.TimeGrainMonth, true) {
		all[p.Period] = p
	}
	checked := 0
	for _, p := range trend(t, s, &model.SalesFilter{Countries: countries}, model.TimeGrainMonth, true) {
		if p.LastYearRevenue == nil {
			continue
		}
		checkYoY(t, "MONTH Germany", p, lyOracle(t, pool, p.PeriodStart, p.PeriodEnd, countries))
		if a := all[p.Period]; a == nil || a.LastYearRevenue == nil || *a.LastYearRevenue == *p.LastYearRevenue {
			t.Errorf("%s: LY Germany sama dengan LY semua negara", p.Period)
		}
		checked++
	}
	if checked < 5 {
		t.Fatalf("hanya %d bulan dengan LY", checked)
	}
}

func TestTrendPartialFlags(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	from, to, _ := s.DataRange(ctx)
	months := map[string]bool{}
	for _, p := range trend(t, s, nil, model.TimeGrainMonth, false) {
		months[p.Period] = p.IsPartial
	}
	// 2009-12 tidak parsial: data mulai 2009-12-01 sehingga bulan itu seluruhnya di dalam rentang data
	// (sama dengan monthly_sales.is_partial_month). 2011-12 parsial karena data berakhir 9 Des.
	if months["2009-12"] || !months["2011-12"] || months["2010-06"] {
		t.Errorf("parsial bulan: 2009-12=%v 2011-12=%v 2010-06=%v", months["2009-12"], months["2011-12"], months["2010-06"])
	}
	for _, p := range trend(t, s, nil, model.TimeGrainDay, false) {
		if p.IsPartial {
			t.Fatalf("DAY %s parsial", p.Period)
		}
	}
	// WEEK_RETAIL: dari batas minggu vs rentang data (oracle dari dim langsung).
	for _, p := range trend(t, s, nil, model.TimeGrainWeekRetail, false) {
		var ws, we time.Time
		if err := pool.QueryRow(ctx, `SELECT retail_week_start, retail_week_end FROM gold.dim_retail_calendar WHERE date_key = $1`, p.PeriodStart).Scan(&ws, &we); err != nil {
			t.Fatal(err)
		}
		want := ws.Before(from) || we.After(to)
		if !p.PeriodStart.Equal(ws) || !p.PeriodEnd.Equal(we) || p.IsPartial != want {
			t.Errorf("WEEK %s: %s..%s parsial %v, want %s..%s %v", p.Period, ymd(p.PeriodStart), ymd(p.PeriodEnd), p.IsPartial, ymd(ws), ymd(we), want)
		}
	}
	// PERIOD_RETAIL: bendera is_partial di dim_retail_calendar, batas = min/max date_key periode di dim.
	for _, p := range trend(t, s, nil, model.TimeGrainPeriodRetail, false) {
		var ps, pe time.Time
		var flag bool
		err := pool.QueryRow(ctx, `
SELECT MIN(r.date_key), MAX(r.date_key), bool_or(r.is_partial)
FROM gold.dim_retail_calendar r
JOIN (SELECT retail_year, retail_period FROM gold.dim_retail_calendar WHERE date_key = $1) k USING (retail_year, retail_period)`,
			p.PeriodStart).Scan(&ps, &pe, &flag)
		if err != nil {
			t.Fatal(err)
		}
		if !p.PeriodStart.Equal(ps) || !p.PeriodEnd.Equal(pe) || p.IsPartial != flag {
			t.Errorf("PERIOD %s: %s..%s parsial %v, want %s..%s %v", p.Period, ymd(p.PeriodStart), ymd(p.PeriodEnd), p.IsPartial, ymd(ps), ymd(pe), flag)
		}
	}
	// Rentang terpotong filter: titik pertama/terakhir parsial, tengah tidak.
	pts := trend(t, s, &model.SalesFilter{From: d("2010-03-10"), To: d("2010-09-20")}, model.TimeGrainMonth, false)
	if len(pts) != 7 || !pts[0].IsPartial || !pts[6].IsPartial || pts[3].IsPartial {
		t.Errorf("filter terpotong: %d titik, awal %v akhir %v tengah %v", len(pts), pts[0].IsPartial, pts[len(pts)-1].IsPartial, pts[3].IsPartial)
	}
}

func TestTrendNotImplementedGrains(t *testing.T) {
	s := &store.Store{} // tanpa pool: error harus muncul sebelum menyentuh DB
	for _, g := range []model.TimeGrain{model.TimeGrainFiscalQuarter, model.TimeGrainFiscalYear} {
		_, err := s.SalesTrend(context.Background(), nil, g, true)
		var ge *gqlerror.Error
		if !errors.As(err, &ge) || ge.Extensions["code"] != "NOT_IMPLEMENTED" {
			t.Errorf("%s: want NOT_IMPLEMENTED, got %v", g, err)
		}
	}
}

func TestTrendEmptyResult(t *testing.T) {
	s, _ := setup(t)
	for name, f := range map[string]*model.SalesFilter{
		"negara tak dikenal": {Countries: []string{"Atlantis"}},
		"tahun tak dikenal":  {FiscalYear: ptr(1999)},
	} {
		for _, g := range implGrains {
			pts := trend(t, s, f, g, true)
			if pts == nil || len(pts) != 0 {
				t.Errorf("%s/%s: want [] non-nil, got %v", name, g, pts)
			}
		}
	}
}

var labelRe = map[model.TimeGrain]*regexp.Regexp{
	model.TimeGrainDay:          regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`),
	model.TimeGrainWeekRetail:   regexp.MustCompile(`^\d{4}-W\d{1,2}$`),
	model.TimeGrainPeriodRetail: regexp.MustCompile(`^\d{4}-P\d{1,2}$`),
	model.TimeGrainMonth:        regexp.MustCompile(`^\d{4}-\d{2}$`),
	model.TimeGrainQuarter:      regexp.MustCompile(`^\d{4}-Q[1-4]$`),
	model.TimeGrainYear:         regexp.MustCompile(`^\d{4}$`),
	model.TimeGrainRetailYear:   regexp.MustCompile(`^\d{4}$`),
}

func TestTrendOrderedAscending(t *testing.T) {
	s, pool := setup(t)
	f := &model.SalesFilter{Countries: []string{"France"}}
	for _, g := range implGrains {
		for _, filter := range []*model.SalesFilter{nil, f} {
			pts := trend(t, s, filter, g, false)
			if len(pts) == 0 {
				t.Fatalf("%s: kosong", g)
			}
			for i, p := range pts {
				if !labelRe[g].MatchString(p.Period) || p.PeriodEnd.Before(p.PeriodStart) {
					t.Errorf("%s: label/batas salah %q %s..%s", g, p.Period, ymd(p.PeriodStart), ymd(p.PeriodEnd))
				}
				if i > 0 && !pts[i-1].PeriodStart.Before(p.PeriodStart) {
					t.Errorf("%s: tidak naik di %d (%s, %s)", g, i, pts[i-1].Period, p.Period)
				}
			}
		}
	}
	// Label minggu/periode cocok dengan dim (oracle langsung).
	var wl, pl string
	if err := pool.QueryRow(context.Background(), `SELECT retail_year || '-W' || retail_week, retail_year || '-P' || retail_period FROM gold.dim_retail_calendar WHERE date_key = '2010-06-15'`).Scan(&wl, &pl); err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	for _, g := range []model.TimeGrain{model.TimeGrainWeekRetail, model.TimeGrainPeriodRetail} {
		for _, p := range trend(t, s, &model.SalesFilter{From: d("2010-06-15"), To: d("2010-06-15")}, g, false) {
			found[p.Period] = true
		}
	}
	if !found[wl] || !found[pl] {
		t.Errorf("label %s/%s tidak ditemukan: %v", wl, pl, found)
	}
}

func factSum(t *testing.T, pool *pgxpool.Pool, from, to time.Time) string {
	t.Helper()
	var v string
	if err := pool.QueryRow(context.Background(),
		`SELECT COALESCE(SUM(revenue), 0)::numeric(14,2)::text FROM gold.fact_sales WHERE date_key BETWEEN $1 AND $2`, from, to).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestTrendQuarterMatchesFact(t *testing.T) {
	s, pool := setup(t)
	pts := trend(t, s, nil, model.TimeGrainQuarter, false)
	if len(pts) < 8 {
		t.Fatalf("hanya %d kuartal", len(pts))
	}
	re := regexp.MustCompile(`^\d{4}-Q[1-4]$`)
	sum := new(big.Rat)
	for _, p := range pts {
		if !re.MatchString(p.Period) {
			t.Errorf("format period %q", p.Period)
		}
		if p.PeriodStart.Day() != 1 || (p.PeriodStart.Month()-1)%3 != 0 || ymd(p.PeriodEnd) != ymd(p.PeriodStart.AddDate(0, 3, -1)) {
			t.Errorf("%s: batas %s..%s bukan kuartal", p.Period, ymd(p.PeriodStart), ymd(p.PeriodEnd))
		}
		if want := factSum(t, pool, p.PeriodStart, p.PeriodEnd); p.Revenue != want {
			t.Errorf("%s: revenue %s, fakta %s", p.Period, p.Revenue, want)
		}
		sum.Add(sum, rat(t, p.Revenue))
	}
	var total string
	if err := pool.QueryRow(context.Background(), `SELECT SUM(revenue)::numeric(14,2)::text FROM gold.fact_sales`).Scan(&total); err != nil {
		t.Fatal(err)
	}
	if sum.Cmp(rat(t, total)) != 0 {
		t.Errorf("jumlah %s, fakta %s", sum.FloatString(2), total)
	}
}

// quarterLabel memformat tanggal menjadi label kuartal kalender "YYYY-Qn".
func quarterLabel(x time.Time) string {
	return fmt.Sprintf("%d-Q%d", x.Year(), (int(x.Month())-1)/3+1)
}

// Kuartal pertama/terakhir parsial karena data mulai/berakhir di tengah kuartal; labelnya diturunkan
// dari DataRange store (bukan ditulis tangan) dan keparsialan diperiksa terhadap batas kuartal.
func TestTrendQuarterPartialEdges(t *testing.T) {
	s, _ := setup(t)
	from, to, err := s.DataRange(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	pts := trend(t, s, nil, model.TimeGrainQuarter, false)
	first, last := pts[0], pts[len(pts)-1]
	if first.Period != quarterLabel(from) {
		t.Errorf("awal %s, want %s", first.Period, quarterLabel(from))
	}
	if last.Period != quarterLabel(to) {
		t.Errorf("akhir %s, want %s", last.Period, quarterLabel(to))
	}
	// Parsial = data tidak menutup seluruh kuartal (dihitung dari rentang data, bukan ditetapkan).
	for _, p := range pts {
		if want := from.After(p.PeriodStart) || to.Before(p.PeriodEnd); p.IsPartial != want {
			t.Errorf("%s: isPartial=%v, want %v (data %s..%s, kuartal %s..%s)", p.Period, p.IsPartial, want,
				ymd(from), ymd(to), ymd(p.PeriodStart), ymd(p.PeriodEnd))
		}
	}
}

// Filter di tengah data memotong kuartal: kuartal itu parsial dan LY null; kuartal penuh sesudahnya
// tetap punya LY (jendela LY dihitung dari seluruh data, bukan dari filter).
func TestTrendQuarterCutByFilter(t *testing.T) {
	s, pool := setup(t)
	pts := trend(t, s, &model.SalesFilter{From: d("2010-02-15")}, model.TimeGrainQuarter, true)
	by := map[string]*model.TrendPoint{}
	for _, p := range pts {
		by[p.Period] = p
	}
	cut := by["2010-Q1"]
	if cut == nil || pts[0] != cut {
		t.Fatalf("kuartal pertama harus 2010-Q1, dapat %+v", pts[0])
	}
	if !cut.IsPartial || cut.LastYearRevenue != nil || cut.YoyPct != nil {
		t.Errorf("2010-Q1 terpotong: partial=%v ly=%s yoy=%v", cut.IsPartial, deref(cut.LastYearRevenue), cut.YoyPct)
	}
	if full := by["2011-Q1"]; full == nil || full.IsPartial || full.LastYearRevenue == nil {
		t.Errorf("2011-Q1 penuh harus punya LY: %+v", full)
	} else {
		checkYoY(t, "QUARTER", full, lyOracle(t, pool, full.PeriodStart, full.PeriodEnd, nil))
	}
}

func TestTrendQuarterLastYear(t *testing.T) {
	s, pool := setup(t)
	pts := trend(t, s, nil, model.TimeGrainQuarter, true)
	by := map[string]*model.TrendPoint{}
	for _, p := range pts {
		by[p.Period] = p
	}
	q := by["2011-Q1"]
	if q == nil {
		t.Fatal("2011-Q1 tidak ada")
	}
	checkYoY(t, "QUARTER", q, lyOracle(t, pool, q.PeriodStart, q.PeriodEnd, nil))
	// bergeser 364 hari dari 2011-01-01..2011-03-31 -> 2010-01-02..2010-04-01
	if want := factSum(t, pool, q.PeriodStart.AddDate(0, 0, -364), q.PeriodEnd.AddDate(0, 0, -364)); q.LastYearRevenue == nil || *q.LastYearRevenue != want {
		t.Errorf("2011-Q1 LY %s, fakta %s", deref(q.LastYearRevenue), want)
	}
	for _, k := range []string{"2009-Q4", "2010-Q1"} {
		if p := by[k]; p == nil || p.LastYearRevenue != nil {
			t.Errorf("%s: LY harus null", k)
		}
	}
}

// Kasus pembeda: LY kuartal itu BERADA di dalam data, jadi LY null hanya bisa berasal dari aturan
// parsial. Kontrol tanpa pemotongan pada kuartal yang sama punya LY.
func TestTrendQuarterCutHasNullLyEvenWhenLyInData(t *testing.T) {
	s, pool := setup(t)
	find := func(f *model.SalesFilter) *model.TrendPoint {
		for _, p := range trend(t, s, f, model.TimeGrainQuarter, true) {
			if p.Period == "2011-Q1" {
				return p
			}
		}
		t.Fatal("2011-Q1 tidak ada")
		return nil
	}
	if ly := factSum(t, pool, *d("2010-01-02"), *d("2010-04-01")); ly == "0.00" {
		t.Fatalf("premis: LY 2011-Q1 harus berisi data, dapat %s", ly)
	}
	ctrl := find(&model.SalesFilter{From: d("2011-01-01")})
	if ctrl.IsPartial || ctrl.LastYearRevenue == nil {
		t.Fatalf("kontrol 2011-Q1 penuh harus punya LY: partial=%v ly=%s", ctrl.IsPartial, deref(ctrl.LastYearRevenue))
	}
	cut := find(&model.SalesFilter{From: d("2011-02-15")})
	if !cut.IsPartial || cut.LastYearRevenue != nil || cut.YoyPct != nil {
		t.Fatalf("2011-Q1 terpotong: partial=%v ly=%s yoy=%v", cut.IsPartial, deref(cut.LastYearRevenue), cut.YoyPct)
	}
}
