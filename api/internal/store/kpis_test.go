package store_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

func d(s string) *time.Time {
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return &t
}

type direct struct {
	Revenue                  string
	Orders, Units, Customers int
}

// directQuery menghitung angka langsung dari fakta lewat pool tes (bukan lewat kode yang diuji).
func directQuery(t *testing.T, pool *pgxpool.Pool, where string, args ...any) direct {
	t.Helper()
	var x direct
	err := pool.QueryRow(context.Background(), `
SELECT COALESCE(SUM(f.revenue),0)::numeric(14,2)::text, COUNT(DISTINCT f.invoice), COALESCE(SUM(f.quantity),0), COUNT(DISTINCT f.customer_key)
FROM marts.fact_sales f JOIN marts.dim_country c USING (country_key) WHERE `+where, args...).
		Scan(&x.Revenue, &x.Orders, &x.Units, &x.Customers)
	if err != nil {
		t.Fatal(err)
	}
	return x
}

func setup(t *testing.T) (*store.Store, *pgxpool.Pool) {
	pool, _ := testdb.Pool(t)
	return &store.Store{Pool: pool}, pool
}

func TestKpisUnfilteredEqualsFactSum(t *testing.T) {
	s, pool := setup(t)
	var want string
	if err := pool.QueryRow(context.Background(), `SELECT SUM(revenue)::text FROM marts.fact_sales`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	k, err := s.Kpis(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != want {
		t.Fatalf("revenue = %s, want %s", k.Revenue, want)
	}
	t.Logf("revenue tanpa filter = %s", k.Revenue)
}

func TestKpisOrdersUnitsCustomersMatchFact(t *testing.T) {
	s, pool := setup(t)
	w := directQuery(t, pool, "true")
	k, err := s.Kpis(context.Background(), &model.SalesFilter{})
	if err != nil {
		t.Fatal(err)
	}
	if k.Orders != w.Orders || k.Units != w.Units || k.Customers != w.Customers || k.Revenue != w.Revenue {
		t.Fatalf("got %+v want %+v", k, w)
	}
	if k.AvgOrderValue == nil {
		t.Fatal("avgOrderValue nil")
	}
	var avg string
	if err := pool.QueryRow(context.Background(), `SELECT round(SUM(revenue)/COUNT(DISTINCT invoice),2)::text FROM marts.fact_sales`).Scan(&avg); err != nil {
		t.Fatal(err)
	}
	if *k.AvgOrderValue != avg {
		t.Fatalf("avg = %s want %s", *k.AvgOrderValue, avg)
	}
}

func TestCustomersNeverSummedAcrossMonths(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	var m1, m2 int
	q := `SELECT COUNT(DISTINCT customer_key) FROM marts.fact_sales WHERE date_key BETWEEN $1 AND $2`
	pool.QueryRow(ctx, q, "2011-01-01", "2011-01-31").Scan(&m1)
	pool.QueryRow(ctx, q, "2011-02-01", "2011-02-28").Scan(&m2)
	both := directQuery(t, pool, "f.date_key BETWEEN '2011-01-01' AND '2011-02-28'")
	k, err := s.Kpis(ctx, &model.SalesFilter{From: d("2011-01-01"), To: d("2011-02-28")})
	if err != nil {
		t.Fatal(err)
	}
	if k.Customers != both.Customers {
		t.Fatalf("customers = %d, want distinct gabungan %d", k.Customers, both.Customers)
	}
	if k.Customers >= m1+m2 {
		t.Fatalf("customers %d harus < jumlah per bulan %d+%d (ada pelanggan berulang)", k.Customers, m1, m2)
	}
}

// Jalur fakta untuk rentang penuh data dibandingkan dengan jalur curated (SUM daily_sales) untuk revenue dan units.
func TestKpisFilteredPathMatchesCuratedPath(t *testing.T) {
	s, pool := setup(t)
	var rev string
	var units int
	if err := pool.QueryRow(context.Background(), `SELECT SUM(revenue)::numeric(14,2)::text, SUM(units) FROM marts.daily_sales`).Scan(&rev, &units); err != nil {
		t.Fatal(err)
	}
	from, to, _ := s.DataRange(context.Background())
	k, err := s.Kpis(context.Background(), &model.SalesFilter{From: &from, To: &to})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != rev || k.Units != units {
		t.Fatalf("fakta %s/%d != curated %s/%d", k.Revenue, k.Units, rev, units)
	}
}

func TestKpisCountryFilter(t *testing.T) {
	s, pool := setup(t)
	w := directQuery(t, pool, "c.country = $1", "United Kingdom")
	k, err := s.Kpis(context.Background(), &model.SalesFilter{Countries: []string{"United Kingdom"}})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != w.Revenue || k.Orders != w.Orders || k.Units != w.Units || k.Customers != w.Customers {
		t.Fatalf("got %+v want %+v", k, w)
	}
}

func TestKpisEmptyResult(t *testing.T) {
	s, _ := setup(t)
	k, err := s.Kpis(context.Background(), &model.SalesFilter{Countries: []string{"Atlantis"}})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != "0.00" || k.Orders != 0 || k.Units != 0 || k.Customers != 0 || k.AvgOrderValue != nil {
		t.Fatalf("%+v", k)
	}
}

func TestKpisCountriesInjectionSafe(t *testing.T) {
	s, pool := setup(t)
	k, err := s.Kpis(context.Background(), &model.SalesFilter{Countries: []string{"'; DROP TABLE marts.fact_sales;--"}})
	if err != nil || k.Orders != 0 || k.Revenue != "0.00" {
		t.Fatalf("%+v %v", k, err)
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM marts.fact_sales`).Scan(&n); err != nil || n == 0 {
		t.Fatalf("tabel rusak: %d %v", n, err)
	}
}

func TestKpisFromAfterToRejected(t *testing.T) {
	s, _ := setup(t)
	_, err := s.Kpis(context.Background(), &model.SalesFilter{From: d("2011-02-01"), To: d("2011-01-01")})
	if !isBadInput(err) {
		t.Fatalf("want BAD_USER_INPUT, got %v", err)
	}
}

func TestKpisFiscalYearIntersectsRange(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	var fyStart, fyEnd time.Time
	var fy int
	// tahun fiskal yang seluruhnya ada di data
	if err := pool.QueryRow(ctx, `SELECT fiscal_year, MIN(fiscal_year_start), MAX(fiscal_year_end) FROM marts.dim_date
	  WHERE fiscal_year_start >= (SELECT MIN(date_key) FROM marts.fact_sales) AND fiscal_year_end <= (SELECT MAX(date_key) FROM marts.fact_sales)
	  GROUP BY fiscal_year ORDER BY fiscal_year LIMIT 1`).Scan(&fy, &fyStart, &fyEnd); err != nil {
		t.Skipf("tidak ada tahun fiskal penuh di data: %v", err)
	}
	w := directQuery(t, pool, "f.date_key BETWEEN $1 AND $2", fyStart, fyEnd)
	k, err := s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != w.Revenue || k.Orders != w.Orders {
		t.Fatalf("fy only: %+v want %+v", k, w)
	}
	if k.IsPartial {
		t.Fatal("tahun fiskal penuh di dalam data tidak boleh parsial")
	}
	// irisan dengan from/to: 3 bulan pertama tahun itu
	to := fyStart.AddDate(0, 3, -1)
	w = directQuery(t, pool, "f.date_key BETWEEN $1 AND $2", fyStart, to)
	k, err = s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy, To: &to})
	if err != nil || k.Revenue != w.Revenue || !k.IsPartial {
		t.Fatalf("irisan: %+v %v want %+v partial", k, err, w)
	}
	// irisan kosong: from setelah akhir tahun fiskal -> kosong, bukan error
	from := fyEnd.AddDate(0, 0, 1)
	k, err = s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy, From: &from})
	if err != nil || k.Orders != 0 || k.Revenue != "0.00" {
		t.Fatalf("kosong: %+v %v", k, err)
	}
	bad := 1800
	k, err = s.Kpis(ctx, &model.SalesFilter{FiscalYear: &bad})
	if err != nil || k.Orders != 0 {
		t.Fatalf("tahun tak dikenal: %+v %v", k, err)
	}
	// retail year
	var ry int
	var rs, re time.Time
	if err := pool.QueryRow(ctx, `SELECT retail_year, MIN(retail_year_start), MAX(retail_year_end) FROM marts.dim_retail_calendar
	  WHERE retail_year_start >= (SELECT MIN(date_key) FROM marts.fact_sales) AND retail_year_end <= (SELECT MAX(date_key) FROM marts.fact_sales)
	  GROUP BY retail_year ORDER BY retail_year LIMIT 1`).Scan(&ry, &rs, &re); err != nil {
		t.Fatalf("tahun retail penuh di dalam data harus ada: %v", err)
	}
	w = directQuery(t, pool, "f.date_key BETWEEN $1 AND $2", rs, re)
	k, err = s.Kpis(ctx, &model.SalesFilter{RetailYear: &ry})
	if err != nil || k.Revenue != w.Revenue || k.IsPartial {
		t.Fatalf("retail: %+v %v want %+v", k, err, w)
	}
}

// fiscalYear dan retailYear sekaligus: batas = irisan keduanya (max awal, min akhir), dibandingkan dengan SQL independen.
func TestKpisFiscalAndRetailYearIntersect(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	span := func(q string, y int) (a, b time.Time) {
		if err := pool.QueryRow(ctx, q, y).Scan(&a, &b); err != nil {
			t.Fatal(err)
		}
		return
	}
	const fq = `SELECT MIN(fiscal_year_start), MAX(fiscal_year_end) FROM marts.dim_date WHERE fiscal_year = $1`
	const rq = `SELECT MIN(retail_year_start), MAX(retail_year_end) FROM marts.dim_retail_calendar WHERE retail_year = $1`
	fy, ry := 2011, 2011 // fiskal 2010-04-01..2011-03-31, retail 2011-01-30..2012-01-28
	fa, fb := span(fq, fy)
	ra, rb := span(rq, ry)
	lo, hi := fa, fb
	if ra.After(lo) {
		lo = ra
	}
	if rb.Before(hi) {
		hi = rb
	}
	if !lo.Before(hi) || lo.Equal(fa) || hi.Equal(rb) {
		t.Fatalf("fixture tahun tidak membentuk irisan sejati: %v..%v", lo, hi)
	}
	w := directQuery(t, pool, "f.date_key BETWEEN $1 AND $2", lo, hi)
	k, err := s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy, RetailYear: &ry})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue != w.Revenue || k.Orders != w.Orders || k.Units != w.Units || k.Customers != w.Customers {
		t.Fatalf("irisan dua tahun: %+v want %+v (rentang %v..%v)", k, w, lo, hi)
	}
	r, err := s.ResolveFilter(ctx, &model.SalesFilter{FiscalYear: &fy, RetailYear: &ry})
	if err != nil || !r.From.Equal(lo) || !r.To.Equal(hi) || r.Empty {
		t.Fatalf("resolved %v..%v empty=%v err=%v want %v..%v", r.From, r.To, r.Empty, err, lo, hi)
	}
	// Irisan tahun yang tidak sama dengan tahun penuh manapun -> parsial (dipotong tahun lain).
	if !k.IsPartial {
		t.Fatal("irisan yang memotong kedua tahun harus parsial")
	}
	// Urutan tidak berpengaruh dan from/to eksplisit mengiris lebih jauh.
	to := lo.AddDate(0, 0, 9)
	w = directQuery(t, pool, "f.date_key BETWEEN $1 AND $2", lo, to)
	k, err = s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy, RetailYear: &ry, To: &to})
	if err != nil || k.Revenue != w.Revenue || !k.IsPartial {
		t.Fatalf("irisan + to: %+v %v want %+v", k, err, w)
	}
	// Terpisah: fiskal 2010 (berakhir 2010-03-31) vs retail 2011 (mulai 2011-01-30) -> kosong, bukan error.
	fy2 := 2010
	k, err = s.Kpis(ctx, &model.SalesFilter{FiscalYear: &fy2, RetailYear: &ry})
	if err != nil || k.Orders != 0 || k.Revenue != "0.00" || k.AvgOrderValue != nil {
		t.Fatalf("terpisah harus kosong: %+v %v", k, err)
	}
}

func TestKpisIsPartialFlag(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	k, err := s.Kpis(ctx, nil)
	if err != nil || !k.IsPartial {
		t.Fatalf("rentang penuh data harus parsial: %+v %v", k, err)
	}
	k, err = s.Kpis(ctx, &model.SalesFilter{From: d("2011-03-01"), To: d("2011-03-31")})
	if err != nil || k.IsPartial {
		t.Fatalf("satu bulan penuh di tengah tidak parsial: %+v %v", k, err)
	}
	k, err = s.Kpis(ctx, &model.SalesFilter{From: d("2011-03-02"), To: d("2011-03-31")})
	if err != nil || !k.IsPartial {
		t.Fatalf("bulan terpotong harus parsial: %+v %v", k, err)
	}
	k, err = s.Kpis(ctx, &model.SalesFilter{From: d("2009-11-01"), To: d("2009-12-31")})
	if err != nil || !k.IsPartial {
		t.Fatalf("di luar awal data harus parsial: %+v %v", k, err)
	}
}

func TestKpisDataRange(t *testing.T) {
	s, pool := setup(t)
	var mn, mx time.Time
	if err := pool.QueryRow(context.Background(), `SELECT MIN(date_key), MAX(date_key) FROM marts.fact_sales`).Scan(&mn, &mx); err != nil {
		t.Fatal(err)
	}
	k, err := s.Kpis(context.Background(), &model.SalesFilter{Countries: []string{"France"}})
	if err != nil || !k.DataFrom.Equal(mn) || !k.DataTo.Equal(mx) {
		t.Fatalf("%v %v %v", k, err, mn)
	}
}

func TestKpisHonorsContext(t *testing.T) {
	s, _ := setup(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := s.Kpis(ctx, nil); err == nil {
		t.Fatal("ctx dibatalkan harus error")
	}
}

func isBadInput(err error) bool {
	var ge *gqlerror.Error
	return errors.As(err, &ge) && ge.Extensions["code"] == "BAD_USER_INPUT"
}

// lyDirect menghitung metrik pada jendela [from,to] dan jendela 364 hari sebelumnya lewat SQL independen
// (tanggal digeser langsung 364 hari, bukan dari dim_retail_calendar).
func lyDirect(t *testing.T, pool *pgxpool.Pool, from, to string, country string) (now, ly [4]float64) {
	t.Helper()
	q := `
SELECT COALESCE(SUM(f.revenue),0)::float8, COUNT(DISTINCT f.invoice)::float8, COUNT(DISTINCT f.customer_key)::float8,
       COALESCE(SUM(f.revenue)/NULLIF(COUNT(DISTINCT f.invoice),0),0)::float8
FROM marts.fact_sales f JOIN marts.dim_country c USING (country_key)
WHERE f.date_key BETWEEN $1::date AND $2::date AND ($3 = '' OR c.country = $3)`
	var a, b [4]float64
	if err := pool.QueryRow(context.Background(), q, from, to, country).Scan(&a[0], &a[1], &a[2], &a[3]); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(context.Background(),
		`WITH w AS (SELECT $1::date - 364 AS a, $2::date - 364 AS b) `+
			`SELECT COALESCE(SUM(f.revenue),0)::float8, COUNT(DISTINCT f.invoice)::float8, COUNT(DISTINCT f.customer_key)::float8,
       COALESCE(SUM(f.revenue)/NULLIF(COUNT(DISTINCT f.invoice),0),0)::float8
FROM w, marts.fact_sales f JOIN marts.dim_country c USING (country_key)
WHERE f.date_key BETWEEN w.a AND w.b AND ($3 = '' OR c.country = $3)`, from, to, country).Scan(&b[0], &b[1], &b[2], &b[3]); err != nil {
		t.Fatal(err)
	}
	return a, b
}

func pctWant(now, ly float64) float64 { return (now - ly) / ly * 100 }

func checkYoyPct(t *testing.T, name string, got *float64, now, ly float64) {
	t.Helper()
	if ly <= 0 {
		if got != nil {
			t.Fatalf("%s: want nil (LY=0), got %v", name, *got)
		}
		return
	}
	if got == nil {
		t.Fatalf("%s: nil, want %v", name, pctWant(now, ly))
	}
	if diff := *got - pctWant(now, ly); diff > 1e-6 || diff < -1e-6 {
		t.Fatalf("%s = %v, want %v", name, *got, pctWant(now, ly))
	}
}

func TestKpisYoyUnfilteredIsNull(t *testing.T) {
	s, _ := setup(t)
	k, err := s.Kpis(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if k.Yoy == nil {
		t.Fatal("yoy harus selalu ada")
	}
	if k.Yoy.RevenuePct != nil || k.Yoy.OrdersPct != nil || k.Yoy.CustomersPct != nil || k.Yoy.AvgOrderValuePct != nil {
		t.Fatalf("seluruh data: jendela LY di luar data, semua nil: %+v", k.Yoy)
	}
}

func TestKpisYoyMatchesDirect(t *testing.T) {
	s, pool := setup(t)
	k, err := s.Kpis(context.Background(), &model.SalesFilter{From: d("2011-01-01"), To: d("2011-11-30")})
	if err != nil {
		t.Fatal(err)
	}
	now, ly := lyDirect(t, pool, "2011-01-01", "2011-11-30", "")
	if ly[0] <= 0 || ly[2] <= 0 {
		t.Fatalf("fixture: LY harus berisi data: %v", ly)
	}
	checkYoyPct(t, "revenue", k.Yoy.RevenuePct, now[0], ly[0])
	checkYoyPct(t, "orders", k.Yoy.OrdersPct, now[1], ly[1])
	checkYoyPct(t, "customers", k.Yoy.CustomersPct, now[2], ly[2])
	checkYoyPct(t, "aov", k.Yoy.AvgOrderValuePct, now[3], ly[3])
	t.Logf("yoy revenue=%.4f orders=%.4f customers=%.4f aov=%.4f", *k.Yoy.RevenuePct, *k.Yoy.OrdersPct, *k.Yoy.CustomersPct, *k.Yoy.AvgOrderValuePct)
}

func TestKpisYoyCountryFilter(t *testing.T) {
	s, pool := setup(t)
	k, err := s.Kpis(context.Background(), &model.SalesFilter{From: d("2011-01-01"), To: d("2011-11-30"), Countries: []string{"Germany"}})
	if err != nil {
		t.Fatal(err)
	}
	now, ly := lyDirect(t, pool, "2011-01-01", "2011-11-30", "Germany")
	if ly[0] <= 0 {
		t.Fatalf("fixture: Germany LY kosong: %v", ly)
	}
	checkYoyPct(t, "revenue", k.Yoy.RevenuePct, now[0], ly[0])
	checkYoyPct(t, "orders", k.Yoy.OrdersPct, now[1], ly[1])
	checkYoyPct(t, "customers", k.Yoy.CustomersPct, now[2], ly[2])
	checkYoyPct(t, "aov", k.Yoy.AvgOrderValuePct, now[3], ly[3])
}

// Negara dengan penjualan di jendela sekarang tetapi tidak di jendela LY -> nil, bukan Inf.
// Premis diturunkan langsung dari fakta (bukan "negara pertama muncul 2011"): jendela LY = jendela
// sekarang digeser 364 hari. Bila data tidak punya negara seperti itu, tes GAGAL keras (t.Fatalf)
// supaya perubahan data tidak diam-diam mematikan cakupan.
func TestKpisYoyLyEmptyIsNull(t *testing.T) {
	s, pool := setup(t)
	var country string
	err := pool.QueryRow(context.Background(), `
SELECT c.country FROM marts.fact_sales f JOIN marts.dim_country c USING (country_key)
GROUP BY c.country
HAVING COUNT(*) FILTER (WHERE f.date_key BETWEEN '2011-06-01' AND '2011-11-30') > 0
   AND COUNT(*) FILTER (WHERE f.date_key BETWEEN '2011-06-01'::date - 364 AND '2011-11-30'::date - 364) = 0
ORDER BY c.country LIMIT 1`).Scan(&country)
	if err != nil {
		t.Fatalf("premis hilang: harus ada negara dengan penjualan sekarang tetapi tanpa penjualan LY: %v", err)
	}
	k, err := s.Kpis(context.Background(), &model.SalesFilter{From: d("2011-06-01"), To: d("2011-11-30"), Countries: []string{country}})
	if err != nil {
		t.Fatal(err)
	}
	if k.Revenue == "0.00" {
		t.Fatalf("%s: fixture harus punya penjualan sekarang", country)
	}
	y := k.Yoy
	if y == nil || y.RevenuePct != nil || y.OrdersPct != nil || y.CustomersPct != nil || y.AvgOrderValuePct != nil {
		t.Fatalf("%s: LY kosong harus nil: %+v", country, y)
	}
}

// Batas: jendela yang awal LY-nya tepat sehari sebelum DataFrom -> semua yoy nil; kontrol: tepat
// pada DataFrom (From = DataFrom + 364) -> yoy tersedia.
func TestKpisYoyLyStartBeforeDataFromIsNull(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	from, _, err := s.DataRange(ctx)
	if err != nil {
		t.Fatal(err)
	}
	edge := from.AddDate(0, 0, 363) // LY start = DataFrom - 1
	k, err := s.Kpis(ctx, &model.SalesFilter{From: &edge, To: ptr(edge.AddDate(0, 0, 30))})
	if err != nil {
		t.Fatal(err)
	}
	if k.Orders == 0 {
		t.Fatalf("fixture: jendela sekarang harus berisi data")
	}
	y := k.Yoy
	if y == nil || y.RevenuePct != nil || y.OrdersPct != nil || y.CustomersPct != nil || y.AvgOrderValuePct != nil {
		t.Fatalf("LY mulai sebelum DataFrom harus semua nil: %+v", y)
	}
	ok := from.AddDate(0, 0, 364) // LY start = DataFrom
	k, err = s.Kpis(ctx, &model.SalesFilter{From: &ok, To: ptr(ok.AddDate(0, 0, 30))})
	if err != nil {
		t.Fatal(err)
	}
	if k.Yoy == nil || k.Yoy.RevenuePct == nil {
		t.Fatalf("LY mulai tepat di DataFrom harus tersedia: %+v", k.Yoy)
	}
}

// Jendela sekarang tanpa order tetapi LY > 0: revenuePct = -100, avgOrderValuePct nil (tak ada AOV sekarang).
func TestKpisYoyCurrentZeroLyPositive(t *testing.T) {
	s, pool := setup(t)
	var country string
	err := pool.QueryRow(context.Background(), `
SELECT c.country FROM marts.fact_sales f JOIN marts.dim_country c USING (country_key)
GROUP BY c.country
HAVING COUNT(*) FILTER (WHERE f.date_key BETWEEN '2011-06-01' AND '2011-11-30') = 0
   AND COUNT(*) FILTER (WHERE f.date_key BETWEEN '2011-06-01'::date - 364 AND '2011-11-30'::date - 364) > 0
ORDER BY c.country LIMIT 1`).Scan(&country)
	if err != nil {
		t.Fatalf("premis hilang: harus ada negara tanpa penjualan sekarang tetapi dengan penjualan LY: %v", err)
	}
	k, err := s.Kpis(context.Background(), &model.SalesFilter{From: d("2011-06-01"), To: d("2011-11-30"), Countries: []string{country}})
	if err != nil {
		t.Fatal(err)
	}
	if k.Orders != 0 || k.Revenue != "0.00" {
		t.Fatalf("%s: jendela sekarang harus kosong: %+v", country, k)
	}
	y := k.Yoy
	if y == nil || y.RevenuePct == nil || *y.RevenuePct != -100 || y.CustomersPct == nil || *y.CustomersPct != -100 || y.OrdersPct == nil || *y.OrdersPct != -100 || y.AvgOrderValuePct != nil {
		t.Fatalf("%s: want revenuePct=-100 dan aov nil: %+v", country, y)
	}
}

func TestKpisYoyEmptyResultHasYoy(t *testing.T) {
	s, _ := setup(t)
	k, err := s.Kpis(context.Background(), &model.SalesFilter{Countries: []string{"Atlantis"}})
	if err != nil || k.Yoy == nil {
		t.Fatalf("yoy harus ada walau kosong: %+v %v", k, err)
	}
}
