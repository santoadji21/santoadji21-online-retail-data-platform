package tools

import (
	"fmt"
	"math/big"
	"regexp"
	"sort"
	"strings"

	"capstone/bi-api/internal/mcp/apiclient"
)

// ThinCustomers adalah batas pelanggan: negara di bawahnya dianggap data tipis.
const ThinCustomers = 10

// CountryRow mencerminkan CountryStat GraphQL. Revenue adalah string desimal (NUMERIC), bukan float.
type CountryRow struct {
	Country   string   `json:"country"`
	Continent string   `json:"continent"`
	Revenue   string   `json:"revenue"`
	Orders    int      `json:"orders"`
	Customers int      `json:"customers"`
	SharePct  float64  `json:"sharePct"`
	YoyPct    *float64 `json:"yoyPct"`
}

// Metric adalah dasar pengurutan TopCountries.
type Metric string

const (
	MetricRevenue   Metric = "revenue"
	MetricOrders    Metric = "orders"
	MetricAOV       Metric = "aov"
	MetricGrowth    Metric = "growth"
	MetricCustomers Metric = "customers"
)

// decimalRe: desimal polos (digit dengan satu pecahan opsional); menolak '1/2', '1e3', tanda, spasi, kosong.
var decimalRe = regexp.MustCompile(`^[0-9]+(\.[0-9]+)?$`)

var errBadRevenue = &apiclient.ToolError{Msg: "Data negara tidak valid: revenue tidak dapat dibaca."}

// parseRevenue mengurai revenue secara ketat; galat bila bukan desimal polos.
func parseRevenue(s string) (*big.Rat, error) {
	if !decimalRe.MatchString(s) {
		return nil, errBadRevenue
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		return nil, errBadRevenue
	}
	return r, nil
}

// aov = revenue/orders; ok=false bila orders 0.
func aov(r CountryRow, rev *big.Rat) (*big.Rat, bool) {
	if r.Orders <= 0 {
		return nil, false
	}
	return new(big.Rat).Quo(rev, new(big.Rat).SetInt64(int64(r.Orders))), true
}

// TopCountries mengurutkan turun menurut metrik; seri diputus nama A-Z.
func TopCountries(rows []CountryRow, m Metric, limit int) ([]CountryRow, []string, error) {
	if limit < 1 || limit > 50 {
		return nil, nil, &apiclient.ToolError{Msg: "limit harus antara 1 dan 50"}
	}
	switch m {
	case MetricRevenue, MetricOrders, MetricAOV, MetricGrowth, MetricCustomers:
	default:
		return nil, nil, &apiclient.ToolError{Msg: fmt.Sprintf("metrik tidak dikenal %q; pilih revenue, orders, aov, growth, atau customers", string(m))}
	}
	// Revenue dipakai metrik revenue dan aov; parse sekali per negara, gagal keras bila rusak.
	revs := map[string]*big.Rat{}
	if m == MetricRevenue || m == MetricAOV {
		for _, r := range rows {
			v, err := parseRevenue(r.Revenue)
			if err != nil {
				return nil, nil, err
			}
			revs[r.Country] = v
		}
	}
	work := make([]CountryRow, 0, len(rows))
	excluded := []string{}
	for _, r := range rows {
		if m == MetricGrowth && (r.YoyPct == nil || r.Customers < ThinCustomers) {
			excluded = append(excluded, r.Country)
			continue
		}
		work = append(work, r)
	}
	sort.Strings(excluded)
	// less: a harus di depan b.
	less := func(a, b CountryRow) bool {
		c := 0
		switch m {
		case MetricRevenue:
			c = revs[a.Country].Cmp(revs[b.Country])
		case MetricOrders:
			c = cmpInt(a.Orders, b.Orders)
		case MetricCustomers:
			c = cmpInt(a.Customers, b.Customers)
		case MetricGrowth:
			switch {
			case *a.YoyPct > *b.YoyPct:
				c = 1
			case *a.YoyPct < *b.YoyPct:
				c = -1
			}
		case MetricAOV:
			av, aok := aov(a, revs[a.Country])
			bv, bok := aov(b, revs[b.Country])
			switch {
			case aok && bok:
				c = av.Cmp(bv)
			case aok:
				c = 1
			case bok:
				c = -1
			}
		}
		if c != 0 {
			return c > 0
		}
		return a.Country < b.Country
	}
	sort.SliceStable(work, func(i, j int) bool { return less(work[i], work[j]) })
	if len(work) > limit {
		work = work[:limit]
	}
	return work, excluded, nil
}

func cmpInt(a, b int) int {
	switch {
	case a > b:
		return 1
	case a < b:
		return -1
	}
	return 0
}

// Compare mengembalikan baris sesuai urutan names (tanpa membedakan huruf besar/kecil) dan nama yang tak ditemukan.
func Compare(rows []CountryRow, names []string) ([]CountryRow, []string) {
	found := []CountryRow{}
	missing := []string{}
	for _, n := range names {
		hit := false
		for _, r := range rows {
			if strings.EqualFold(strings.TrimSpace(n), r.Country) {
				found = append(found, r)
				hit = true
				break
			}
		}
		if !hit {
			missing = append(missing, n)
		}
	}
	return found, missing
}

// ContinentRow adalah agregat per benua. Revenue string 2 desimal.
type ContinentRow struct {
	Continent string  `json:"continent"`
	Revenue   string  `json:"revenue"`
	Countries int     `json:"countries"`
	Customers int     `json:"customers"`
	SharePct  float64 `json:"sharePct"`
}

// ByContinent mengagregasi per benua; SharePct terhadap total setelah pengecualian UK.
func ByContinent(rows []CountryRow, excludeUK bool) ([]ContinentRow, error) {
	type acc struct {
		rev       *big.Rat
		countries int
		customers int
	}
	m := map[string]*acc{}
	total := new(big.Rat)
	for _, r := range rows {
		if excludeUK && r.Country == "United Kingdom" {
			continue
		}
		key := r.Continent
		if key == "" {
			key = "Unknown"
		}
		a := m[key]
		if a == nil {
			a = &acc{rev: new(big.Rat)}
			m[key] = a
		}
		v, err := parseRevenue(r.Revenue)
		if err != nil {
			return nil, err
		}
		a.rev.Add(a.rev, v)
		total.Add(total, v)
		a.countries++
		a.customers += r.Customers
	}
	out := make([]ContinentRow, 0, len(m))
	revs := map[string]*big.Rat{}
	for k, a := range m {
		share := 0.0
		if total.Sign() != 0 {
			s := new(big.Rat).Quo(a.rev, total)
			share, _ = s.Float64() // hanya persentase, bukan uang
			share *= 100
		}
		revs[k] = a.rev
		out = append(out, ContinentRow{Continent: k, Revenue: a.rev.FloatString(2), Countries: a.countries, Customers: a.customers, SharePct: share})
	}
	sort.SliceStable(out, func(i, j int) bool {
		if c := revs[out[i].Continent].Cmp(revs[out[j].Continent]); c != 0 {
			return c > 0
		}
		return out[i].Continent < out[j].Continent
	})
	return out, nil
}

// ThinNames mengembalikan negara dengan pelanggan < ThinCustomers, urut A-Z.
func ThinNames(rows []CountryRow) []string {
	out := []string{}
	for _, r := range rows {
		if r.Customers < ThinCustomers {
			out = append(out, r.Country)
		}
	}
	sort.Strings(out)
	return out
}
