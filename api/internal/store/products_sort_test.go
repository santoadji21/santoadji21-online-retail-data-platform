package store_test

import (
	"context"
	"math"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

// fxFact adalah satu baris fakta fixture dengan invoice, pelanggan, dan tanggal sendiri.
type fxFact struct {
	code, desc string
	date       string // "" = fxFrom
	invoice    string
	cust       string // kunci pelanggan; terdaftar di dim_customer bila ada di fxCustomers
	qty        int
	rev        string
}

// fxCustomers: pelanggan teridentifikasi fixture (dimasukkan ke dim_customer). "bi-test-guest" sengaja
// tidak terdaftar: barisnya mewakili transaksi tanpa Customer ID.
var fxCustomers = map[string]int{"bi-test-c1": -9001, "bi-test-c2": -9002, "bi-test-c3": -9003, "bi-test-c4": -9004, "bi-test-c5": -9005}

// factTx membuat transaksi fixture (selalu di-rollback) berisi negara fixture, pelanggan fixture, dan
// baris fakta per invoice. Produk dibuat sekali per kode.
func factTx(t *testing.T, facts []fxFact) pgx.Tx {
	t.Helper()
	tx := fixtureTx(t, nil)
	ctx := context.Background()
	for k, id := range fxCustomers {
		if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_customer (customer_key, customer_id) VALUES ($1,$2)`, k, id); err != nil {
			t.Fatal(err)
		}
	}
	seen := map[string]bool{}
	for i, f := range facts {
		pk := "bi-test-pk-" + f.code
		if !seen[f.code] {
			seen[f.code] = true
			if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_product VALUES ($1,$2,$3)`, pk, f.code, f.desc); err != nil {
				t.Fatal(err)
			}
		}
		date := f.date
		if date == "" {
			date = fxFrom
		}
		if _, err := tx.Exec(ctx, `INSERT INTO marts.fact_sales (sales_key,date_key,product_key,customer_key,country_key,quantity,revenue,invoice)
VALUES ($1,$2::date,$3,$4,$5,$6,$7::numeric,$8)`, "bi-test-sk-"+f.code+"-"+string(rune('a'+i)), date, pk, f.cust, fxCountry, f.qty, f.rev, "bi-test-inv-"+f.invoice); err != nil {
			t.Fatal(err)
		}
	}
	return tx
}

// Fixture urutan: revenue BULK1 > SPREAD > MANY > HALF > LINES, tetapi orders, customers, dan units
// mengurutkan produk secara berbeda.
var fxSortFacts = []fxFact{
	// BULK1: satu invoice dominan (100 dari 110 unit) -> bulkDriven.
	{code: "BULK1", desc: "BULK ONE", invoice: "b1", cust: "bi-test-c1", qty: 100, rev: "500.00"},
	{code: "BULK1", desc: "BULK ONE", invoice: "b2", cust: "bi-test-c2", qty: 10, rev: "50.00"},
	// SPREAD: enam invoice @5 unit; tiga pelanggan teridentifikasi + satu tamu -> customers 3.
	{code: "SPREAD", desc: "SPREAD", invoice: "s1", cust: "bi-test-c1", qty: 5, rev: "20.00"},
	{code: "SPREAD", desc: "SPREAD", invoice: "s2", cust: "bi-test-c1", qty: 5, rev: "20.00"},
	{code: "SPREAD", desc: "SPREAD", invoice: "s3", cust: "bi-test-c2", qty: 5, rev: "20.00"},
	{code: "SPREAD", desc: "SPREAD", invoice: "s4", cust: "bi-test-c2", qty: 5, rev: "20.00"},
	{code: "SPREAD", desc: "SPREAD", invoice: "s5", cust: "bi-test-c3", qty: 5, rev: "20.00"},
	{code: "SPREAD", desc: "SPREAD", invoice: "s6", cust: "bi-test-guest", qty: 5, rev: "20.00"},
	// MANY: empat invoice, empat pelanggan.
	{code: "MANY", desc: "MANY", invoice: "m1", cust: "bi-test-c1", qty: 2, rev: "10.00"},
	{code: "MANY", desc: "MANY", invoice: "m2", cust: "bi-test-c2", qty: 2, rev: "10.00"},
	{code: "MANY", desc: "MANY", invoice: "m3", cust: "bi-test-c3", qty: 2, rev: "10.00"},
	{code: "MANY", desc: "MANY", invoice: "m4", cust: "bi-test-c4", qty: 2, rev: "10.00"},
	// HALF: tepat 50% -> batas bulkDriven (2 x 10 >= 20) bernilai true.
	{code: "HALF", desc: "HALF", invoice: "h1", cust: "bi-test-c1", qty: 10, rev: "15.00"},
	{code: "HALF", desc: "HALF", invoice: "h2", cust: "bi-test-c1", qty: 10, rev: "15.00"},
	// LINES: invoice l1 punya dua baris (3 + 3): maxOrderUnits = 6 (jumlah per invoice), bukan 5 (baris terbesar).
	{code: "LINES", desc: "LINES", invoice: "l1", cust: "bi-test-c5", qty: 3, rev: "5.00"},
	{code: "LINES", desc: "LINES", invoice: "l1", cust: "bi-test-c5", qty: 3, rev: "5.00"},
	{code: "LINES", desc: "LINES", invoice: "l2", cust: "bi-test-c5", qty: 5, rev: "5.00"},
}

