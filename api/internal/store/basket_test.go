package store_test

import (
	"context"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

func basketCode(err error) string {
	if ge, ok := err.(*gqlerror.Error); ok {
		c, _ := ge.Extensions["code"].(string)
		return c
	}
	return ""
}

// Hitung ulang secara independen (SQL berbeda dari store) jumlah pasangan, orders A/B, dan N untuk satu rentang.
type basketTruth struct {
	pair, oa, ob, n int64
	lift            float64
}

func truth(t *testing.T, s *store.Store, a, b string, from, to *time.Time) basketTruth {
	t.Helper()
	var x basketTruth
	err := s.Pool.QueryRow(context.Background(), `
SELECT (SELECT COALESCE(SUM(pair_orders),0) FROM marts.basket_pair_weekly p, marts.weekly_sales w
         WHERE w.retail_year=p.retail_year AND w.retail_week=p.retail_week AND p.product_a=$3 AND p.product_b=$4
           AND ($1::date IS NULL OR w.week_end>=$1) AND ($2::date IS NULL OR w.week_start<=$2)),
       (SELECT COALESCE(SUM(q.orders),0) FROM marts.basket_product_weekly q, marts.weekly_sales w
         WHERE w.retail_year=q.retail_year AND w.retail_week=q.retail_week AND q.product_key=$3
           AND ($1::date IS NULL OR w.week_end>=$1) AND ($2::date IS NULL OR w.week_start<=$2)),
       (SELECT COALESCE(SUM(q.orders),0) FROM marts.basket_product_weekly q, marts.weekly_sales w
         WHERE w.retail_year=q.retail_year AND w.retail_week=q.retail_week AND q.product_key=$4
           AND ($1::date IS NULL OR w.week_end>=$1) AND ($2::date IS NULL OR w.week_start<=$2)),
       (SELECT COALESCE(SUM(orders),0) FROM marts.weekly_sales w
         WHERE ($1::date IS NULL OR w.week_end>=$1) AND ($2::date IS NULL OR w.week_start<=$2))`,
		from, to, a, b).Scan(&x.pair, &x.oa, &x.ob, &x.n)
	if err != nil {
		t.Fatal(err)
	}
	x.lift = float64(x.pair) * float64(x.n) / (float64(x.oa) * float64(x.ob))
	return x
}

func TestBasketReadonlyRoleCanSelect(t *testing.T) {
	_, pool := setup(t)
	for _, tbl := range []string{"marts.basket_pair_weekly", "marts.basket_product_weekly", "marts.dim_product"} {
		var ok bool
		if err := pool.QueryRow(context.Background(), `SELECT has_table_privilege(current_user, $1, 'SELECT')`, tbl).Scan(&ok); err != nil || !ok {
			t.Fatalf("bi_readonly tanpa SELECT pada %s (%v)", tbl, err)
		}
	}
}

// Tanpa rentang: pasangan teratas menurut lift (pair_orders >= 30) sama dengan perhitungan independen,
// dan nilai pairOrders/lift/confidence cocok dengan jumlah mentah.
func TestBasketPairsRangelessTopByLift(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	got, err := s.BasketPairs(ctx, nil, model.BasketSortLift, 30, 5)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Pairs) != 5 || got.TotalOrders <= 0 {
		t.Fatalf("pairs=%d total=%d", len(got.Pairs), got.TotalOrders)
	}
	var wantA, wantB string
	var wantLift float64
	if err := s.Pool.QueryRow(ctx, `
WITH p AS (SELECT product_a a, product_b b, SUM(pair_orders) pr FROM marts.basket_pair_weekly GROUP BY 1,2 HAVING SUM(pair_orders) >= 30),
     pp AS (SELECT product_key k, SUM(orders) o FROM marts.basket_product_weekly GROUP BY 1),
     n AS (SELECT SUM(orders) n FROM marts.weekly_sales)
SELECT p.a, p.b, p.pr::float8 * n.n / (x.o::float8 * y.o)
FROM p JOIN pp x ON x.k = p.a JOIN pp y ON y.k = p.b, n ORDER BY 3 DESC, p.pr DESC, p.a, p.b LIMIT 1`).Scan(&wantA, &wantB, &wantLift); err != nil {
		t.Fatal(err)
	}
	top := got.Pairs[0]
	if top.ProductA != wantA || top.ProductB != wantB || math.Abs(top.Lift-wantLift) > 1e-9 {
		t.Fatalf("top %s/%s %.6f want %s/%s %.6f", top.ProductA, top.ProductB, top.Lift, wantA, wantB, wantLift)
	}
	x := truth(t, s, top.ProductA, top.ProductB, nil, nil)
	if int64(top.PairOrders) != x.pair || int64(got.TotalOrders) != x.n ||
		math.Abs(top.ConfidenceAb-float64(x.pair)/float64(x.oa)) > 1e-12 ||
		math.Abs(top.ConfidenceBa-float64(x.pair)/float64(x.ob)) > 1e-12 ||
		math.Abs(top.SupportPct-float64(x.pair)/float64(x.n)*100) > 1e-9 {
		t.Fatalf("metrik %+v vs %+v", top, x)
	}
	if top.NameA == "" || top.NameB == "" || !(top.ProductA < top.ProductB) {
		t.Fatalf("nama/urutan kunci %+v", top)
	}
	for _, p := range got.Pairs {
		if p.PairOrders < 30 {
			t.Fatalf("minPairOrders dilanggar %+v", p)
		}
	}
}

