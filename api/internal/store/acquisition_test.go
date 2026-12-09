package store_test

import (
	"context"
	"sort"
	"testing"
	"time"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

func dt(t *testing.T, s string) *time.Time {
	t.Helper()
	v, err := time.Parse("2006-01-02", s)
	if err != nil {
		t.Fatal(err)
	}
	return &v
}

// Data asli: jumlah pelanggan baru seluruh periode = 5852 (pelanggan teridentifikasi) untuk MONTH
// maupun QUARTER; urutan period_start naik lalu negara A-Z.
func TestNewCustomersTotalsRealData(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	for _, g := range []model.AcquisitionGrain{model.AcquisitionGrainMonth, model.AcquisitionGrainQuarter} {
		got, err := s.NewCustomers(ctx, nil, g)
		if err != nil {
			t.Fatal(err)
		}
		sum := 0
		for _, p := range got {
			sum += p.NewCustomers
		}
		if sum != 5852 {
			t.Fatalf("%s: sum newCustomers = %d, want 5852", g, sum)
		}
		ok := sort.SliceIsSorted(got, func(i, j int) bool {
			if !got[i].PeriodStart.Equal(got[j].PeriodStart) {
				return got[i].PeriodStart.Before(got[j].PeriodStart)
			}
			return got[i].Country < got[j].Country
		})
		if !ok {
			t.Fatalf("%s: urutan bukan period_start lalu country", g)
		}
		if g == model.AcquisitionGrainQuarter {
			for _, p := range got {
				if m := p.PeriodStart.Month(); p.PeriodStart.Day() != 1 || (m-1)%3 != 0 {
					t.Fatalf("periode kuartal tidak di awal kuartal: %s", p.PeriodStart)
				}
			}
		}
	}
	// Pembanding SQL langsung pada mart.
	var want int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM marts.customer_acquisition_monthly WHERE grain = 'month'`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	got, err := s.NewCustomers(ctx, nil, model.AcquisitionGrainMonth)
	if err != nil || len(got) != want {
		t.Fatalf("baris month = %d (err %v), want %d", len(got), err, want)
	}
}

// UK kuartal 2010-10-01: returning (COUNT DISTINCT kuartal) = 1752, sedangkan jumlah tiga bulannya
// 1038 + 1179 + 750 = 2967. Membuktikan returning tidak aditif antar grain.
func TestNewCustomersReturningNotAdditive(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	uk := []string{"United Kingdom"}
	q, err := s.NewCustomers(ctx, &model.SalesFilter{From: dt(t, "2010-10-01"), To: dt(t, "2010-10-01"), Countries: uk}, model.AcquisitionGrainQuarter)
	if err != nil {
		t.Fatal(err)
	}
	if len(q) != 1 || q[0].Country != "United Kingdom" || !q[0].PeriodStart.Equal(*dt(t, "2010-10-01")) {
		t.Fatalf("kuartal: %+v", q)
	}
	if q[0].ReturningCustomers != 1752 {
		t.Fatalf("returning kuartal = %d, want 1752", q[0].ReturningCustomers)
	}
	m, err := s.NewCustomers(ctx, &model.SalesFilter{From: dt(t, "2010-10-01"), To: dt(t, "2010-12-31"), Countries: uk}, model.AcquisitionGrainMonth)
	if err != nil {
		t.Fatal(err)
	}
	wantMonths := []int{1038, 1179, 750}
	if len(m) != 3 {
		t.Fatalf("bulan: %d baris, want 3", len(m))
	}
	sumRet, sumNew := 0, 0
	for i, p := range m {
		if p.ReturningCustomers != wantMonths[i] {
			t.Fatalf("bulan %d returning = %d, want %d", i, p.ReturningCustomers, wantMonths[i])
		}
		sumRet += p.ReturningCustomers
		sumNew += p.NewCustomers
	}
	if sumRet != 2967 || sumRet == q[0].ReturningCustomers {
		t.Fatalf("jumlah bulan returning = %d (kuartal %d), want 2967 != 1752", sumRet, q[0].ReturningCustomers)
	}
	// Pelanggan baru justru aditif: tiap pelanggan punya tepat satu pesanan pertama.
	if sumNew != q[0].NewCustomers {
		t.Fatalf("new: jumlah bulan %d != kuartal %d", sumNew, q[0].NewCustomers)
	}
}

// from di tengah kuartal tetap memilih kuartal yang memuat from; filter negara hanya mengembalikan negara itu.
func TestNewCustomersWindowAndCountry(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	got, err := s.NewCustomers(ctx, &model.SalesFilter{From: dt(t, "2010-11-15"), To: dt(t, "2011-03-31"), Countries: []string{"France"}}, model.AcquisitionGrainQuarter)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || !got[0].PeriodStart.Equal(*dt(t, "2010-10-01")) || !got[1].PeriodStart.Equal(*dt(t, "2011-01-01")) {
		t.Fatalf("kuartal France: %+v", got)
	}
	for _, p := range got {
		if p.Country != "France" {
			t.Fatalf("negara lain bocor: %s", p.Country)
		}
	}
	var want [2][2]int
	for i, ps := range []string{"2010-10-01", "2011-01-01"} {
		if err := s.Pool.QueryRow(ctx, `SELECT new_customers, returning_customers FROM marts.customer_acquisition_monthly
			WHERE grain = 'quarter' AND country = 'France' AND period_start = $1::date`, ps).Scan(&want[i][0], &want[i][1]); err != nil {
			t.Fatal(err)
		}
		if got[i].NewCustomers != want[i][0] || got[i].ReturningCustomers != want[i][1] {
			t.Fatalf("%s: %+v want %v", ps, *got[i], want[i])
		}
	}
	// Dua negara: hanya kedua negara itu.
	two, err := s.NewCustomers(ctx, &model.SalesFilter{Countries: []string{"France", "Germany"}}, model.AcquisitionGrainMonth)
	if err != nil || len(two) == 0 {
		t.Fatalf("dua negara: %v %d", err, len(two))
	}
	for _, p := range two {
		if p.Country != "France" && p.Country != "Germany" {
			t.Fatalf("negara lain bocor: %s", p.Country)
		}
	}
}

func TestNewCustomersEmptyAndBadInput(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	for _, f := range []*model.SalesFilter{
		{From: dt(t, "2020-01-01"), To: dt(t, "2020-12-31")},
		{Countries: []string{"Atlantis"}},
	} {
		got, err := s.NewCustomers(ctx, f, model.AcquisitionGrainMonth)
		if err != nil {
			t.Fatal(err)
		}
		if got == nil || len(got) != 0 {
			t.Fatalf("jendela kosong: want [] non-nil, got %#v", got)
		}
	}
	_, err := s.NewCustomers(ctx, &model.SalesFilter{From: dt(t, "2011-02-01"), To: dt(t, "2011-01-01")}, model.AcquisitionGrainMonth)
	if !isBadInput(err) {
		t.Fatalf("from>to: want BAD_USER_INPUT, got %v", err)
	}
	many := make([]string, store.MaxCountries+1)
	for i := range many {
		many[i] = "x"
	}
	if err := store.ValidateAcquisition(&model.SalesFilter{Countries: many}, model.AcquisitionGrainMonth); !isBadInput(err) {
		t.Fatalf("51 negara: want BAD_USER_INPUT, got %v", err)
	}
	if err := store.ValidateAcquisition(nil, model.AcquisitionGrain("WEEK")); !isBadInput(err) {
		t.Fatalf("grain tak dikenal: want BAD_USER_INPUT, got %v", err)
	}
}
