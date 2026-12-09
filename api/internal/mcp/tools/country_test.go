package tools

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

func countrySession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerCountryTools(s, c)
	st, ct := mcp.NewInMemoryTransports()
	ctx := context.Background()
	if _, err := s.Connect(ctx, st, nil); err != nil {
		t.Fatal(err)
	}
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "c", Version: "0"}, nil).Connect(ctx, ct, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs, f
}

func countryCall(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any) (*mcp.CallToolResult, string) {
	t.Helper()
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("galat protokol: %v", err)
	}
	txt := ""
	if len(res.Content) > 0 {
		if tc, ok := res.Content[0].(*mcp.TextContent); ok {
			txt = tc.Text
		}
	}
	return res, txt
}

const countryAnswer = `{"countrySummary":[
{"country":"United Kingdom","continent":"Europe","revenue":"1000.00","orders":100,"customers":50,"sharePct":80,"yoyPct":10},
{"country":"Germany","continent":"Europe","revenue":"200.00","orders":20,"customers":20,"sharePct":15,"yoyPct":30},
{"country":"Japan","continent":"Asia","revenue":"50.00","orders":5,"customers":3,"sharePct":4,"yoyPct":99},
{"country":"Brazil","continent":"South America","revenue":"10.00","orders":2,"customers":12,"sharePct":1,"yoyPct":null}],
"kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`

func countryDecode(t *testing.T, txt string) map[string]any {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal([]byte(txt), &m); err != nil {
		t.Fatalf("bukan JSON: %v: %s", err, txt)
	}
	return m
}

func TestTopCountriesByGrowthProvenanceListsExcluded(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
	res, txt := countryCall(t, cs, "get_top_countries", map[string]any{"metric": "growth"})
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	list := env["data"].(map[string]any)["countries"].([]any)
	if len(list) != 2 || list[0].(map[string]any)["country"] != "Germany" {
		t.Fatalf("urutan growth salah: %s", txt)
	}
	ex := env["data"].(map[string]any)["excluded"].([]any)
	if len(ex) != 2 || ex[0] != "Brazil" || ex[1] != "Japan" {
		t.Fatalf("excluded = %v", ex)
	}
	pr := env["provenance"].(map[string]any)
	// Hanya Japan (3 pelanggan) yang tipis; Brazil (12 pelanggan, yoy kosong) bukan data tipis.
	thin := pr["thinCountries"].([]any)
	if len(thin) != 1 || thin[0] != "Japan" {
		t.Fatalf("thinCountries = %v", thin)
	}
	if pr["note"] != "2 negara dikecualikan (yoy kosong atau < 10 pelanggan); growth butuh jendela dengan data tahun sebelumnya." {
		t.Fatalf("note = %v", pr["note"])
	}
}

// Tanpa filter tanggal yoy kosong untuk semua negara: daftar kosong, tetapi thinCountries
// hanya memuat negara yang benar-benar < 10 pelanggan.
func TestTopCountriesByGrowthAllYoyNull(t *testing.T) {
	ans := `{"countrySummary":[
{"country":"United Kingdom","continent":"Europe","revenue":"1000.00","orders":100,"customers":50,"sharePct":80,"yoyPct":null},
{"country":"Germany","continent":"Europe","revenue":"200.00","orders":20,"customers":20,"sharePct":15,"yoyPct":null},
{"country":"Japan","continent":"Asia","revenue":"50.00","orders":5,"customers":3,"sharePct":4,"yoyPct":null},
{"country":"Bahrain","continent":"Asia","revenue":"5.00","orders":1,"customers":9,"sharePct":1,"yoyPct":null}],
"kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`
	cs, _ := countrySession(t, map[string]string{"CountrySummary": ans})
	res, txt := countryCall(t, cs, "get_top_countries", map[string]any{"metric": "growth"})
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	data := env["data"].(map[string]any)
	if list := data["countries"].([]any); len(list) != 0 {
		t.Fatalf("daftar harus kosong: %v", list)
	}
	if ex := data["excluded"].([]any); len(ex) != 4 {
		t.Fatalf("excluded = %v", ex)
	}
	pr := env["provenance"].(map[string]any)
	thin := pr["thinCountries"].([]any)
	if len(thin) != 2 || thin[0] != "Bahrain" || thin[1] != "Japan" {
		t.Fatalf("thinCountries = %v", thin)
	}
	if pr["note"] != "4 negara dikecualikan (yoy kosong atau < 10 pelanggan); growth butuh jendela dengan data tahun sebelumnya." {
		t.Fatalf("note = %v", pr["note"])
	}
}

