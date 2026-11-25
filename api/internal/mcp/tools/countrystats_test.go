package tools

import (
	"errors"
	"math"
	"reflect"
	"testing"

	"capstone/bi-api/internal/mcp/apiclient"
)

func fp(v float64) *float64 { return &v }

// Fixture 6 negara; nilai AOV: UK 50.00, EIRE 40.00, Germany 25.00, France 20.00, Iceland 10.00.
func fixtureCountries() []CountryRow {
	return []CountryRow{
		{Country: "United Kingdom", Continent: "Europe", Revenue: "5000.00", Orders: 100, Customers: 50, SharePct: 50, YoyPct: fp(10)},
		{Country: "EIRE", Continent: "Europe", Revenue: "2000.00", Orders: 50, Customers: 20, SharePct: 20, YoyPct: fp(30)},
		{Country: "Germany", Continent: "Europe", Revenue: "1500.00", Orders: 60, Customers: 15, SharePct: 15, YoyPct: fp(-5)},
		{Country: "France", Continent: "Europe", Revenue: "1000.00", Orders: 50, Customers: 12, SharePct: 10, YoyPct: nil},
		{Country: "Iceland", Continent: "Europe", Revenue: "300.00", Orders: 30, Customers: 3, SharePct: 3, YoyPct: fp(99)},
		{Country: "Unknown", Continent: "Unknown", Revenue: "200.00", Orders: 0, Customers: 10, SharePct: 2, YoyPct: fp(1)},
	}
}

func names(rows []CountryRow) []string {
	out := []string{}
	for _, r := range rows {
		out = append(out, r.Country)
	}
	return out
}

func TestTopCountriesRevenueOrder(t *testing.T) {
	top, excl, err := TopCountries(fixtureCountries(), MetricRevenue, 3)
	if err != nil || len(excl) != 0 {
		t.Fatalf("err=%v excl=%v", err, excl)
	}
	want := []string{"United Kingdom", "EIRE", "Germany"}
	if !reflect.DeepEqual(names(top), want) {
		t.Fatalf("got %v want %v", names(top), want)
	}
}

// Fixture khusus AOV: urutan AOV berbeda dari urutan revenue maupun orders.
// revenue: E, A, B, D, C; orders: C, D, A, B, E; AOV: B(300), A(100), D(20), C(5), E (0 order, terakhir).
func TestTopCountriesAOV(t *testing.T) {
	rows := []CountryRow{
		{Country: "A", Revenue: "1000.00", Orders: 10},
		{Country: "B", Revenue: "900.00", Orders: 3},
		{Country: "C", Revenue: "500.00", Orders: 100},
		{Country: "D", Revenue: "800.00", Orders: 40},
		{Country: "E", Revenue: "5000.00", Orders: 0},
	}
	top, _, err := TopCountries(rows, MetricAOV, 5)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"B", "A", "D", "C", "E"}; !reflect.DeepEqual(names(top), want) {
		t.Fatalf("got %v want %v", names(top), want)
	}
}

func TestTopCountriesInvalidRevenue(t *testing.T) {
	for _, bad := range []string{"abc", "1/2", "1e3", "", " 1.00", "-1.00", "1.", ".5"} {
		rows := []CountryRow{{Country: "A", Revenue: "10.00", Orders: 1}, {Country: "B", Revenue: bad, Orders: 1}}
		for _, m := range []Metric{MetricRevenue, MetricAOV} {
			_, _, err := TopCountries(rows, m, 5)
			var te *apiclient.ToolError
			if !errors.As(err, &te) {
				t.Fatalf("%q %s: want apiclient.ToolError, got %v", bad, m, err)
			}
		}
		if _, err := ByContinent(rows, false); err == nil {
			t.Fatalf("ByContinent %q: want error", bad)
		} else if _, ok := err.(*apiclient.ToolError); !ok {
			t.Fatalf("ByContinent %q: want apiclient.ToolError, got %T", bad, err)
		}
	}
}

func TestTopCountriesValidDecimals(t *testing.T) {
	rows := []CountryRow{{Country: "A", Revenue: "0.00", Orders: 1}, {Country: "B", Revenue: "17068582.72", Orders: 1}, {Country: "C", Revenue: "5", Orders: 1}}
	top, _, err := TopCountries(rows, MetricRevenue, 3)
	if err != nil || !reflect.DeepEqual(names(top), []string{"B", "C", "A"}) {
		t.Fatalf("%v %v", names(top), err)
	}
	cs, err := ByContinent(rows, false)
	if err != nil || cs[0].Revenue != "17068587.72" {
		t.Fatalf("%+v %v", cs, err)
	}
}