// Rentang tengah tahun dipetakan ke minggu retail yang beririsan; batas, N, dan metrik cocok dengan SQL independen.
func TestBasketPairsMidYearRangeWeekMapping(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	f := &model.SalesFilter{From: d("2011-03-01"), To: d("2011-05-31")}
	got, err := s.BasketPairs(ctx, f, model.BasketSortPairOrders, 10, 10)
	if err != nil {
		t.Fatal(err)
	}
	var ws, we time.Time
	var n int64
	if err := s.Pool.QueryRow(ctx, `SELECT MIN(week_start), MAX(week_end), SUM(orders) FROM marts.weekly_sales WHERE week_end >= '2011-03-01' AND week_start <= '2011-05-31'`).Scan(&ws, &we, &n); err != nil {
		t.Fatal(err)
	}
	if !got.AppliedFrom.Equal(ws) || !got.AppliedTo.Equal(we) || int64(got.TotalOrders) != n {
		t.Fatalf("applied %v..%v N=%d want %v..%v N=%d", got.AppliedFrom, got.AppliedTo, got.TotalOrders, ws, we, n)
	}
	if got.AppliedFrom.After(*f.From) || got.AppliedTo.Before(*f.To) {
		t.Fatal("minggu terpilih harus mencakup rentang")
	}
	if len(got.Pairs) != 10 {
		t.Fatalf("pairs %d", len(got.Pairs))
	}
	for i, p := range got.Pairs {
		x := truth(t, s, p.ProductA, p.ProductB, f.From, f.To)
		if int64(p.PairOrders) != x.pair || math.Abs(p.Lift-x.lift) > 1e-9 {
			t.Fatalf("pair %d %+v vs %+v", i, p, x)
		}
		if i > 0 && p.PairOrders > got.Pairs[i-1].PairOrders {
			t.Fatal("urutan PAIR_ORDERS salah")
		}
	}
}

func TestBasketPairsSortsAndTieBreak(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	for _, srt := range model.AllBasketSort {
		got, err := s.BasketPairs(ctx, nil, srt, 30, 40)
		if err != nil {
			t.Fatalf("%s: %v", srt, err)
		}
		key := func(p *model.BasketPair) float64 {
			switch srt {
			case model.BasketSortPairOrders:
				return float64(p.PairOrders)
			case model.BasketSortConfidence:
				return math.Max(p.ConfidenceAb, p.ConfidenceBa)
			}
			return p.Lift
		}
		for i := 1; i < len(got.Pairs); i++ {
			a, b := got.Pairs[i-1], got.Pairs[i]
			if key(a) < key(b)-1e-12 {
				t.Fatalf("%s: urutan salah di %d", srt, i)
			}
		}
		again, _ := s.BasketPairs(ctx, nil, srt, 30, 40)
		for i := range got.Pairs {
			if got.Pairs[i].ProductA != again.Pairs[i].ProductA || got.Pairs[i].ProductB != again.Pairs[i].ProductB {
				t.Fatalf("%s: tidak deterministik", srt)
			}
		}
	}
}

