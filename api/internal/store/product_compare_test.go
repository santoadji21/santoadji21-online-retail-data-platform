package store_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"

	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

const fxFromB, fxToB = "2030-07-01", "2030-07-31"

// Jendela A = Juni 2030, B = Juli 2030 (negara fixture).
//
//	A: POST 1000, PC1 100, PC2 50, PC3 30, PC5 0  -> peringkat tanpa POST: PC1 1, PC2 2, PC3 3, PC5 4
//	B: POST 1000, PC2 80, PC4 60, PC1 40, PC5 20  -> peringkat tanpa POST: PC2 1, PC4 2, PC1 3, PC5 4
var fxCompareFacts = []fxFact{
	{code: "POST", desc: "POSTAGE", invoice: "pa", cust: "bi-test-c1", qty: 1, rev: "1000.00"},
	{code: "POST", desc: "POSTAGE", date: fxFromB, invoice: "pb", cust: "bi-test-c1", qty: 1, rev: "1000.00"},
	{code: "PC1", desc: "ONE", invoice: "a1", cust: "bi-test-c1", qty: 10, rev: "100.00"},
	{code: "PC2", desc: "TWO", invoice: "a2", cust: "bi-test-c1", qty: 5, rev: "50.00"},
	{code: "PC3", desc: "THREE", invoice: "a3", cust: "bi-test-c1", qty: 3, rev: "30.00"},
	{code: "PC5", desc: "FIVE", invoice: "a5", cust: "bi-test-c1", qty: 1, rev: "0.00"},
	{code: "PC2", desc: "TWO", date: fxFromB, invoice: "b2", cust: "bi-test-c2", qty: 8, rev: "80.00"},
	{code: "PC4", desc: "FOUR", date: fxFromB, invoice: "b4", cust: "bi-test-c2", qty: 6, rev: "60.00"},
	{code: "PC1", desc: "ONE", date: fxFromB, invoice: "b1", cust: "bi-test-c2", qty: 4, rev: "40.00"},
	{code: "PC5", desc: "FIVE", date: fxFromB, invoice: "b5", cust: "bi-test-c2", qty: 2, rev: "20.00"},
}

func fxWindow(from, to string) store.ResolvedFilter {
	f, t := *d(from), *d(to)
	return store.ResolvedFilter{From: f, To: t, Countries: []string{fxCountry}, Filtered: true, DataFrom: *d(fxFrom), DataTo: *d(fxToB)}
}

func ip(n int) *int         { return &n }
func fp(f float64) *float64 { return &f }
func deltaCodes(ds []*model.ProductDelta) []string {
	out := []string{}
	for _, x := range ds {
		out = append(out, x.StockCode)
	}
	return out
}

