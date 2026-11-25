package tools

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
	"capstone/bi-api/internal/mcp/mcptest"
)

func periodsSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerPeriodsTools(s, c)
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

func periodsCall(t *testing.T, cs *mcp.ClientSession, args map[string]any) (*mcp.CallToolResult, string) {
	t.Helper()
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: "compare_periods", Arguments: args})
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

func periodsArgsOK(extra map[string]any) map[string]any {
	m := map[string]any{"entity": "product", "a_from": "2010-01-01", "a_to": "2010-06-30", "b_from": "2011-01-01", "b_to": "2011-06-30"}
	for k, v := range extra {
		m[k] = v
	}
	return m
}

type periodsEnv struct {
	Data struct {
		Entity  string                       `json:"entity"`
		WindowA map[string]string            `json:"windowA"`
		WindowB map[string]string            `json:"windowB"`
		Rows    []map[string]json.RawMessage `json:"rows"`
	} `json:"data"`
	Provenance Provenance `json:"provenance"`
}

func periodsDecode(t *testing.T, txt string) periodsEnv {
	t.Helper()
	var e periodsEnv
	if err := json.Unmarshal([]byte(txt), &e); err != nil {
		t.Fatalf("%v: %s", err, txt)
	}
	return e
}

const periodsProductAnswer = `{"productComparison":[
 {"stockCode":"85123A","description":"HEART HOLDER","revenueA":"100.00","revenueB":"400.50","diff":"300.50","pctChange":300.5,"unitsA":10,"unitsB":40,"rankA":3,"rankB":1,"rankChange":2},
 {"stockCode":"22423","description":"CAKESTAND","revenueA":"0.00","revenueB":"250.00","diff":"250.00","pctChange":null,"unitsA":0,"unitsB":5,"rankA":null,"rankB":2,"rankChange":null}]}`

// periodsPartial: jawaban PeriodsPartial dengan isPartial A dan B.
func periodsPartial(a, b string) string {
	return `{"a":{"isPartial":` + a + `},"b":{"isPartial":` + b + `}}`
}

// periodsKpis: kedua jendela berbendera sama.
func periodsKpis(partial string) string { return periodsPartial(partial, partial) }

func TestComparePeriodsProductVarsAndRows(t *testing.T) {
	cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsKpis("false")})
	res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"sort": "rank_change", "limit": 7, "country": "Germany"}))
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("ProductComparison")
	wantA := map[string]any{"from": "2010-01-01", "to": "2010-06-30", "countries": []any{"Germany"}}
	wantB := map[string]any{"from": "2011-01-01", "to": "2011-06-30", "countries": []any{"Germany"}}
	if !reflect.DeepEqual(v["a"], wantA) || !reflect.DeepEqual(v["b"], wantB) {
		t.Errorf("a=%v b=%v", v["a"], v["b"])
	}
	if v["first"] != float64(7) || v["sort"] != "RANK_CHANGE" || v["excludeServiceCodes"] != true {
		t.Errorf("vars = %v", v)
	}
	e := periodsDecode(t, txt)
	if e.Data.Entity != "product" || e.Data.WindowA["from"] != "2010-01-01" || e.Data.WindowB["to"] != "2011-06-30" || len(e.Data.Rows) != 2 {
		t.Fatalf("data = %+v", e.Data)
	}
	r0, r1 := e.Data.Rows[0], e.Data.Rows[1]
	want0 := map[string]string{"key": `"85123A"`, "name": `"HEART HOLDER"`, "revenueA": `"100.00"`, "revenueB": `"400.50"`, "diff": `"300.50"`, "pctChange": "300.5", "rankA": "3", "rankB": "1", "rankChange": "2"}
	for k, w := range want0 {
		if string(r0[k]) != w {
			t.Errorf("row0 %s = %s, ingin %s", k, r0[k], w)
		}
	}
	// A = 0: pctChange, rankA, rankChange null di JSON (bukan 0).
	for _, k := range []string{"pctChange", "rankA", "rankChange"} {
		if string(r1[k]) != "null" {
			t.Errorf("row1 %s = %s, ingin null", k, r1[k])
		}
	}
	if string(r1["revenueA"]) != `"0.00"` || string(r1["rankB"]) != "2" {
		t.Errorf("row1 = %v", r1)
	}
}

