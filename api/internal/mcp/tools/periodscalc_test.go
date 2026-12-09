package tools

import (
	"errors"
	"reflect"
	"testing"

	"capstone/bi-api/internal/mcp/apiclient"
)

func ip(v int) *int { return &v }

// Jendela A: UK 1000, DE 500, FR 200, JP 0 (peringkat tetap), AA 500 (seri dengan DE).
// Jendela B: UK 1500, DE 250, FR 200, NZ 100 (hanya di B).
func periodsA() []CountryRow {
	return []CountryRow{
		{Country: "United Kingdom", Revenue: "1000.00"},
		{Country: "Germany", Revenue: "500.00"},
		{Country: "France", Revenue: "200.00"},
		{Country: "Japan", Revenue: "0.00"},
		{Country: "Austria", Revenue: "500.00"},
	}
}

func periodsB() []CountryRow {
	return []CountryRow{
		{Country: "United Kingdom", Revenue: "1500.00"},
		{Country: "Germany", Revenue: "250.00"},
		{Country: "France", Revenue: "200.00"},
		{Country: "New Zealand", Revenue: "100.00"},
	}
}

func periodsByKey(d []PeriodDelta) map[string]PeriodDelta {
	m := map[string]PeriodDelta{}
	for _, x := range d {
		m[x.Key] = x
	}
	return m
}

func periodsKeys(d []PeriodDelta) []string {
	out := []string{}
	for _, x := range d {
		out = append(out, x.Key)
	}
	return out
}

func TestComparePeriodsCountryDeltas(t *testing.T) {
	d, err := ComparePeriodsCountry(periodsA(), periodsB(), "diff", 100)
	if err != nil {
		t.Fatal(err)
	}
	m := periodsByKey(d)
	uk := m["United Kingdom"]
	if uk.RevenueA != "1000.00" || uk.RevenueB != "1500.00" || uk.Diff != "500.00" || uk.PctChange == nil || *uk.PctChange != 50 {
		t.Errorf("UK = %+v", uk)
	}
	if !reflect.DeepEqual(uk.RankA, ip(1)) || !reflect.DeepEqual(uk.RankB, ip(1)) || !reflect.DeepEqual(uk.RankChange, ip(0)) {
		t.Errorf("UK ranks = %v %v %v", uk.RankA, uk.RankB, uk.RankChange)
	}
	// Peringkat A: UK 1, Austria 2, Germany 3 (seri A-Z), France 4, Japan 5. B: UK 1, DE 2, FR 3, NZ 4.
	de := m["Germany"]
	if de.Diff != "-250.00" || *de.PctChange != -50 || *de.RankA != 3 || *de.RankB != 2 || *de.RankChange != 1 {
		t.Errorf("DE = %+v", de)
	}
	if fr := m["France"]; fr.Diff != "0.00" || *fr.PctChange != 0 || *fr.RankA != 4 || *fr.RankB != 3 || *fr.RankChange != 1 {
		t.Errorf("FR = %+v", fr)
	}
	if len(d) != 6 {
		t.Errorf("len = %d", len(d))
	}
}

func TestComparePeriodsCountryOnlyOneWindow(t *testing.T) {
	d, _ := ComparePeriodsCountry(periodsA(), periodsB(), "diff", 100)
	m := periodsByKey(d)
	nz := m["New Zealand"]
	if nz.RevenueA != "0.00" || nz.RevenueB != "100.00" || nz.Diff != "100.00" || nz.PctChange != nil || nz.RankA != nil || *nz.RankB != 4 || nz.RankChange != nil {
		t.Errorf("NZ = %+v", nz)
	}
	at := m["Austria"]
	if at.RevenueB != "0.00" || at.Diff != "-500.00" || *at.PctChange != -100 || *at.RankA != 2 || at.RankB != nil || at.RankChange != nil {
		t.Errorf("AT = %+v", at)
	}
}

func TestComparePeriodsCountryZeroBase(t *testing.T) {
	d, _ := ComparePeriodsCountry(periodsA(), []CountryRow{{Country: "Japan", Revenue: "40.00"}}, "diff", 100)
	jp := periodsByKey(d)["Japan"]
	if jp.PctChange != nil || jp.Diff != "40.00" || *jp.RankA != 5 || *jp.RankB != 1 || *jp.RankChange != 4 {
		t.Errorf("JP = %+v", jp)
	}
}

func TestComparePeriodsCountrySorts(t *testing.T) {
	cases := map[string][]string{
		// |diff|: UK 500, Austria 500, Germany 250, NZ 100, France 0 ... Japan 0 (seri A-Z).
		"diff": {"Austria", "United Kingdom", "Germany", "New Zealand", "France", "Japan"},
		// |pct|: Austria 100, UK 50, Germany 50, France 0, Japan nil/NZ nil di akhir.
		"pct": {"Austria", "Germany", "United Kingdom", "France", "Japan", "New Zealand"},
		// revenue_b turun.
		"revenue_b": {"United Kingdom", "Germany", "France", "New Zealand", "Austria", "Japan"},
		// rank_change turun; null di akhir: Germany 1, France 1, UK 0 ; sisanya null.
		"rank_change": {"France", "Germany", "United Kingdom", "Austria", "Japan", "New Zealand"},
	}
	for s, want := range cases {
		d, err := ComparePeriodsCountry(periodsA(), periodsB(), s, 100)
		if err != nil {
			t.Fatalf("%s: %v", s, err)
		}
		if got := periodsKeys(d); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %v want %v", s, got, want)
		}
	}
}

