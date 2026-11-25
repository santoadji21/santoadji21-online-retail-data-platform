package store_test

import (
	"context"
	"errors"
	"math"
	"slices"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

type productWant struct {
	Code, Desc, Rev string
	Units           int
	RevF, Total     float64
}

// directProducts menghitung top produk langsung dari fakta (SQL independen dari kode yang diuji).
// country "" = semua negara. Tanpa pengecualian kode layanan (dim_product asli tidak memuatnya).
func directProducts(t *testing.T, pool *pgxpool.Pool, from, to, country string, limit int) []productWant {
	t.Helper()
	rows, err := pool.Query(context.Background(), `
WITH w AS (
  SELECT f.product_key, f.quantity, f.revenue FROM marts.fact_sales f
  JOIN marts.dim_country c USING (country_key)
  WHERE f.date_key BETWEEN $1::date AND $2::date AND ($3 = '' OR c.country = $3)
)
SELECT p.stock_code, p.description, SUM(w.revenue)::numeric(14,2)::text, SUM(w.quantity), SUM(w.revenue)::float8,
       (SELECT SUM(revenue)::float8 FROM w)
FROM w JOIN marts.dim_product p USING (product_key)
GROUP BY p.stock_code, p.description ORDER BY SUM(w.revenue) DESC, p.stock_code LIMIT $4`, from, to, country, limit)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []productWant
	for rows.Next() {
		var w productWant
		if err := rows.Scan(&w.Code, &w.Desc, &w.Rev, &w.Units, &w.RevF, &w.Total); err != nil {
			t.Fatal(err)
		}
		out = append(out, w)
	}
	return out
}

func checkProducts(t *testing.T, got []*model.ProductStat, want []productWant) {
	t.Helper()
	if len(got) != len(want) || len(want) == 0 {
		t.Fatalf("len %d want %d", len(got), len(want))
	}
	for i, w := range want {
		g := got[i]
		if g.StockCode != w.Code || g.Description != w.Desc || g.Revenue != w.Rev || g.Units != w.Units {
			t.Fatalf("baris %d: got %+v want %+v", i, *g, w)
		}
		if exp := w.RevF / w.Total * 100; math.Abs(g.SharePct-exp) > 1e-6 {
			t.Fatalf("baris %d sharePct %v want %v", i, g.SharePct, exp)
		}
	}
}

func TestTopProductsMatchesFact(t *testing.T) {
	s, pool := setup(t)
	for _, detail := range []bool{false, true} {
		got, err := s.TopProducts(context.Background(), nil, 8, true, model.ProductSortRevenue, detail)
		if err != nil {
			t.Fatal(err)
		}
		checkProducts(t, got, directProducts(t, pool, "1900-01-01", "2999-12-31", "", 8))
	}
	got, err := s.TopProducts(context.Background(), &model.SalesFilter{From: d("2011-03-01"), To: d("2011-05-31")}, 20, false, model.ProductSortRevenue, true)
	if err != nil {
		t.Fatal(err)
	}
	checkProducts(t, got, directProducts(t, pool, "2011-03-01", "2011-05-31", "", 20))
}

func TestTopProductsCountryFilter(t *testing.T) {
	s, pool := setup(t)
	got, err := s.TopProducts(context.Background(), &model.SalesFilter{Countries: []string{"Germany"}}, 8, true, model.ProductSortRevenue, false)
	if err != nil {
		t.Fatal(err)
	}
	want := directProducts(t, pool, "1900-01-01", "2999-12-31", "Germany", 8)
	checkProducts(t, got, want)
	all, _ := s.TopProducts(context.Background(), nil, 8, true, model.ProductSortRevenue, false)
	if all[0].Revenue == got[0].Revenue && all[0].StockCode == got[0].StockCode {
		t.Fatal("filter negara tidak berpengaruh")
	}
}

func TestTopProductsFirstBounds(t *testing.T) {
	s, _ := setup(t)
	for _, n := range []int{0, 51, -1, 1000} {
		_, err := s.TopProducts(context.Background(), nil, n, true, model.ProductSortRevenue, true)
		var ge *gqlerror.Error
		if !errors.As(err, &ge) || ge.Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("first=%d harus BAD_USER_INPUT, dapat %v", n, err)
		}
	}
	for _, n := range []int{1, 50} {
		got, err := s.TopProducts(context.Background(), nil, n, true, model.ProductSortRevenue, false)
		if err != nil || len(got) != n {
			t.Fatalf("first=%d: len %d err %v", n, len(got), err)
		}
	}
}