func eqIntP(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func eqFloatP(a, b *float64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return fmt.Sprintf("%.9f", *a) == fmt.Sprintf("%.9f", *b)
}

func TestProductComparisonFixture(t *testing.T) {
	tx := factTx(t, fxCompareFacts)
	ctx := context.Background()
	a, b := fxWindow(fxFrom, fxTo), fxWindow(fxFromB, fxToB)
	got, err := store.ProductComparisonOn(ctx, tx, a, b, 100, model.ComparisonSortDiff, true)
	if err != nil {
		t.Fatal(err)
	}
	want := []model.ProductDelta{
		{StockCode: "PC1", Description: "ONE", RevenueA: "100.00", RevenueB: "40.00", Diff: "-60.00", PctChange: fp(-60), UnitsA: 10, UnitsB: 4, RankA: ip(1), RankB: ip(3), RankChange: ip(-2)},
		// hanya di B: revenueA 0.00, rankA null, pctChange null
		{StockCode: "PC4", Description: "FOUR", RevenueA: "0.00", RevenueB: "60.00", Diff: "60.00", PctChange: nil, UnitsA: 0, UnitsB: 6, RankA: nil, RankB: ip(2), RankChange: nil},
		{StockCode: "PC2", Description: "TWO", RevenueA: "50.00", RevenueB: "80.00", Diff: "30.00", PctChange: fp(60), UnitsA: 5, UnitsB: 8, RankA: ip(2), RankB: ip(1), RankChange: ip(1)},
		// hanya di A: revenueB 0.00, rankB null
		{StockCode: "PC3", Description: "THREE", RevenueA: "30.00", RevenueB: "0.00", Diff: "-30.00", PctChange: fp(-100), UnitsA: 3, UnitsB: 0, RankA: ip(3), RankB: nil, RankChange: nil},
		// ada di A dengan revenue 0: pctChange null, peringkat tetap ada
		{StockCode: "PC5", Description: "FIVE", RevenueA: "0.00", RevenueB: "20.00", Diff: "20.00", PctChange: nil, UnitsA: 1, UnitsB: 2, RankA: ip(4), RankB: ip(4), RankChange: ip(0)},
	}
	if len(got) != len(want) {
		t.Fatalf("len %d: %v", len(got), deltaCodes(got))
	}
	for i, w := range want {
		g := got[i]
		if g.StockCode != w.StockCode || g.Description != w.Description || g.RevenueA != w.RevenueA || g.RevenueB != w.RevenueB ||
			g.Diff != w.Diff || !eqFloatP(g.PctChange, w.PctChange) || g.UnitsA != w.UnitsA || g.UnitsB != w.UnitsB ||
			!eqIntP(g.RankA, w.RankA) || !eqIntP(g.RankB, w.RankB) || !eqIntP(g.RankChange, w.RankChange) {
			t.Fatalf("baris %d: got %+v want %+v", i, *g, w)
		}
	}
}

func TestProductComparisonSorts(t *testing.T) {
	tx := factTx(t, fxCompareFacts)
	ctx := context.Background()
	a, b := fxWindow(fxFrom, fxTo), fxWindow(fxFromB, fxToB)
	cases := map[model.ComparisonSort][]string{
		model.ComparisonSortDiff:       {"PC1", "PC4", "PC2", "PC3", "PC5"},
		model.ComparisonSortPct:        {"PC3", "PC1", "PC2", "PC4", "PC5"},
		model.ComparisonSortRevenueB:   {"PC2", "PC4", "PC1", "PC5", "PC3"},
		model.ComparisonSortRankChange: {"PC1", "PC2", "PC5", "PC3", "PC4"},
	}
	for sort, want := range cases {
		got, err := store.ProductComparisonOn(ctx, tx, a, b, 100, sort, true)
		if err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(deltaCodes(got), want) {
			t.Fatalf("%s: %v want %v", sort, deltaCodes(got), want)
		}
	}
}

// first memotong sesudah urut, dan peringkat tetap dihitung atas semua produk jendela (bukan top-first).
func TestProductComparisonFirstTruncatesAfterSort(t *testing.T) {
	tx := factTx(t, fxCompareFacts)
	got, err := store.ProductComparisonOn(context.Background(), tx, fxWindow(fxFrom, fxTo), fxWindow(fxFromB, fxToB), 1, model.ComparisonSortDiff, true)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].StockCode != "PC1" || !eqIntP(got[0].RankB, ip(3)) || !eqIntP(got[0].RankA, ip(1)) {
		t.Fatalf("got %+v", got)
	}
}

// excludeServiceCodes=false: POST ikut diperingkat (peringkat 1 di kedua jendela) dan menggeser produk lain.
func TestProductComparisonServiceCodes(t *testing.T) {
	tx := factTx(t, fxCompareFacts)
	ctx := context.Background()
	got, err := store.ProductComparisonOn(ctx, tx, fxWindow(fxFrom, fxTo), fxWindow(fxFromB, fxToB), 100, model.ComparisonSortRevenueB, false)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(deltaCodes(got), []string{"POST", "PC2", "PC4", "PC1", "PC5", "PC3"}) {
		t.Fatalf("%v", deltaCodes(got))
	}
	if g := got[0]; g.Diff != "0.00" || !eqFloatP(g.PctChange, fp(0)) || !eqIntP(g.RankA, ip(1)) || !eqIntP(g.RankChange, ip(0)) {
		t.Fatalf("POST %+v", *g)
	}
	if g := got[3]; g.StockCode != "PC1" || !eqIntP(g.RankA, ip(2)) || !eqIntP(g.RankB, ip(4)) {
		t.Fatalf("PC1 %+v", *g)
	}
}

// Jendela kosong: produk jendela lain tetap muncul dengan nol dan peringkat null; dua jendela kosong -> [].
func TestProductComparisonEmptyWindow(t *testing.T) {
	tx := factTx(t, fxCompareFacts)
	ctx := context.Background()
	empty := fxWindow("2031-01-01", "2031-01-31")
	got, err := store.ProductComparisonOn(ctx, tx, empty, fxWindow(fxFromB, fxToB), 100, model.ComparisonSortRevenueB, true)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(deltaCodes(got), []string{"PC2", "PC4", "PC1", "PC5"}) || got[0].RankA != nil || got[0].PctChange != nil || got[0].RevenueA != "0.00" {
		t.Fatalf("%v %+v", deltaCodes(got), got)
	}
	resolvedEmpty := empty
	resolvedEmpty.Empty = true
	got, err = store.ProductComparisonOn(ctx, tx, resolvedEmpty, resolvedEmpty, 100, model.ComparisonSortDiff, true)
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("want [] non-nil, got %v %v", got, err)
	}
}