func TestTopCountriesMetricNormalisedAndValidatedFirst(t *testing.T) {
	cs, f := countrySession(t, map[string]string{"CountrySummary": countrySevenAnswer})
	res, txt := countryCall(t, cs, "get_top_countries", map[string]any{"metric": "margin"})
	if !res.IsError || txt != "Masukan tidak valid: metric harus revenue, orders, aov, growth, atau customers." {
		t.Fatalf("res=%v txt=%q", res.IsError, txt)
	}
	if n := f.Calls("CountrySummary"); n != 0 {
		t.Fatalf("metric tak dikenal: API dipanggil %d kali", n)
	}
	res, txt = countryCall(t, cs, "get_top_countries", map[string]any{"metric": " Revenue ", "limit": 1})
	if res.IsError {
		t.Fatal(txt)
	}
	data := countryDecode(t, txt)["data"].(map[string]any)
	list := data["countries"].([]any)
	if data["metric"] != "revenue" || len(list) != 1 || list[0].(map[string]any)["country"] != "A" {
		t.Fatalf("data = %v", data)
	}
	if n := f.Calls("CountrySummary"); n != 1 {
		t.Fatalf("API dipanggil %d kali", n)
	}
}

// Kelima tool negara: tanpa filter from/to = batas data, dengan filter = filter;
// partialPeriods mengikuti kpis.isPartial.
func TestCountryToolsProvenanceWindowAndPartial(t *testing.T) {
	prof := `{"kpis":{"revenue":"200.00","isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"},"salesTrend":[],"topProducts":[]}`
	calls := []struct {
		name string
		args map[string]any
	}{
		{"list_countries", map[string]any{}},
		{"get_top_countries", map[string]any{}},
		{"get_country_profile", map[string]any{"country": "Germany"}},
		{"compare_countries", map[string]any{"countries": []string{"Germany"}}},
		{"get_continent_breakdown", map[string]any{}},
	}
	for _, partial := range []bool{true, false} {
		sum := countryAnswer
		if !partial {
			sum = strings.Replace(countryAnswer, `"isPartial":true`, `"isPartial":false`, 1)
		}
		profAns := prof
		if partial {
			profAns = strings.Replace(prof, `"isPartial":false`, `"isPartial":true`, 1)
		}
		for _, withFilter := range []bool{false, true} {
			for _, tc := range calls {
				cs, _ := countrySession(t, map[string]string{"CountrySummary": sum, "CountryProfile": profAns})
				args := map[string]any{}
				for k, v := range tc.args {
					args[k] = v
				}
				wantFrom, wantTo := "2009-12-01", "2011-12-09"
				if withFilter {
					args["from"], args["to"] = "2011-01-01", "2011-06-30"
					wantFrom, wantTo = "2011-01-01", "2011-06-30"
				}
				res, txt := countryCall(t, cs, tc.name, args)
				if res.IsError {
					t.Fatalf("%s: %s", tc.name, txt)
				}
				pr := countryDecode(t, txt)["provenance"].(map[string]any)
				if pr["from"] != wantFrom || pr["to"] != wantTo || pr["partialPeriods"] != partial || pr["currency"] != "GBP" {
					t.Fatalf("%s filter=%v partial=%v: provenance = %v", tc.name, withFilter, partial, pr)
				}
			}
		}
	}
}

func TestCountryToolsMissingKpisIsGenericError(t *testing.T) {
	ans := `{"countrySummary":[{"country":"Germany","continent":"Europe","revenue":"200.00","orders":20,"customers":20,"sharePct":15,"yoyPct":30}],"kpis":null}`
	cs, _ := countrySession(t, map[string]string{"CountrySummary": ans})
	res, txt := countryCall(t, cs, "list_countries", map[string]any{})
	if !res.IsError || txt != msgGeneric {
		t.Fatalf("harus galat generik: %v %q", res.IsError, txt)
	}
}

const countrySevenAnswer = `{"countrySummary":[
{"country":"A","continent":"Europe","revenue":"700.00","orders":7,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"B","continent":"Europe","revenue":"600.00","orders":6,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"C","continent":"Europe","revenue":"500.00","orders":5,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"D","continent":"Europe","revenue":"400.00","orders":4,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"E","continent":"Europe","revenue":"300.00","orders":3,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"F","continent":"Europe","revenue":"200.00","orders":2,"customers":50,"sharePct":1,"yoyPct":1},
{"country":"G","continent":"Europe","revenue":"100.00","orders":1,"customers":50,"sharePct":1,"yoyPct":1}],
"kpis":{"isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`