func TestComparePeriodsProductDefaultsAndNoCountry(t *testing.T) {
	cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsKpis("false")})
	if res, txt := periodsCall(t, cs, periodsArgsOK(nil)); res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("ProductComparison")
	if v["first"] != float64(20) || v["sort"] != "DIFF" {
		t.Errorf("default vars = %v", v)
	}
	if !reflect.DeepEqual(v["a"], map[string]any{"from": "2010-01-01", "to": "2010-06-30"}) {
		t.Errorf("a tanpa country = %v", v["a"])
	}
}

func TestComparePeriodsProductProvenance(t *testing.T) {
	for _, partial := range []string{"true", "false"} {
		cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsKpis(partial)})
		// Jendela B lebih awal dari A: from = min, to = maks.
		res, txt := periodsCall(t, cs, map[string]any{"entity": "product", "a_from": "2011-01-01", "a_to": "2011-12-09", "b_from": "2010-01-01", "b_to": "2010-12-31"})
		if res.IsError {
			t.Fatal(txt)
		}
		p := periodsDecode(t, txt).Provenance
		if p.From != "2010-01-01" || p.To != "2011-12-09" || p.Currency != "GBP" || p.Source != "productComparison" || p.PartialPeriods != (partial == "true") {
			t.Errorf("partial=%s prov = %+v", partial, p)
		}
		// PeriodsPartial memakai jendela A dan B masing-masing (hanya tanggal), bukan jendela gabungan.
		v := f.LastVars("PeriodsPartial")
		if !reflect.DeepEqual(v, map[string]any{"a": map[string]any{"from": "2011-01-01", "to": "2011-12-09"}, "b": map[string]any{"from": "2010-01-01", "to": "2010-12-31"}}) {
			t.Errorf("PeriodsPartial vars = %v", v)
		}
		if f.Calls("Kpis") != 0 {
			t.Error("Kpis jendela gabungan tidak boleh dipanggil lagi")
		}
	}
}

// partialPeriods product = isPartial(A) atau isPartial(B); filter negara tidak ikut ke PeriodsPartial.
func TestComparePeriodsProductPartialIsOrOfWindows(t *testing.T) {
	for _, tc := range []struct {
		a, b string
		want bool
	}{{"true", "false", true}, {"false", "true", true}, {"false", "false", false}, {"true", "true", true}} {
		cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsPartial(tc.a, tc.b)})
		res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"country": "Germany"}))
		if res.IsError {
			t.Fatal(txt)
		}
		if p := periodsDecode(t, txt).Provenance; p.PartialPeriods != tc.want {
			t.Errorf("a=%s b=%s: partialPeriods = %v, ingin %v", tc.a, tc.b, p.PartialPeriods, tc.want)
		}
		v := f.LastVars("PeriodsPartial")
		if !reflect.DeepEqual(v, map[string]any{"a": map[string]any{"from": "2010-01-01", "to": "2010-06-30"}, "b": map[string]any{"from": "2011-01-01", "to": "2011-06-30"}}) {
			t.Errorf("PeriodsPartial vars = %v", v)
		}
	}
}

func TestComparePeriodsProductKpisNullIsError(t *testing.T) {
	for _, ans := range []string{`{"a":null,"b":{"isPartial":false}}`, `{"a":{"isPartial":false},"b":null}`, `{}`} {
		cs, _ := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": ans})
		res, txt := periodsCall(t, cs, periodsArgsOK(nil))
		if !res.IsError || txt != msgGeneric {
			t.Errorf("%s: kpis null tidak boleh diam-diam partialPeriods=false (%v %q)", ans, res.IsError, txt)
		}
	}
}