func codesOf(ps []*model.ProductStat) []string {
	out := []string{}
	for _, p := range ps {
		out = append(out, p.StockCode)
	}
	return out
}

func TestTopProductsSortOrders(t *testing.T) {
	tx := factTx(t, fxSortFacts)
	ctx := context.Background()
	cases := map[model.ProductSort][]string{
		model.ProductSortRevenue:   {"BULK1", "SPREAD", "MANY", "HALF", "LINES"},
		model.ProductSortUnits:     {"BULK1", "SPREAD", "HALF", "LINES", "MANY"},
		model.ProductSortOrders:    {"SPREAD", "MANY", "BULK1", "HALF", "LINES"},
		model.ProductSortCustomers: {"MANY", "SPREAD", "BULK1", "HALF", "LINES"},
	}
	for sort, want := range cases {
		got, err := store.TopProductsOn(ctx, tx, fxResolved(), 50, true, sort)
		if err != nil {
			t.Fatalf("%s: %v", sort, err)
		}
		if !slices.Equal(codesOf(got), want) {
			t.Fatalf("%s: urutan %v want %v", sort, codesOf(got), want)
		}
		// first memotong sesudah urut
		top2, err := store.TopProductsOn(ctx, tx, fxResolved(), 2, true, sort)
		if err != nil || !slices.Equal(codesOf(top2), want[:2]) {
			t.Fatalf("%s first=2: %v %v", sort, codesOf(top2), err)
		}
	}
}