func TestTopProductsEmptyWindow(t *testing.T) {
	s, _ := setup(t)
	got, err := s.TopProducts(context.Background(), &model.SalesFilter{From: d("2030-01-01"), To: d("2030-02-01")}, 8, true, model.ProductSortRevenue, true)
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("want slice kosong non-nil, got %v", got)
	}
}

func TestTopProductsInjectionLikeCountryIsSafe(t *testing.T) {
	s, pool := setup(t)
	evil := "x'; DROP TABLE marts.fact_sales; --"
	got, err := s.TopProducts(context.Background(), &model.SalesFilter{Countries: []string{evil, "' OR 1=1 --"}}, 8, true, model.ProductSortRevenue, true)
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("want kosong, got %v", got)
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM marts.fact_sales`).Scan(&n); err != nil || n == 0 {
		t.Fatalf("fact_sales rusak: %d %v", n, err)
	}
}

// --- tes berbasis fixture di dalam transaksi yang selalu di-rollback (marts asli tidak tersentuh) ---

const (
	fxCountry = "bi-test-zz-land"
	fxFrom    = "2030-06-01"
	fxTo      = "2030-06-30"
)

type fxRow struct {
	code, desc string
	qty        int
	rev        string
}

func fixtureTx(t *testing.T, rows []fxRow) pgx.Tx {
	t.Helper()
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_country VALUES ($1,$1)`, fxCountry); err != nil {
		t.Fatal(err)
	}
	for i, r := range rows {
		pk := "bi-test-pk-" + r.code
		if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_product VALUES ($1,$2,$3)`, pk, r.code, r.desc); err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO marts.fact_sales (sales_key,date_key,product_key,customer_key,country_key,quantity,revenue,invoice)
VALUES ($1,$2::date,$3,'bi-test-cust',$4,$5,$6::numeric,$7)`, "bi-test-sk-"+r.code, fxFrom, pk, fxCountry, r.qty, r.rev, "bi-test-inv-"+string(rune('a'+i))); err != nil {
			t.Fatal(err)
		}
	}
	return tx
}

func fxResolved() store.ResolvedFilter {
	f, to := *d(fxFrom), *d(fxTo)
	return store.ResolvedFilter{From: f, To: to, Countries: []string{fxCountry}, Filtered: true, DataFrom: f, DataTo: to}
}

var fxService = []fxRow{
	{"POST", "POSTAGE", 1, "100.00"}, {"DOT", "DOTCOM POSTAGE", 1, "90.00"}, {"M", "Manual", 1, "80.00"},
	{"GIFT_0001_10", "Dotcomgiftshop Gift Voucher", 1, "70.00"}, {"DCGS0001", "DOTCOM SET", 1, "60.00"},
	{"ADJUST", "Adjust bad debt", 1, "55.00"}, {"C2", "CARRIAGE", 1, "40.00"}, {"BANK CHARGES", "Bank Charges", 1, "30.00"},
	{"AMAZONFEE", "AMAZON FEE", 1, "20.00"}, {"CRUK", "CRUK Commission", 1, "15.00"}, {"S", "SAMPLES", 1, "12.00"},
	{"D", "Discount", 1, "11.00"}, {"B", "Adjust bad debt", 1, "10.50"},
	// mirip kode layanan tapi barang dagangan: tidak boleh ikut dikecualikan
	{"POSTER1", "POSTER", 3, "500.00"}, {"MUG", "A MUG", -2, "400.00"}, {"GIFTBAG", "GIFT BAG", 4, "300.00"},
}