func TestTopCountriesTieBreakByName(t *testing.T) {
	rows := []CountryRow{
		{Country: "B", Revenue: "10.00", Orders: 1},
		{Country: "A", Revenue: "10.00", Orders: 1},
	}
	top, _, _ := TopCountries(rows, MetricOrders, 2)
	if !reflect.DeepEqual(names(top), []string{"A", "B"}) {
		t.Fatalf("got %v", names(top))
	}
}

func TestTopCountriesGrowthExcludesThinAndNull(t *testing.T) {
	top, excl, err := TopCountries(fixtureCountries(), MetricGrowth, 10)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(names(top), []string{"EIRE", "United Kingdom", "Unknown", "Germany"}) {
		// Unknown punya 10 pelanggan (tidak tipis) dan yoy 1.
		t.Fatalf("top %v", names(top))
	}
	if !reflect.DeepEqual(excl, []string{"France", "Iceland"}) {
		t.Fatalf("excluded %v", excl)
	}
}

func TestTopCountriesLimitBounds(t *testing.T) {
	for _, l := range []int{0, -1, 51} {
		_, _, err := TopCountries(fixtureCountries(), MetricRevenue, l)
		var te *apiclient.ToolError
		if !errors.As(err, &te) {
			t.Fatalf("limit %d: want apiclient.ToolError, got %v", l, err)
		}
	}
	for _, l := range []int{1, 50} {
		if _, _, err := TopCountries(fixtureCountries(), MetricRevenue, l); err != nil {
			t.Fatalf("limit %d: %v", l, err)
		}
	}
}

func TestTopCountriesUnknownMetric(t *testing.T) {
	_, _, err := TopCountries(fixtureCountries(), Metric("bogus"), 5)
	var te *apiclient.ToolError
	if !errors.As(err, &te) {
		t.Fatalf("want apiclient.ToolError, got %v", err)
	}
}

func TestCompareKeepsOrderAndReportsMissing(t *testing.T) {
	found, missing := Compare(fixtureCountries(), []string{"France", "Narnia", "United Kingdom"})
	if !reflect.DeepEqual(names(found), []string{"France", "United Kingdom"}) {
		t.Fatalf("found %v", names(found))
	}
	if !reflect.DeepEqual(missing, []string{"Narnia"}) {
		t.Fatalf("missing %v", missing)
	}
}

func TestByContinentExcludeUK(t *testing.T) {
	all, err := ByContinent(fixtureCountries(), false)
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 2 || all[0].Continent != "Europe" || all[0].Revenue != "9800.00" || all[0].Countries != 5 {
		t.Fatalf("all %+v", all)
	}
	ex, err := ByContinent(fixtureCountries(), true)
	if err != nil {
		t.Fatal(err)
	}
	if ex[0].Revenue != "4800.00" || ex[0].Countries != 4 || ex[0].Customers != 50 {
		t.Fatalf("ex %+v", ex)
	}
	sum := 0.0
	for _, c := range ex {
		sum += c.SharePct
	}
	if math.Abs(sum-100) > 0.01 {
		t.Fatalf("sum %v", sum)
	}
	if math.Abs(ex[0].SharePct-96) > 0.01 {
		t.Fatalf("share %v", ex[0].SharePct)
	}
}

func TestThinNames(t *testing.T) {
	if got := ThinNames(fixtureCountries()); !reflect.DeepEqual(got, []string{"Iceland"}) {
		t.Fatalf("got %v", got)
	}
}

func TestTopCountriesCustomers(t *testing.T) {
	rows := []CountryRow{
		{Country: "B", Revenue: "1.00", Customers: 7},
		{Country: "A", Revenue: "1.00", Customers: 7},
		{Country: "C", Revenue: "1.00", Customers: 20},
		{Country: "D", Revenue: "1.00", Customers: 1},
	}
	top, excl, err := TopCountries(rows, MetricCustomers, 3)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(names(top), []string{"C", "A", "B"}) {
		t.Fatalf("got %v", names(top))
	}
	if len(excl) != 0 {
		t.Fatalf("excluded %v", excl)
	}
}
