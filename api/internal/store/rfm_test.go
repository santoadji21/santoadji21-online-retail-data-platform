package store_test

import (
	"context"
	"math"
	"slices"
	"testing"

	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

var rfmSegmentsAZ = []string{"At Risk", "Champions", "Lost", "Loyal Customers", "Needs Attention", "New Customers"}

// Pool tes memakai role bi_readonly; role itu harus bisa SELECT customer_rfm walau tabelnya dibuat dbt
// setelah privilege default diset.
func TestRfmReadonlyRoleCanSelect(t *testing.T) {
	_, pool := setup(t)
	var user string
	var ok bool
	if err := pool.QueryRow(context.Background(),
		`SELECT current_user, has_table_privilege(current_user, 'marts.customer_rfm', 'SELECT')`).Scan(&user, &ok); err != nil {
		t.Fatal(err)
	}
	if user != "bi_readonly" {
		t.Fatalf("pool tes harus memakai bi_readonly, dapat %q", user)
	}
	if !ok {
		t.Fatal("bi_readonly tidak punya SELECT pada marts.customer_rfm")
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM marts.customer_rfm`).Scan(&n); err != nil || n == 0 {
		t.Fatalf("customer_rfm tidak terbaca: %d %v", n, err)
	}
}

func TestRfmSegmentsPartition(t *testing.T) {
	s, pool := setup(t)
	got, err := s.RfmSegments(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var rfm, summary int
	var rev, asOf string
	if err := pool.QueryRow(context.Background(), `SELECT
		(SELECT count(*) FROM marts.customer_rfm), (SELECT count(*) FROM marts.customer_summary),
		(SELECT SUM(revenue)::numeric(14,2)::text FROM marts.customer_summary),
		(SELECT MAX(date_key)::text FROM marts.fact_sales)`).Scan(&rfm, &summary, &rev, &asOf); err != nil {
		t.Fatal(err)
	}
	sum := 0
	for _, g := range got.Segments {
		sum += g.Customers
	}
	if sum != rfm || rfm != summary || got.TotalCustomers != sum {
		t.Fatalf("partisi: sum=%d total=%d rfm=%d summary=%d", sum, got.TotalCustomers, rfm, summary)
	}
	if got.TotalRevenue != rev {
		t.Fatalf("totalRevenue %s want %s", got.TotalRevenue, rev)
	}
	if got.AsOf.Format("2006-01-02") != asOf {
		t.Fatalf("asOf %s want %s", got.AsOf.Format("2006-01-02"), asOf)
	}
}

func TestRfmSegmentsAllSixSortedAndMatchSQL(t *testing.T) {
	s, pool := setup(t)
	got, err := s.RfmSegments(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, g := range got.Segments {
		names = append(names, g.Segment)
	}
	if !slices.Equal(names, rfmSegmentsAZ) {
		t.Fatalf("segmen %v want %v", names, rfmSegmentsAZ)
	}
	for _, g := range got.Segments {
		var n int
		var rev, per string
		if err := pool.QueryRow(context.Background(), `SELECT count(*), COALESCE(SUM(revenue),0)::numeric(14,2)::text,
			CASE WHEN count(*) = 0 THEN '0.00' ELSE (SUM(revenue)/count(*))::numeric(14,2)::text END
			FROM marts.customer_rfm WHERE segment = $1`, g.Segment).Scan(&n, &rev, &per); err != nil {
			t.Fatal(err)
		}
		if g.Customers != n || g.Revenue != rev || g.RevenuePerCustomer != per {
			t.Fatalf("%s: got %+v want n=%d rev=%s per=%s", g.Segment, *g, n, rev, per)
		}
		if n == 0 {
			t.Logf("segmen %s kosong pada data asli (tetap dikembalikan dengan 0)", g.Segment)
		}
	}
}

func TestRfmSharesSumTo100(t *testing.T) {
	s, _ := setup(t)
	got, err := s.RfmSegments(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	var sum float64
	for _, g := range got.Segments {
		sum += g.RevenueSharePct
	}
	if math.Abs(sum-100) > 0.01 {
		t.Fatalf("jumlah share %v", sum)
	}
}

// Segmen kosong tetap muncul dengan nol (fixture: hapus satu segmen di transaksi yang di-rollback).
func TestRfmEmptySegmentStillReturnedWithZeros(t *testing.T) {
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := tx.Exec(ctx, `DELETE FROM marts.customer_rfm WHERE segment = 'Lost'`); err != nil {
		t.Fatal(err)
	}
	got, err := store.RfmSegmentsOn(ctx, tx)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Segments) != 6 {
		t.Fatalf("harus 6 segmen, dapat %d", len(got.Segments))
	}
	lost := got.Segments[2]
	if lost.Segment != "Lost" || lost.Customers != 0 || lost.Revenue != "0.00" || lost.RevenueSharePct != 0 || lost.RevenuePerCustomer != "0.00" {
		t.Fatalf("Lost kosong salah: %+v", *lost)
	}
	var sum float64
	for _, g := range got.Segments {
		sum += g.RevenueSharePct
	}
	if math.Abs(sum-100) > 0.01 {
		t.Fatalf("jumlah share %v", sum)
	}
}

// Total nol (tabel kosong) aman: enam segmen nol, tanpa NaN.
func TestRfmEmptyTableIsSafe(t *testing.T) {
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	tx, err := admin.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback(ctx) })
	if _, err := tx.Exec(ctx, `DELETE FROM marts.customer_rfm`); err != nil {
		t.Fatal(err)
	}
	got, err := store.RfmSegmentsOn(ctx, tx)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Segments) != 6 || got.TotalCustomers != 0 || got.TotalRevenue != "0.00" {
		t.Fatalf("%+v", got)
	}
	for _, g := range got.Segments {
		if g.RevenueSharePct != 0 || math.IsNaN(g.RevenueSharePct) {
			t.Fatalf("share %v", g.RevenueSharePct)
		}
	}
}