const periodsCountryA = `{"countrySummary":[
 {"country":"United Kingdom","continent":"Europe","revenue":"1000.00","orders":10,"customers":50,"sharePct":60,"yoyPct":null},
 {"country":"Germany","continent":"Europe","revenue":"500.00","orders":5,"customers":20,"sharePct":30,"yoyPct":null},
 {"country":"Austria","continent":"Europe","revenue":"200.00","orders":2,"customers":4,"sharePct":10,"yoyPct":null}],
 "kpis":{"isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`

const periodsCountryB = `{"countrySummary":[
 {"country":"Germany","continent":"Europe","revenue":"1500.00","orders":9,"customers":25,"sharePct":60,"yoyPct":null},
 {"country":"United Kingdom","continent":"Europe","revenue":"1000.00","orders":10,"customers":50,"sharePct":30,"yoyPct":null},
 {"country":"Iceland","continent":"Europe","revenue":"100.00","orders":1,"customers":2,"sharePct":10,"yoyPct":null}],
 "kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`

// periodsFake menjawab CountrySummary menurut filter.from (jendela A mulai 2010-01-01, selain itu B)
// dan mencatat jumlah panggilan serta variabel terakhir per operasi.
type periodsFake struct {
	mu   sync.Mutex
	n    map[string]int
	vars map[string]map[string]any
}

func (f *periodsFake) Calls(op string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.n[op]
}

func (f *periodsFake) LastVars(op string) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.vars[op]
}

func periodsCountrySession(t *testing.T, a, b string) (*mcp.ClientSession, *periodsFake) {
	t.Helper()
	f := &periodsFake{n: map[string]int{}, vars: map[string]map[string]any{}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		var req struct {
			OperationName string         `json:"operationName"`
			Variables     map[string]any `json:"variables"`
		}
		_ = json.Unmarshal(body, &req)
		f.mu.Lock()
		f.n[req.OperationName]++
		f.vars[req.OperationName] = req.Variables
		f.mu.Unlock()
		ans := b
		if flt, ok := req.Variables["filter"].(map[string]any); ok && flt["from"] == "2010-01-01" {
			ans = a
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":` + ans + `}`))
	}))
	t.Cleanup(srv.Close)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerPeriodsTools(s, apiclient.NewClient(srv.URL, nil))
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

func TestComparePeriodsCountryRowsExact(t *testing.T) {
	cs, f := periodsCountrySession(t, periodsCountryA, periodsCountryB)
	res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"entity": "country", "sort": "diff"}))
	if res.IsError {
		t.Fatal(txt)
	}
	if f.Calls("CountrySummary") != 2 || f.Calls("ProductComparison") != 0 {
		t.Errorf("panggilan CountrySummary=%d ProductComparison=%d", f.Calls("CountrySummary"), f.Calls("ProductComparison"))
	}
	e := periodsDecode(t, txt)
	// |diff|: Germany +1000, Austria -200, Iceland +100, UK 0.
	keys := []string{}
	for _, r := range e.Data.Rows {
		var k string
		_ = json.Unmarshal(r["key"], &k)
		keys = append(keys, k)
	}
	if !reflect.DeepEqual(keys, []string{"Germany", "Austria", "Iceland", "United Kingdom"}) {
		t.Fatalf("urutan %v", keys)
	}
	de, at, ic := e.Data.Rows[0], e.Data.Rows[1], e.Data.Rows[2]
	// Germany: A 500 (peringkat 2), B 1500 (peringkat 1): +1000, +200%, naik 1.
	for k, w := range map[string]string{"name": `"Germany"`, "revenueA": `"500.00"`, "revenueB": `"1500.00"`, "diff": `"1000.00"`, "pctChange": "200", "rankA": "2", "rankB": "1", "rankChange": "1"} {
		if string(de[k]) != w {
			t.Errorf("Germany %s = %s, ingin %s", k, de[k], w)
		}
	}
	// Austria hanya di A: B = 0, -100%, rankB dan rankChange null.
	for k, w := range map[string]string{"revenueB": `"0.00"`, "diff": `"-200.00"`, "pctChange": "-100", "rankA": "3", "rankB": "null", "rankChange": "null"} {
		if string(at[k]) != w {
			t.Errorf("Austria %s = %s, ingin %s", k, at[k], w)
		}
	}
	// Iceland hanya di B: A = 0, pctChange null, rankA null.
	for k, w := range map[string]string{"revenueA": `"0.00"`, "diff": `"100.00"`, "pctChange": "null", "rankA": "null", "rankB": "3", "rankChange": "null"} {
		if string(ic[k]) != w {
			t.Errorf("Iceland %s = %s, ingin %s", k, ic[k], w)
		}
	}
	p := e.Provenance
	if p.Source != "countrySummary" || !p.PartialPeriods || p.From != "2010-01-01" || p.To != "2011-06-30" {
		t.Errorf("prov = %+v", p)
	}
	// Austria (4 pelanggan di A) dan Iceland (2 di B) data tipis; Germany/UK tidak.
	if !reflect.DeepEqual(p.ThinCountries, []string{"Austria", "Iceland"}) {
		t.Errorf("thin = %v", p.ThinCountries)
	}
}