func TestTopProductsExcludesServiceCodes(t *testing.T) {
	tx := fixtureTx(t, fxService)
	ctx := context.Background()
	r := fxResolved()

	got, err := store.TopProductsOn(ctx, tx, r, 50, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	var codes []string
	for _, g := range got {
		codes = append(codes, g.StockCode)
	}
	if !slices.Equal(codes, []string{"POSTER1", "MUG", "GIFTBAG"}) {
		t.Fatalf("default harus hanya barang dagangan, dapat %v", codes)
	}
	if got[1].Units != -2 {
		t.Fatalf("units negatif harus dipertahankan, dapat %d", got[1].Units)
	}

	all, err := store.TopProductsOn(ctx, tx, r, 50, false, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != len(fxService) {
		t.Fatalf("flag false harus memuat semua %d, dapat %d", len(fxService), len(all))
	}
	have := map[string]bool{}
	for _, g := range all {
		have[g.StockCode] = true
	}
	for _, c := range []string{"POST", "DOT", "M", "GIFT_0001_10", "DCGS0001", "ADJUST", "C2", "BANK CHARGES", "AMAZONFEE", "CRUK", "S", "D", "B"} {
		if !have[c] {
			t.Fatalf("flag false: %s hilang", c)
		}
	}
}

func TestTopProductsSharePctUsesWholeWindowTotal(t *testing.T) {
	tx := fixtureTx(t, fxService)
	ctx := context.Background()
	var total float64
	if err := tx.QueryRow(ctx, `SELECT SUM(revenue)::float8 FROM marts.fact_sales WHERE country_key = $1`, fxCountry).Scan(&total); err != nil {
		t.Fatal(err)
	}
	for _, excl := range []bool{true, false} {
		got, err := store.TopProductsOn(ctx, tx, fxResolved(), 1, excl, model.ProductSortRevenue)
		if err != nil {
			t.Fatal(err)
		}
		// total jendela = 1000 + 100+90+80+70+60+55+40+30+20+15+12+11+10.5 + 300 + 400 + 500 ... dihitung langsung dari DB
		if exp := 500.0 / total * 100; math.Abs(got[0].SharePct-exp) > 1e-9 {
			t.Fatalf("excl=%v sharePct %v want %v (total %v)", excl, got[0].SharePct, exp, total)
		}
	}
	// pembagi harus memuat kode layanan: lebih kecil dari share terhadap total barang dagangan saja (1200).
	got, _ := store.TopProductsOn(ctx, tx, fxResolved(), 1, true, model.ProductSortRevenue)
	if got[0].SharePct >= 500.0/1200*100 {
		t.Fatalf("pembagi tidak memuat kode layanan: %v", got[0].SharePct)
	}
}

func TestTopProductsTieBreaksByStockCode(t *testing.T) {
	tx := fixtureTx(t, []fxRow{
		{"99991C", "C", 1, "10.00"}, {"99991A", "A", 1, "10.00"}, {"99991B", "B", 1, "10.00"}, {"99990Z", "Z", 1, "20.00"},
	})
	got, err := store.TopProductsOn(context.Background(), tx, fxResolved(), 10, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	var codes []string
	for _, g := range got {
		codes = append(codes, g.StockCode)
	}
	if !slices.Equal(codes, []string{"99990Z", "99991A", "99991B", "99991C"}) {
		t.Fatalf("urutan %v", codes)
	}
}

func TestTopProductsZeroTotalIsSafe(t *testing.T) {
	tx := fixtureTx(t, []fxRow{{"99990A", "A", 1, "5.00"}, {"99990B", "B", 1, "-5.00"}})
	got, err := store.TopProductsOn(context.Background(), tx, fxResolved(), 10, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range got {
		if math.IsNaN(g.SharePct) || math.IsInf(g.SharePct, 0) || g.SharePct != 0 {
			t.Fatalf("sharePct total nol harus 0, dapat %v", g.SharePct)
		}
	}
}

// Pencocokan kode layanan dinormalisasi di SQL: "post " (huruf kecil + spasi) tetap dikecualikan.
func TestTopProductsExcludesLowercasePaddedServiceCode(t *testing.T) {
	tx := fixtureTx(t, []fxRow{
		{"post ", "postage", 1, "100.00"}, {" gift_0001_20", "voucher", 1, "90.00"}, {"MUG2", "A MUG", 1, "10.00"},
	})
	ctx := context.Background()
	got, err := store.TopProductsOn(ctx, tx, fxResolved(), 10, true, model.ProductSortRevenue)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].StockCode != "MUG2" {
		t.Fatalf("hanya MUG2 yang tersisa, dapat %+v", got)
	}
	all, err := store.TopProductsOn(ctx, tx, fxResolved(), 10, false, model.ProductSortRevenue)
	if err != nil || len(all) != 3 {
		t.Fatalf("flag false memuat semua: %d %v", len(all), err)
	}
}

// stock_code NULL tidak boleh hilang diam-diam saat excludeServiceCodes = true.
func TestTopProductsNullStockCodeNotDropped(t *testing.T) {
	tx := fixtureTx(t, []fxRow{{"MUG3", "A MUG", 1, "10.00"}})
	ctx := context.Background()
	if _, err := tx.Exec(ctx, `INSERT INTO marts.dim_product VALUES ('bi-test-pk-null', NULL, 'no code')`); err != nil {
		t.Fatalf("fixture NULL stock_code: %v", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO marts.fact_sales (sales_key,date_key,product_key,customer_key,country_key,quantity,revenue,invoice)
VALUES ('bi-test-sk-null',$1::date,'bi-test-pk-null','bi-test-cust',$2,1,50::numeric,'bi-test-inv-null')`, fxFrom, fxCountry); err != nil {
		t.Fatal(err)
	}
	for _, excl := range []bool{true, false} {
		got, err := store.TopProductsOn(ctx, tx, fxResolved(), 10, excl, model.ProductSortRevenue)
		if err != nil {
			t.Fatalf("excl=%v: %v", excl, err)
		}
		if len(got) != 2 || got[0].StockCode != "" || got[0].Description != "no code" || got[0].Revenue != "50.00" {
			t.Fatalf("excl=%v: baris NULL hilang/salah: %+v", excl, got)
		}
	}
}

// Jaga data nyata (read-only, terikat snapshot 2011-12-09): tidak ada produk di marts.dim_product yang
// cocok dengan daftar kode layanan Go. Tidak pernah skip diam-diam: pool tes sudah melewati testdb.
func TestServiceCodesAbsentFromRealMarts(t *testing.T) {
	_, pool := setup(t)
	exact, prefixes := store.ServiceCodePatterns.Exact, store.ServiceCodePatterns.Prefixes
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM marts.dim_product p
WHERE COALESCE(UPPER(TRIM(p.stock_code)), '') = ANY($1::text[])
   OR EXISTS (SELECT 1 FROM unnest($2::text[]) x WHERE starts_with(COALESCE(UPPER(TRIM(p.stock_code)), ''), x))`,
		exact, prefixes).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("snapshot data berubah: tinjau ulang daftar kode layanan (%d produk cocok)", n)
	}
}

// Baris ber-invoice NULL tetap dihitung di units/revenue, tetapi bukan pseudo-invoice: orders dan
// maxOrderUnits hanya dari invoice nyata.
func TestTopProductsNullInvoiceIsNotAnOrder(t *testing.T) {
	tx := fixtureTx(t, []fxRow{{"NINV1", "NULL INV", 2, "5.00"}})
	ctx := context.Background()
	if _, err := tx.Exec(ctx, `INSERT INTO marts.fact_sales (sales_key,date_key,product_key,customer_key,country_key,quantity,revenue,invoice)
VALUES ('bi-test-sk-ninv-null',$1::date,'bi-test-pk-NINV1','bi-test-cust',$2,10,20::numeric,NULL)`, fxFrom, fxCountry); err != nil {
		t.Fatalf("fixture invoice NULL: %v", err)
	}
	got, err := store.TopProductsOn(ctx, tx, fxResolved(), 10, false, model.ProductSortRevenue)
	if err != nil || len(got) != 1 {
		t.Fatalf("got %v err %v", got, err)
	}
	g := got[0]
	if g.Units != 12 || g.Revenue != "25.00" || g.Orders != 1 || g.MaxOrderUnits != 2 {
		t.Fatalf("units/revenue/orders/maxOrderUnits = %d/%s/%d/%d, want 12/25.00/1/2", g.Units, g.Revenue, g.Orders, g.MaxOrderUnits)
	}
}