func TestBasketPairsEmptyAndBadInput(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	// di luar data: tidak ada minggu -> pairs [], batas jatuh ke filter
	f := &model.SalesFilter{From: d("2030-01-01"), To: d("2030-02-01")}
	got, err := s.BasketPairs(ctx, f, model.BasketSortLift, 30, 20)
	if err != nil {
		t.Fatal(err)
	}
	if got.Pairs == nil || len(got.Pairs) != 0 || got.TotalOrders != 0 ||
		!got.AppliedFrom.Equal(*f.From) || !got.AppliedTo.Equal(*f.To) {
		t.Fatalf("%+v", got)
	}
	// minPairOrders sangat besar -> kosong, bukan galat
	got, err = s.BasketPairs(ctx, nil, model.BasketSortLift, 1_000_000, 20)
	if err != nil || len(got.Pairs) != 0 || got.TotalOrders == 0 {
		t.Fatalf("%+v %v", got, err)
	}
	for _, c := range []struct{ minPO, lim int }{{0, 20}, {30, 0}, {30, 101}, {-1, 20}} {
		if _, err := s.BasketPairs(ctx, nil, model.BasketSortLift, c.minPO, c.lim); basketCode(err) != "BAD_USER_INPUT" {
			t.Fatalf("%+v: %v", c, err)
		}
	}
	if _, err := s.BasketPairs(ctx, &model.SalesFilter{From: d("2011-02-01"), To: d("2011-01-01")}, model.BasketSortLift, 30, 20); basketCode(err) != "BAD_USER_INPUT" {
		t.Fatalf("from>to: %v", err)
	}
}

func TestProductCompanions(t *testing.T) {
	s, _ := setup(t)
	ctx := context.Background()
	top, err := s.BasketPairs(ctx, nil, model.BasketSortLift, 30, 1)
	if err != nil || len(top.Pairs) != 1 {
		t.Fatalf("%v %v", top, err)
	}
	p := top.Pairs[0]
	var codeA, codeB string
	if err := s.Pool.QueryRow(ctx, `SELECT (SELECT stock_code FROM marts.dim_product WHERE product_key=$1), (SELECT stock_code FROM marts.dim_product WHERE product_key=$2)`, p.ProductA, p.ProductB).Scan(&codeA, &codeB); err != nil {
		t.Fatal(err)
	}
	// kode dinormalisasi (huruf kecil + spasi) dan sisi A maupun B sama-sama menemukan pasangannya
	for _, c := range []struct{ query, want string }{{" " + strings.ToLower(codeA) + " ", codeB}, {codeB, codeA}} {
		got, err := s.ProductCompanions(ctx, c.query, nil, 5)
		if err != nil || len(got) == 0 || len(got) > 5 {
			t.Fatalf("%q: %v %v", c.query, got, err)
		}
		var found *model.Companion
		for i, x := range got {
			if x.StockCode == c.want {
				found = x
			}
			if i > 0 && x.PairOrders > got[i-1].PairOrders {
				t.Fatal("urutan pair_orders salah")
			}
		}
		if found == nil || found.PairOrders != p.PairOrders || math.Abs(found.Lift-p.Lift) > 1e-9 {
			t.Fatalf("%q: companion %+v want pair=%d lift=%f", c.query, found, p.PairOrders, p.Lift)
		}
		// confidence = P(companion | produk yang diminta)
		want := p.ConfidenceAb
		if c.want == codeA { // diminta B -> pair/orders(B)
			want = p.ConfidenceBa
		}
		if math.Abs(found.Confidence-want) > 1e-12 {
			t.Fatalf("%q: confidence %f want %f", c.query, found.Confidence, want)
		}
	}
	// kode tak dikenal -> kosong, bukan galat
	got, err := s.ProductCompanions(ctx, "TIDAK-ADA-XYZ", nil, 5)
	if err != nil || got == nil || len(got) != 0 {
		t.Fatalf("%v %v", got, err)
	}
	// rentang di luar data -> kosong
	got, err = s.ProductCompanions(ctx, codeA, &model.SalesFilter{From: d("2030-01-01")}, 5)
	if err != nil || len(got) != 0 {
		t.Fatalf("%v %v", got, err)
	}
	// rentang tengah tahun: pairOrders cocok dengan SQL independen
	f := &model.SalesFilter{From: d("2011-03-01"), To: d("2011-05-31")}
	got, err = s.ProductCompanions(ctx, codeA, f, 3)
	if err != nil || len(got) == 0 {
		t.Fatalf("%v %v", got, err)
	}
	var keyA, keyOther string
	_ = s.Pool.QueryRow(ctx, `SELECT product_key FROM marts.dim_product WHERE stock_code=$1`, codeA).Scan(&keyA)
	_ = s.Pool.QueryRow(ctx, `SELECT product_key FROM marts.dim_product WHERE stock_code=$1`, got[0].StockCode).Scan(&keyOther)
	a, b := keyA, keyOther
	if a > b {
		a, b = b, a
	}
	x := truth(t, s, a, b, f.From, f.To)
	if int64(got[0].PairOrders) != x.pair || math.Abs(got[0].Lift-x.lift) > 1e-9 {
		t.Fatalf("%+v vs %+v", got[0], x)
	}
	if _, err := s.ProductCompanions(ctx, codeA, nil, 0); basketCode(err) != "BAD_USER_INPUT" {
		t.Fatalf("limit 0: %v", err)
	}
}