func TestComparePeriodsCountryVarsAndRankChangeAbsolute(t *testing.T) {
	cs, f := periodsCountrySession(t, periodsCountryA, periodsCountryB)
	res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"entity": "country", "sort": "rank_change", "limit": 1}))
	if res.IsError {
		t.Fatal(txt)
	}
	// Panggilan terakhir = jendela B (A dipanggil lebih dulu), hanya rentang tanggal.
	if !reflect.DeepEqual(f.LastVars("CountrySummary")["filter"], map[string]any{"from": "2011-01-01", "to": "2011-06-30"}) {
		t.Errorf("filter B = %v", f.LastVars("CountrySummary")["filter"])
	}
	e := periodsDecode(t, txt)
	// Peringkat A: UK 1, DE 2, AT 3. B: DE 1, UK 2, IS 3. Perubahan: DE +1, UK -1 (seri nilai mutlak, A-Z: Germany).
	if len(e.Data.Rows) != 1 || string(e.Data.Rows[0]["key"]) != `"Germany"` {
		t.Errorf("rows = %v", e.Data.Rows)
	}
}

func TestComparePeriodsCountryWithCountryRejected(t *testing.T) {
	cs, f := periodsCountrySession(t, periodsCountryA, periodsCountryB)
	res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"entity": "country", "country": "Germany"}))
	if !res.IsError || !strings.Contains(txt, "country") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
	if f.Calls("CountrySummary") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
}

func TestComparePeriodsValidationNoAPICalls(t *testing.T) {
	cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsKpis("false"), "CountrySummary": periodsCountryA})
	cases := map[string]map[string]any{
		"entity kosong":     periodsArgsOK(map[string]any{"entity": ""}),
		"entity salah":      periodsArgsOK(map[string]any{"entity": "customer"}),
		"a_from format":     periodsArgsOK(map[string]any{"a_from": "2010-13-01"}),
		"a_to kosong":       periodsArgsOK(map[string]any{"a_to": ""}),
		"b_from format":     periodsArgsOK(map[string]any{"b_from": "01/01/2011"}),
		"b_to format":       periodsArgsOK(map[string]any{"b_to": "2011-02-30"}),
		"a terbalik":        periodsArgsOK(map[string]any{"a_from": "2010-07-01", "a_to": "2010-06-30"}),
		"b terbalik":        periodsArgsOK(map[string]any{"b_from": "2011-07-01", "b_to": "2011-06-30"}),
		"sort salah":        periodsArgsOK(map[string]any{"sort": "units"}),
		"limit 0":           periodsArgsOK(map[string]any{"limit": 0}),
		"limit 101":         periodsArgsOK(map[string]any{"limit": 101}),
		"country di negara": periodsArgsOK(map[string]any{"entity": "country", "country": "Germany"}),
		"sort negara salah": periodsArgsOK(map[string]any{"entity": "country", "sort": "bogus"}),
	}
	for name, args := range cases {
		res, txt := periodsCall(t, cs, args)
		if !res.IsError || !strings.Contains(txt, "Masukan tidak valid") {
			t.Errorf("%s: IsError=%v txt=%q", name, res.IsError, txt)
		}
	}
	if n := f.Calls("ProductComparison") + f.Calls("PeriodsPartial") + f.Calls("CountrySummary"); n != 0 {
		t.Errorf("API dipanggil %d kali", n)
	}
}