func TestComparePeriodsCountryLimit(t *testing.T) {
	d, err := ComparePeriodsCountry(periodsA(), periodsB(), "revenue_b", 2)
	if err != nil || !reflect.DeepEqual(periodsKeys(d), []string{"United Kingdom", "Germany"}) {
		t.Errorf("d=%v err=%v", periodsKeys(d), err)
	}
	for _, l := range []int{0, -1, 101} {
		_, err := ComparePeriodsCountry(periodsA(), periodsB(), "diff", l)
		var te *apiclient.ToolError
		if !errors.As(err, &te) {
			t.Errorf("limit %d: %v", l, err)
		}
	}
	for _, l := range []int{1, 100} {
		if _, err := ComparePeriodsCountry(periodsA(), periodsB(), "diff", l); err != nil {
			t.Errorf("limit %d: %v", l, err)
		}
	}
}

func TestComparePeriodsCountryBadInput(t *testing.T) {
	var te *apiclient.ToolError
	if _, err := ComparePeriodsCountry(periodsA(), periodsB(), "bogus", 5); !errors.As(err, &te) {
		t.Errorf("sort tak dikenal: %v", err)
	}
	bad := []CountryRow{{Country: "X", Revenue: "1e3"}}
	if _, err := ComparePeriodsCountry(bad, periodsB(), "diff", 5); !errors.As(err, &te) {
		t.Errorf("revenue rusak: %v", err)
	}
}

func TestComparePeriodsCountryEmptyWindows(t *testing.T) {
	d, err := ComparePeriodsCountry(nil, periodsB(), "revenue_b", 100)
	if err != nil || len(d) != 4 {
		t.Fatalf("A kosong: %v %v", d, err)
	}
	uk := periodsByKey(d)["United Kingdom"]
	if uk.RevenueA != "0.00" || uk.PctChange != nil || uk.RankA != nil || *uk.RankB != 1 || uk.RankChange != nil {
		t.Errorf("A kosong UK = %+v", uk)
	}
	d, err = ComparePeriodsCountry(periodsA(), nil, "revenue_b", 100)
	if err != nil || len(d) != 5 {
		t.Fatalf("B kosong: %v %v", d, err)
	}
	if uk := periodsByKey(d)["United Kingdom"]; uk.RevenueB != "0.00" || uk.Diff != "-1000.00" || *uk.PctChange != -100 || uk.RankB != nil || *uk.RankA != 1 {
		t.Errorf("B kosong UK = %+v", uk)
	}
	d, err = ComparePeriodsCountry(nil, nil, "diff", 10)
	if err != nil || d == nil || len(d) != 0 {
		t.Errorf("keduanya kosong: d=%#v err=%v", d, err)
	}
}

func TestComparePeriodsCountryDuplicateKeyFirstWins(t *testing.T) {
	a := []CountryRow{
		{Country: "X", Revenue: "300.00"},
		{Country: "X", Revenue: "999.00"}, // duplikat: diabaikan
		{Country: "Y", Revenue: "200.00"},
		{Country: "Z", Revenue: "100.00"},
	}
	d, err := ComparePeriodsCountry(a, a, "diff", 100)
	if err != nil {
		t.Fatal(err)
	}
	m := periodsByKey(d)
	if m["X"].RevenueA != "300.00" || *m["X"].RankA != 1 || *m["Y"].RankA != 2 || *m["Z"].RankA != 3 || len(d) != 3 {
		t.Errorf("X=%+v Y=%+v Z=%+v", m["X"], m["Y"], m["Z"])
	}
}

func TestComparePeriodsCountryRankChangeAbsolute(t *testing.T) {
	a := []CountryRow{{Country: "X", Revenue: "400.00"}, {Country: "Y", Revenue: "300.00"}, {Country: "Z", Revenue: "200.00"}, {Country: "W", Revenue: "100.00"}}
	b := []CountryRow{{Country: "Y", Revenue: "400.00"}, {Country: "Z", Revenue: "300.00"}, {Country: "W", Revenue: "200.00"}, {Country: "X", Revenue: "100.00"}}
	d, err := ComparePeriodsCountry(a, b, "rank_change", 100)
	if err != nil {
		t.Fatal(err)
	}
	// X turun 3 peringkat (-3) harus di depan; sisanya +1 (seri A-Z).
	if got := periodsKeys(d); !reflect.DeepEqual(got, []string{"X", "W", "Y", "Z"}) {
		t.Fatalf("order %v", got)
	}
	m := periodsByKey(d)
	if *m["X"].RankChange != -3 || *m["W"].RankChange != 1 || *m["Y"].RankChange != 1 || *m["Z"].RankChange != 1 {
		t.Errorf("rank changes %d %d %d %d", *m["X"].RankChange, *m["W"].RankChange, *m["Y"].RankChange, *m["Z"].RankChange)
	}
}