func TestTopCountriesDefaultLimit(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countrySevenAnswer})
	res, txt := countryCall(t, cs, "get_top_countries", map[string]any{})
	if res.IsError {
		t.Fatal(txt)
	}
	list := countryDecode(t, txt)["data"].(map[string]any)["countries"].([]any)
	if len(list) != 5 || list[0].(map[string]any)["country"] != "A" || list[4].(map[string]any)["country"] != "E" {
		t.Fatalf("default limit harus 5 (A..E): %s", txt)
	}
}

func TestTopCountriesLimitBoundsNoAPICall(t *testing.T) {
	for _, lim := range []int{51, 0, -1} {
		cs, f := countrySession(t, map[string]string{"CountrySummary": countrySevenAnswer})
		res, _ := countryCall(t, cs, "get_top_countries", map[string]any{"limit": lim})
		if !res.IsError {
			t.Fatalf("limit %d harus ditolak", lim)
		}
		if n := f.Calls("CountrySummary"); n != 0 {
			t.Fatalf("limit %d: API dipanggil %d kali", lim, n)
		}
	}
}

func TestListCountriesFiltersContinent(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
	res, txt := countryCall(t, cs, "list_countries", map[string]any{"continent": "europe"})
	if res.IsError {
		t.Fatal(txt)
	}
	list := countryDecode(t, txt)["data"].(map[string]any)["countries"].([]any)
	if len(list) != 2 {
		t.Fatalf("harus 2 negara Eropa: %s", txt)
	}
}

func TestGetCountryProfileUnknownCountry(t *testing.T) {
	cs, f := countrySession(t, map[string]string{"CountrySummary": countryAnswer, "CountryProfile": `{}`})
	res, txt := countryCall(t, cs, "get_country_profile", map[string]any{"country": "Narnia"})
	if !res.IsError || txt != "Negara tidak ditemukan pada rentang ini: Narnia (cek list_countries atau lebarkan rentang)" {
		t.Fatalf("res=%v txt=%q", res.IsError, txt)
	}
	if f.Calls("CountryProfile") != 0 {
		t.Fatal("CountryProfile tidak boleh dipanggil")
	}
}

func TestGetCountryProfileComposes(t *testing.T) {
	prof := `{"kpis":{"revenue":"200.00","orders":20,"isPartial":true},"salesTrend":[{"period":"2011-01","revenue":"10.00"}],"topProducts":[{"stockCode":"A","revenue":"5.00"}]}`
	cs, f := countrySession(t, map[string]string{"CountrySummary": countryAnswer, "CountryProfile": prof})
	res, txt := countryCall(t, cs, "get_country_profile", map[string]any{"country": "Germany", "from": "2011-01-01"})
	if res.IsError {
		t.Fatal(txt)
	}
	if f.Calls("CountryProfile") != 1 || f.Calls("CountrySummary") != 1 {
		t.Fatalf("panggilan: profile=%d summary=%d", f.Calls("CountryProfile"), f.Calls("CountrySummary"))
	}
	env := countryDecode(t, txt)
	data := env["data"].(map[string]any)
	if data["kpis"].(map[string]any)["revenue"] != "200.00" ||
		data["trend"].([]any)[0].(map[string]any)["revenue"] != "10.00" ||
		data["topProducts"].([]any)[0].(map[string]any)["revenue"] != "5.00" {
		t.Fatalf("nilai tidak diteruskan: %s", txt)
	}
	pv := f.LastVars("CountryProfile")
	if len(pv) != 1 {
		t.Fatalf("variabel liar: %v", pv)
	}
	flt := pv["filter"].(map[string]any)
	cc := flt["countries"].([]any)
	if len(flt) != 2 || len(cc) != 1 || cc[0] != "Germany" || flt["from"] != "2011-01-01" {
		t.Fatalf("filter = %v", flt)
	}
	// CountrySummary hanya membawa rentang tanggal.
	sf := f.LastVars("CountrySummary")["filter"].(map[string]any)
	if len(sf) != 1 || sf["from"] != "2011-01-01" {
		t.Fatalf("filter CountrySummary = %v", sf)
	}
	pr := env["provenance"].(map[string]any)
	if pr["partialPeriods"] != true || pr["source"] != "kpis+salesTrend+topProducts" || pr["currency"] != "GBP" || pr["from"] != "2011-01-01" {
		t.Fatalf("provenance = %v", pr)
	}
	if pr["thinCountries"] != nil {
		t.Fatalf("Germany bukan tipis: %v", pr["thinCountries"])
	}
}