func TestComparePeriodsSortNormalized(t *testing.T) {
	cs, f := periodsSession(t, map[string]string{"ProductComparison": periodsProductAnswer, "PeriodsPartial": periodsKpis("false")})
	for in, want := range map[string]string{"PCT": "PCT", " Revenue_B ": "REVENUE_B", "diff": "DIFF"} {
		if res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"sort": in, "entity": " Product "})); res.IsError {
			t.Fatal(txt)
		}
		if got := f.LastVars("ProductComparison")["sort"]; got != want {
			t.Errorf("sort %q -> %v, ingin %s", in, got, want)
		}
	}
}

func TestComparePeriodsAPIErrorMapped(t *testing.T) {
	cs, _ := periodsSession(t, map[string]string{"ProductComparison": `ERR:[{"message":"boom","extensions":{"code":"INTERNAL"}}]`})
	res, txt := periodsCall(t, cs, periodsArgsOK(nil))
	if !res.IsError || strings.Contains(txt, "boom") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
}

// partialPeriods = OR: A parsial dan B lengkap (kombinasi kebalikan dari periodsCountryA/B) tetap true.
func TestComparePeriodsCountryPartialWhenOnlyAIsPartial(t *testing.T) {
	a := strings.Replace(periodsCountryA, `"isPartial":false`, `"isPartial":true`, 1)
	b := strings.Replace(periodsCountryB, `"isPartial":true`, `"isPartial":false`, 1)
	cs, _ := periodsCountrySession(t, a, b)
	res, txt := periodsCall(t, cs, periodsArgsOK(map[string]any{"entity": "country"}))
	if res.IsError {
		t.Fatal(txt)
	}
	if p := periodsDecode(t, txt).Provenance; !p.PartialPeriods {
		t.Errorf("A parsial, B tidak: partialPeriods = %v, ingin true", p.PartialPeriods)
	}
}

// Produk yang hanya ada di jendela A: rankB dan rankChange null diteruskan sebagai JSON null (bukan 0).
func TestComparePeriodsProductOnlyInA(t *testing.T) {
	ans := `{"productComparison":[
 {"stockCode":"OLD1","description":"OLD ITEM","revenueA":"80.00","revenueB":"0.00","diff":"-80.00","pctChange":-100,"unitsA":8,"unitsB":0,"rankA":4,"rankB":null,"rankChange":null}]}`
	cs, _ := periodsSession(t, map[string]string{"ProductComparison": ans, "PeriodsPartial": periodsKpis("false")})
	res, txt := periodsCall(t, cs, periodsArgsOK(nil))
	if res.IsError {
		t.Fatal(txt)
	}
	e := periodsDecode(t, txt)
	if len(e.Data.Rows) != 1 {
		t.Fatalf("rows = %v", e.Data.Rows)
	}
	r := e.Data.Rows[0]
	for k, w := range map[string]string{"key": `"OLD1"`, "revenueA": `"80.00"`, "revenueB": `"0.00"`, "diff": `"-80.00"`, "pctChange": "-100", "rankA": "4", "rankB": "null", "rankChange": "null"} {
		if string(r[k]) != w {
			t.Errorf("%s = %s, ingin %s", k, r[k], w)
		}
	}
}