func TestProductComparisonValidation(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	ok := model.SalesFilter{From: d("2011-01-01"), To: d("2011-01-31")}
	cases := []struct {
		name  string
		a, b  model.SalesFilter
		first int
	}{
		{"a tanpa from", model.SalesFilter{To: d("2011-01-31")}, ok, 20},
		{"a tanpa to", model.SalesFilter{From: d("2011-01-01")}, ok, 20},
		{"b tanpa from/to", ok, model.SalesFilter{}, 20},
		{"a from>to", model.SalesFilter{From: d("2011-02-01"), To: d("2011-01-01")}, ok, 20},
		{"b from>to", ok, model.SalesFilter{From: d("2011-02-01"), To: d("2011-01-01")}, 20},
		{"first 0", ok, ok, 0},
		{"first 101", ok, ok, 101},
		{"negara terlalu banyak", model.SalesFilter{From: ok.From, To: ok.To, Countries: make([]string, store.MaxCountries+1)}, ok, 20},
	}
	for _, c := range cases {
		_, err := s.ProductComparison(ctx, c.a, c.b, c.first, model.ComparisonSortDiff, true)
		var ge *gqlerror.Error
		if !errors.As(err, &ge) || ge.Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("%s: want BAD_USER_INPUT, got %v", c.name, err)
		}
	}
	for _, n := range []int{1, 100} {
		got, err := s.ProductComparison(ctx, ok, model.SalesFilter{From: d("2011-02-01"), To: d("2011-02-28")}, n, model.ComparisonSortDiff, true)
		if err != nil || len(got) != n {
			t.Fatalf("first=%d: len %d err %v", n, len(got), err)
		}
	}
}

// Data asli: UK 2010 vs 2011, tiga produk teratas menurut |diff| sama persis dengan SQL manual.
func TestProductComparisonMatchesFact(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	uk := []string{"United Kingdom"}
	a := model.SalesFilter{From: d("2010-01-01"), To: d("2010-12-31"), Countries: uk}
	b := model.SalesFilter{From: d("2011-01-01"), To: d("2011-12-31"), Countries: uk}
	got, err := s.ProductComparison(ctx, a, b, 3, model.ComparisonSortDiff, true)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := pool.Query(ctx, `
WITH w AS (
  SELECT p.stock_code, p.description, f.date_key, f.quantity, f.revenue
  FROM marts.fact_sales f JOIN marts.dim_product p USING (product_key) JOIN marts.dim_country c USING (country_key)
  WHERE c.country = 'United Kingdom'),
a AS (SELECT stock_code, description, SUM(revenue) r, SUM(quantity) u,
        ROW_NUMBER() OVER (ORDER BY SUM(revenue) DESC, stock_code) rk
      FROM w WHERE date_key BETWEEN '2010-01-01' AND '2010-12-31' GROUP BY 1, 2),
b AS (SELECT stock_code, description, SUM(revenue) r, SUM(quantity) u,
        ROW_NUMBER() OVER (ORDER BY SUM(revenue) DESC, stock_code) rk
      FROM w WHERE date_key BETWEEN '2011-01-01' AND '2011-12-31' GROUP BY 1, 2)
SELECT COALESCE(a.stock_code, b.stock_code), COALESCE(a.r, 0)::numeric(14,2)::text, COALESCE(b.r, 0)::numeric(14,2)::text,
  (COALESCE(b.r, 0) - COALESCE(a.r, 0))::numeric(14,2)::text, COALESCE(a.u, 0), COALESCE(b.u, 0), a.rk, b.rk
FROM a FULL JOIN b ON a.stock_code = b.stock_code
ORDER BY ABS(COALESCE(b.r, 0) - COALESCE(a.r, 0)) DESC, 1 LIMIT 3`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	i := 0
	for rows.Next() {
		var code, ra, rb, diff string
		var ua, ub int
		var ka, kb *int
		if err := rows.Scan(&code, &ra, &rb, &diff, &ua, &ub, &ka, &kb); err != nil {
			t.Fatal(err)
		}
		g := got[i]
		if g.StockCode != code || g.RevenueA != ra || g.RevenueB != rb || g.Diff != diff || g.UnitsA != ua || g.UnitsB != ub ||
			!eqIntP(g.RankA, ka) || !eqIntP(g.RankB, kb) {
			t.Fatalf("baris %d: got %+v want %s %s %s %s %d %d %v %v", i, *g, code, ra, rb, diff, ua, ub, ka, kb)
		}
		i++
	}
	if i != 3 || len(got) != 3 {
		t.Fatalf("baris sql %d api %d", i, len(got))
	}
}