func TestGetCountryProfilePartialFalseAndThin(t *testing.T) {
	prof := `{"kpis":{"revenue":"50.00","isPartial":false},"salesTrend":[],"topProducts":[]}`
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer, "CountryProfile": prof})
	_, txt := countryCall(t, cs, "get_country_profile", map[string]any{"country": "japan"})
	pr := countryDecode(t, txt)["provenance"].(map[string]any)
	th, _ := pr["thinCountries"].([]any)
	if pr["partialPeriods"] != false || len(th) != 1 || th[0] != "Japan" {
		t.Fatalf("provenance = %v", pr)
	}
}

func TestGetCountryProfileMalformedKpis(t *testing.T) {
	prof := `{"kpis":"rusak","salesTrend":[],"topProducts":[]}`
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer, "CountryProfile": prof})
	res, txt := countryCall(t, cs, "get_country_profile", map[string]any{"country": "Germany"})
	if !res.IsError || txt != msgGeneric {
		t.Fatalf("harus galat generik: %v %q", res.IsError, txt)
	}
}

func TestCompareMissingReported(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
	res, txt := countryCall(t, cs, "compare_countries", map[string]any{"countries": []string{"Germany", "Narnia"}})
	if res.IsError {
		t.Fatal(txt)
	}
	data := countryDecode(t, txt)["data"].(map[string]any)
	m := data["missing"].([]any)
	if len(m) != 1 || m[0] != "Narnia" || len(data["countries"].([]any)) != 1 {
		t.Fatalf("data = %v", data)
	}
}

func TestCompareBounds(t *testing.T) {
	eleven := []string{"a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"}
	for _, names := range [][]string{{}, eleven} {
		cs, f := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
		res, _ := countryCall(t, cs, "compare_countries", map[string]any{"countries": names})
		if !res.IsError {
			t.Fatalf("%d nama harus ditolak", len(names))
		}
		if n := f.Calls("CountrySummary"); n != 0 {
			t.Fatalf("%d nama: API dipanggil %d kali", len(names), n)
		}
	}
}

func TestContinentBreakdownExcludeUK(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
	res, txt := countryCall(t, cs, "get_continent_breakdown", map[string]any{"exclude_uk": true})
	if res.IsError {
		t.Fatal(txt)
	}
	cont := countryDecode(t, txt)["data"].(map[string]any)["continents"].([]any)
	want := []struct {
		name, rev string
		share     float64
	}{{"Europe", "200.00", 200.0 / 260 * 100}, {"Asia", "50.00", 50.0 / 260 * 100}, {"South America", "10.00", 10.0 / 260 * 100}}
	// Total tanpa UK = 260 (200+50+10).
	if len(cont) != 3 {
		t.Fatalf("harus 3 benua: %s", txt)
	}
	for i, w := range want {
		c := cont[i].(map[string]any)
		sh := c["sharePct"].(float64)
		if c["continent"] != w.name || c["revenue"] != w.rev || sh < w.share-0.001 || sh > w.share+0.001 {
			t.Fatalf("benua %d = %v, ingin %v", i, c, w)
		}
	}
}

func TestCountryToolsReadOnly(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{})
	lt, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(lt.Tools) != 5 {
		t.Fatalf("harus 5 tool, dapat %d", len(lt.Tools))
	}
	for _, tl := range lt.Tools {
		if tl.Annotations == nil || !tl.Annotations.ReadOnlyHint {
			t.Errorf("%s tidak read-only", tl.Name)
		}
	}
}

func TestTopCountriesMetricListIncludesCustomers(t *testing.T) {
	cs, _ := countrySession(t, map[string]string{"CountrySummary": countryAnswer})
	res, txt := countryCall(t, cs, "get_top_countries", map[string]any{"metric": "customers", "limit": 2})
	if res.IsError {
		t.Fatal(txt)
	}
	data := countryDecode(t, txt)["data"].(map[string]any)
	if data["metric"] != "customers" {
		t.Errorf("metric = %v", data["metric"])
	}
	cs2 := data["countries"].([]any)
	if len(cs2) != 2 || cs2[0].(map[string]any)["country"] != "United Kingdom" || cs2[1].(map[string]any)["country"] != "Germany" {
		t.Errorf("countries = %v", cs2)
	}
	res, txt = countryCall(t, cs, "get_top_countries", map[string]any{"metric": "bogus"})
	if !res.IsError || !strings.Contains(txt, "revenue, orders, aov, growth, atau customers") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
}
