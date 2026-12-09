package store_test

import (
	"context"
	"math/big"
	"testing"
)

// Data asli: jumlah customers semua negara = 5852 (pelanggan teridentifikasi), segmen tiap negara
// berjumlah customers negara itu, urutan customers turun lalu negara, segmen urut nama.
func TestCountryRetentionRealData(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	got, err := s.CountryRetention(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var wantRows int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM marts.country_retention`).Scan(&wantRows); err != nil {
		t.Fatal(err)
	}
	if len(got) != wantRows {
		t.Fatalf("%d negara, want %d", len(got), wantRows)
	}
	total := 0
	for i, c := range got {
		total += c.Customers
		if i > 0 {
			p := got[i-1]
			if p.Customers < c.Customers || (p.Customers == c.Customers && p.Country >= c.Country) {
				t.Fatalf("urutan salah: %s(%d) sebelum %s(%d)", p.Country, p.Customers, c.Country, c.Customers)
			}
		}
		segSum := 0
		for j, g := range c.Segments {
			segSum += g.Customers
			if j > 0 && c.Segments[j-1].Segment >= g.Segment {
				t.Fatalf("%s: segmen tidak urut nama", c.Country)
			}
			if _, ok := new(big.Rat).SetString(g.Revenue); !ok {
				t.Fatalf("%s/%s revenue bukan desimal: %q", c.Country, g.Segment, g.Revenue)
			}
		}
		if segSum != c.Customers {
			t.Fatalf("%s: jumlah segmen %d != customers %d", c.Country, segSum, c.Customers)
		}
		if c.RepeatCustomers > c.Customers || c.RepeatRatePct < 0 || c.RepeatRatePct > 100 {
			t.Fatalf("%s: rasio di luar batas %+v", c.Country, *c)
		}
	}
	if total != 5852 {
		t.Fatalf("sum customers = %d, want 5852", total)
	}
	// Baris teratas dibanding SQL langsung (rasio dari mart apa adanya).
	var country string
	var customers, repeat int
	var rate, opc float64
	if err := s.Pool.QueryRow(ctx, `SELECT country, customers, repeat_customers, repeat_rate_pct::float8, orders_per_customer::float8
		FROM marts.country_retention ORDER BY customers DESC, country COLLATE "C" LIMIT 1`).Scan(&country, &customers, &repeat, &rate, &opc); err != nil {
		t.Fatal(err)
	}
	top := got[0]
	if top.Country != country || top.Customers != customers || top.RepeatCustomers != repeat || top.RepeatRatePct != rate || top.OrdersPerCustomer != opc {
		t.Fatalf("teratas %+v, want %s %d %d %v %v", *top, country, customers, repeat, rate, opc)
	}
	if top.Country != "United Kingdom" {
		t.Fatalf("teratas = %s, want United Kingdom", top.Country)
	}
}
