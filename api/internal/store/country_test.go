package store_test

import (
	"context"
	"math"
	"slices"
	"testing"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

type countryWant struct {
	Country       string
	Revenue       string
	Orders, Custs int
	RevF          float64
	LyRev         float64
}

// directCountries menghitung per negara langsung dari fakta (SQL independen; LY digeser 364 hari).
func directCountries(t *testing.T, from, to string) []countryWant {
	t.Helper()
	_, pool := setup(t)
	rows, err := pool.Query(context.Background(), `
SELECT COALESCE(c.country, 'Unknown'), SUM(f.revenue)::numeric(14,2)::text, COUNT(DISTINCT f.invoice), COUNT(DISTINCT f.customer_key), SUM(f.revenue)::float8,
       (SELECT COALESCE(SUM(g.revenue),0)::float8 FROM marts.fact_sales g WHERE g.country_key = f.country_key
          AND g.date_key BETWEEN $1::date - 364 AND $2::date - 364)
FROM marts.fact_sales f LEFT JOIN marts.dim_country c USING (country_key)
WHERE f.date_key BETWEEN $1::date AND $2::date
GROUP BY COALESCE(c.country, 'Unknown'), f.country_key ORDER BY 5 DESC, 1`, from, to)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []countryWant
	for rows.Next() {
		var w countryWant
		if err := rows.Scan(&w.Country, &w.Revenue, &w.Orders, &w.Custs, &w.RevF, &w.LyRev); err != nil {
			t.Fatal(err)
		}
		out = append(out, w)
	}
	return out
}

func TestCountrySummarySumsToFact(t *testing.T) {
	s, pool := setup(t)
	var total string
	if err := pool.QueryRow(context.Background(), `SELECT SUM(revenue)::numeric(14,2)::text FROM marts.fact_sales`).Scan(&total); err != nil {
		t.Fatal(err)
	}
	got, err := s.CountrySummary(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) < 10 {
		t.Fatalf("terlalu sedikit negara: %d", len(got))
	}
	var sum string
	var share float64
	for _, c := range got {
		share += c.SharePct
	}
	revs := make([]string, len(got))
	for i, c := range got {
		revs[i] = c.Revenue
	}
	if err := pool.QueryRow(context.Background(), `SELECT SUM(x::numeric)::text FROM unnest($1::text[]) x`, revs).Scan(&sum); err != nil {
		t.Fatal(err)
	}
	if sum != total {
		t.Fatalf("jumlah revenue negara = %s, want %s", sum, total)
	}
	if math.Abs(share-100) > 0.01 {
		t.Fatalf("sharePct berjumlah %v", share)
	}
	for i := 1; i < len(got); i++ {
		if got[i-1].Revenue == got[i].Revenue {
			continue
		}
		var gt bool
		_ = pool.QueryRow(context.Background(), `SELECT $1::numeric > $2::numeric`, got[i-1].Revenue, got[i].Revenue).Scan(&gt)
		if !gt {
			t.Fatalf("urutan salah di %d: %s < %s", i, got[i-1].Revenue, got[i].Revenue)
		}
	}
}

func TestCountrySummaryIgnoresCountriesFilter(t *testing.T) {
	s, _ := setup(t)
	a, err := s.CountrySummary(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.CountrySummary(context.Background(), &model.SalesFilter{Countries: []string{"Germany"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(a) != len(b) {
		t.Fatalf("len %d vs %d", len(a), len(b))
	}
	for i := range a {
		if a[i].Country != b[i].Country || a[i].Revenue != b[i].Revenue {
			t.Fatalf("beda di %d: %+v vs %+v", i, a[i], b[i])
		}
	}
}

func TestCountrySummaryDateWindow(t *testing.T) {
	s, _ := setup(t)
	want := directCountries(t, "2011-03-01", "2011-05-31")
	got, err := s.CountrySummary(context.Background(), &model.SalesFilter{From: d("2011-03-01"), To: d("2011-05-31")})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != len(want) || len(want) == 0 {
		t.Fatalf("len %d want %d", len(got), len(want))
	}
	for i, w := range want {
		g := got[i]
		if g.Country != w.Country || g.Revenue != w.Revenue || g.Orders != w.Orders || g.Customers != w.Custs {
			t.Fatalf("baris %d: got %+v want %+v", i, g, w)
		}
	}
}

func TestCountrySummaryEmptyWindow(t *testing.T) {
	s, _ := setup(t)
	got, err := s.CountrySummary(context.Background(), &model.SalesFilter{From: d("2030-01-01"), To: d("2030-02-01")})
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("want slice kosong non-nil, got %v", got)
	}
}

func TestCountrySummaryFromAfterToIsBadInput(t *testing.T) {
	s, _ := setup(t)
	_, err := s.CountrySummary(context.Background(), &model.SalesFilter{From: d("2011-05-01"), To: d("2011-04-01")})
	if err == nil {
		t.Fatal("from > to harus error")
	}
}

func TestCountrySummaryYoy(t *testing.T) {
	s, _ := setup(t)
	want := directCountries(t, "2011-01-01", "2011-11-30")
	got, err := s.CountrySummary(context.Background(), &model.SalesFilter{From: d("2011-01-01"), To: d("2011-11-30")})
	if err != nil {
		t.Fatal(err)
	}
	var withNil, withVal int
	for i, w := range want {
		g := got[i]
		if g.Country != w.Country {
			t.Fatalf("urutan: %s vs %s", g.Country, w.Country)
		}
		if w.LyRev <= 0 {
			if g.YoyPct != nil {
				t.Fatalf("%s: LY=0 harus nil, dapat %v", g.Country, *g.YoyPct)
			}
			withNil++
			continue
		}
		if g.YoyPct == nil {
			t.Fatalf("%s: yoy nil", g.Country)
		}
		if exp := (w.RevF - w.LyRev) / w.LyRev * 100; math.Abs(*g.YoyPct-exp) > 1e-6 {
			t.Fatalf("%s: yoy %v want %v", g.Country, *g.YoyPct, exp)
		}
		withVal++
	}
	if withVal == 0 || withNil == 0 {
		t.Fatalf("fixture harus campuran: val=%d nil=%d", withVal, withNil)
	}
	// Seluruh data: jendela LY di luar data -> semua nil.
	all, _ := s.CountrySummary(context.Background(), nil)
	for _, g := range all {
		if g.YoyPct != nil {
			t.Fatalf("tanpa filter yoy harus nil: %s", g.Country)
		}
	}
}

// Fixture di transaksi yang selalu di-rollback: jendela 2030-06 hanya berisi baris fixture.
// Dua negara dengan revenue sama harus terurut menurut nama, dan baris fakta tanpa baris dim_country
// (country_key yatim) harus muncul sebagai 'Unknown' (cabang COALESCE + LEFT JOIN), bukan hilang.
func TestCountrySummaryTieBreakAndUnknownFallback(t *testing.T) {
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_product VALUES ('bi-test-pk-cs','bi-test-cs','x')`); err != nil {
		t.Fatal(err)
	}
	// country_key 'bi-test-orphan' sengaja tidak punya baris di dim_country.
	rows := []struct{ country, key, rev string }{
		{"bi-test-b-land", "bi-test-b-land", "50.00"},
		{"bi-test-a-land", "bi-test-a-land", "50.00"},
		{"bi-test-c-land", "bi-test-c-land", "80.00"},
		{"", "bi-test-orphan", "10.00"},
	}
	for i, r := range rows {
		if r.country != "" {
			if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_country VALUES ($1,$1)`, r.country); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO marts.fact_sales (sales_key,date_key,product_key,customer_key,country_key,quantity,revenue,invoice)
VALUES ($1,$2::date,'bi-test-pk-cs','bi-test-cust',$3,1,$4::numeric,$5)`, "bi-test-cs-sk-"+r.key, fxFrom, r.key, r.rev, "bi-test-cs-inv-"+string(rune('a'+i))); err != nil {
			t.Fatal(err)
		}
	}
	got, err := store.CountrySummaryOn(ctx, tx, fxResolved())
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, c := range got {
		names = append(names, c.Country)
	}
	want := []string{"bi-test-c-land", "bi-test-a-land", "bi-test-b-land", "Unknown"}
	if !slices.Equal(names, want) {
		t.Fatalf("urutan %v want %v", names, want)
	}
	if got[3].Revenue != "10.00" {
		t.Fatalf("Unknown revenue %s", got[3].Revenue)
	}
}