func TestTopProductsNewMetrics(t *testing.T) {
	tx := factTx(t, fxSortFacts)
	got, err := store.TopProductsOn(context.Background(), tx, fxResolved(), 50, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	type want struct {
		units, orders, customers, maxUnits int
		rev                                string
		maxPct                             float64
		bulk                               bool
	}
	exp := map[string]want{
		"BULK1":  {110, 2, 2, 100, "550.00", 100.0 / 110 * 100, true},
		"SPREAD": {30, 6, 3, 5, "120.00", 5.0 / 30 * 100, false},
		"MANY":   {8, 4, 4, 2, "40.00", 25, false},
		"HALF":   {20, 2, 1, 10, "30.00", 50, true},
		"LINES":  {11, 2, 1, 6, "15.00", 6.0 / 11 * 100, true},
	}
	if len(got) != len(exp) {
		t.Fatalf("len %d", len(got))
	}
	for _, g := range got {
		w := exp[g.StockCode]
		if g.Units != w.units || g.Orders != w.orders || g.Customers != w.customers || g.MaxOrderUnits != w.maxUnits ||
			g.Revenue != w.rev || g.BulkDriven != w.bulk || math.Abs(g.MaxOrderUnitsSharePct-w.maxPct) > 1e-9 {
			t.Fatalf("%s: got %+v want %+v", g.StockCode, *g, w)
		}
		// sharePct tetap terhadap total revenue seluruh jendela (755.00), apa pun sort-nya
		if r := map[string]float64{"BULK1": 550, "SPREAD": 120, "MANY": 40, "HALF": 30, "LINES": 15}[g.StockCode]; math.Abs(g.SharePct-r/755*100) > 1e-9 {
			t.Fatalf("%s sharePct %v", g.StockCode, g.SharePct)
		}
	}
}

// units <= 0 tidak pernah bulkDriven dan share-nya 0 (tidak membagi dengan nol).
func TestTopProductsBulkDrivenNonPositiveUnits(t *testing.T) {
	tx := factTx(t, []fxFact{
		{code: "NEG", desc: "NEG", invoice: "n1", cust: "bi-test-c1", qty: -2, rev: "4.00"},
		{code: "ZERO", desc: "ZERO", invoice: "z1", cust: "bi-test-c1", qty: 0, rev: "3.00"},
	})
	got, err := store.TopProductsOn(context.Background(), tx, fxResolved(), 50, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("len %d", len(got))
	}
	for _, g := range got {
		if g.BulkDriven || g.MaxOrderUnitsSharePct != 0 {
			t.Fatalf("%s: %+v", g.StockCode, *g)
		}
	}
}

// directProductsBy: urutan top produk langsung dari fakta untuk metrik tertentu (SQL independen).
func directProductsBy(t *testing.T, pool *pgxpool.Pool, metric string, limit int) []string {
	t.Helper()
	rows, err := pool.Query(context.Background(), `
SELECT p.stock_code FROM marts.fact_sales f JOIN marts.dim_product p USING (product_key)
LEFT JOIN marts.dim_customer dc USING (customer_key)
GROUP BY p.stock_code
ORDER BY CASE $1 WHEN 'orders' THEN COUNT(DISTINCT f.invoice) WHEN 'customers' THEN COUNT(DISTINCT dc.customer_key)
  ELSE SUM(f.quantity) END DESC, p.stock_code LIMIT $2`, metric, limit)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var c string
		if err := rows.Scan(&c); err != nil {
			t.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}

// Data asli: urutan orders/customers/units = SQL langsung dan berbeda dari urutan revenue.
func TestTopProductsSortMatchesFact(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	rev, err := s.TopProducts(ctx, nil, 10, true, model.ProductSortRevenue, true)
	if err != nil {
		t.Fatal(err)
	}
	for sort, metric := range map[model.ProductSort]string{
		model.ProductSortOrders: "orders", model.ProductSortCustomers: "customers", model.ProductSortUnits: "units",
	} {
		got, err := s.TopProducts(ctx, nil, 10, true, sort, true)
		if err != nil {
			t.Fatal(err)
		}
		if want := directProductsBy(t, pool, metric, 10); !slices.Equal(codesOf(got), want) {
			t.Fatalf("%s: %v want %v", sort, codesOf(got), want)
		}
		if slices.Equal(codesOf(got), codesOf(rev)) {
			t.Fatalf("%s: urutan sama dengan revenue %v", sort, codesOf(got))
		}
	}
}

// Data asli: PAPER CRAFT, LITTLE BIRDIE (23843) dibeli dalam satu invoice besar -> bulkDriven, angka = SQL.
func TestTopProductsBulkDrivenRealData(t *testing.T) {
	s, pool := setup(t)
	ctx := context.Background()
	got, err := s.TopProducts(ctx, nil, 50, true, model.ProductSortRevenue, true)
	if err != nil {
		t.Fatal(err)
	}
	var units, maxUnits, orders, customers int
	if err := pool.QueryRow(ctx, `
WITH inv AS (
  SELECT f.invoice, SUM(f.quantity) AS u FROM marts.fact_sales f JOIN marts.dim_product p USING (product_key)
  WHERE p.stock_code = '23843' GROUP BY f.invoice)
SELECT (SELECT SUM(u) FROM inv), (SELECT MAX(u) FROM inv), (SELECT count(*) FROM inv),
  (SELECT COUNT(DISTINCT dc.customer_key) FROM marts.fact_sales f JOIN marts.dim_product p USING (product_key)
   JOIN marts.dim_customer dc USING (customer_key) WHERE p.stock_code = '23843')`).Scan(&units, &maxUnits, &orders, &customers); err != nil {
		t.Fatal(err)
	}
	var found, spread bool
	for _, g := range got {
		if g.StockCode == "23843" {
			found = true
			if !g.BulkDriven || g.MaxOrderUnits != maxUnits || g.Units != units || g.Orders != orders || g.Customers != customers {
				t.Fatalf("23843: %+v (sql units=%d max=%d orders=%d customers=%d)", *g, units, maxUnits, orders, customers)
			}
		}
		if !g.BulkDriven {
			spread = true
		}
	}
	if !found || !spread {
		t.Fatalf("23843 ditemukan=%v, ada produk tersebar=%v", found, spread)
	}
}

// Query ringkas (detail=false) dan lengkap memberi urutan dan kolom dasar yang identik untuk REVENUE dan UNITS.
func TestTopProductsBasicMatchesFull(t *testing.T) {
	tx := factTx(t, append(append([]fxFact{}, fxSortFacts...), fxFact{code: "POST", desc: "POSTAGE", invoice: "p1", cust: "bi-test-c1", qty: 1, rev: "999.00"}))
	ctx := context.Background()
	for _, sort := range []model.ProductSort{model.ProductSortRevenue, model.ProductSortUnits} {
		for _, excl := range []bool{true, false} {
			full, err := store.TopProductsOn(ctx, tx, fxResolved(), 50, excl, sort)
			if err != nil {
				t.Fatal(err)
			}
			basic, err := store.TopProductsBasicOn(ctx, tx, fxResolved(), 50, excl, sort)
			if err != nil {
				t.Fatal(err)
			}
			if len(full) != len(basic) || len(full) < 5 {
				t.Fatalf("%s excl=%v: len %d vs %d", sort, excl, len(full), len(basic))
			}
			for i := range full {
				f, b := full[i], basic[i]
				if f.StockCode != b.StockCode || f.Description != b.Description || f.Units != b.Units || f.Revenue != b.Revenue || f.SharePct != b.SharePct {
					t.Fatalf("%s excl=%v baris %d: %+v vs %+v", sort, excl, i, *f, *b)
				}
				if b.Orders != 0 || b.BulkDriven || b.MaxOrderUnits != 0 {
					t.Fatalf("query ringkas tidak mengisi metrik tambahan: %+v", *b)
				}
			}
		}
	}
	if _, err := store.TopProductsBasicOn(ctx, tx, fxResolved(), 5, true, model.ProductSortOrders); err == nil {
		t.Fatal("query ringkas harus menolak sort ORDERS")
	}
}
