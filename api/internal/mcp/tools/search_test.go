package tools

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

const searchIndexAnswer = `{"countrySummary":[
{"country":"United Kingdom","continent":"Europe","revenue":"1000.00","orders":100,"customers":50},
{"country":"Germany","continent":"Europe","revenue":"200.00","orders":20,"customers":20},
{"country":"Japan","continent":"Asia","revenue":"50.00","orders":5,"customers":3}],
"topProducts":[
{"stockCode":"85123A","description":"WHITE HANGING HEART T-LIGHT HOLDER","revenue":"300.00","units":90},
{"stockCode":"23166","description":"MEDIUM CERAMIC TOP STORAGE JAR","revenue":"100.00","units":40}]}`

func searchSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerSearchTools(s, c)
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

func searchIDs(t *testing.T, txt string) []string {
	t.Helper()
	var out SearchOutput
	if err := json.Unmarshal([]byte(txt), &out); err != nil {
		t.Fatalf("bukan JSON search: %v: %s", err, txt)
	}
	ids := []string{}
	for _, r := range out.Results {
		if r.Title == "" || !strings.HasPrefix(r.URL, searchURIPrefix) {
			t.Fatalf("hasil tanpa title/url: %+v", r)
		}
		ids = append(ids, r.ID)
	}
	return ids
}

// Bentuk konektor ChatGPT: teks JSON top-level {"results": [...]}, bukan envelope.
func TestSearchReturnsChatGPTShape(t *testing.T) {
	cs, f := searchSession(t, map[string]string{"SearchIndex": searchIndexAnswer})
	res, txt := countryCall(t, cs, "search", map[string]any{"query": "germany"})
	if res.IsError {
		t.Fatal(txt)
	}
	if got := searchIDs(t, txt); strings.Join(got, ",") != "country:Germany" {
		t.Fatalf("hasil: %v", got)
	}
	if v := f.LastVars("SearchIndex"); v["first"] != float64(searchMaxProducts) {
		t.Fatalf("first: %v", v)
	}
	var raw map[string]any
	_ = json.Unmarshal([]byte(txt), &raw)
	if _, ok := raw["provenance"]; ok {
		t.Fatal("search tidak boleh memakai envelope")
	}
}

func TestSearchMatchesProductsByCodeOrName(t *testing.T) {
	cs, _ := searchSession(t, map[string]string{"SearchIndex": searchIndexAnswer})
	for q, want := range map[string]string{
		"85123a":       "product:85123A",
		"Storage Jar":  "product:23166",
		"rfm segment":  "rfm:segments",
		"asia":         "country:Japan",
		"pipeline run": "pipeline:latest",
	} {
		_, txt := countryCall(t, cs, "search", map[string]any{"query": q})
		if got := searchIDs(t, txt); len(got) == 0 || got[0] != want {
			t.Errorf("%q: %v, want pertama %s", q, got, want)
		}
	}
}

func TestSearchEmptyQueryListsOverviewAndNoMatchIsEmpty(t *testing.T) {
	cs, _ := searchSession(t, map[string]string{"SearchIndex": searchIndexAnswer})
	_, txt := countryCall(t, cs, "search", map[string]any{"query": ""})
	got := searchIDs(t, txt)
	if len(got) == 0 || got[0] != "overview:kpis" || len(got) > searchMaxResults {
		t.Fatalf("query kosong: %v", got)
	}
	_, txt = countryCall(t, cs, "search", map[string]any{"query": "zzzz"})
	if got := searchIDs(t, txt); len(got) != 0 {
		t.Fatalf("tanpa kecocokan harus kosong: %v", got)
	}
}

func fetchOut(t *testing.T, cs *mcp.ClientSession, id string) (FetchOutput, *mcp.CallToolResult, string) {
	t.Helper()
	res, txt := countryCall(t, cs, "fetch", map[string]any{"id": id})
	var out FetchOutput
	if !res.IsError {
		if err := json.Unmarshal([]byte(txt), &out); err != nil {
			t.Fatalf("bukan JSON fetch: %v: %s", err, txt)
		}
	}
	return out, res, txt
}

func TestFetchCountryUsesCanonicalName(t *testing.T) {
	cs, f := searchSession(t, map[string]string{
		"CountrySummary": countryAnswer,
		"CountryProfile": `{"kpis":{"revenue":"200.00","isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"},"salesTrend":[],"topProducts":[]}`,
	})
	out, res, txt := fetchOut(t, cs, "country:germany")
	if res.IsError {
		t.Fatal(txt)
	}
	if out.ID != "country:Germany" || out.URL != "retail-bi://country/Germany" || !strings.Contains(out.Title, "Germany") {
		t.Fatalf("%+v", out)
	}
	if !strings.Contains(out.Text, `"revenue":"200.00"`) || out.Metadata["currency"] != "GBP" {
		t.Fatalf("text/metadata: %+v", out)
	}
	filter := f.LastVars("CountryProfile")["filter"].(map[string]any)
	if c := filter["countries"].([]any); len(c) != 1 || c[0] != "Germany" {
		t.Fatalf("filter: %v", filter)
	}
}

func TestFetchProductFromTopProducts(t *testing.T) {
	cs, _ := searchSession(t, map[string]string{
		"ProductDoc": `{"topProducts":[{"stockCode":"22423","description":"REGENCY CAKESTAND 3 TIER"},{"stockCode":"85123A","description":"WHITE HANGING HEART T-LIGHT HOLDER","revenue":"300.00"}],
"productCompanions":[{"stockCode":"21733","name":"RED HANGING HEART","pairOrders":10,"confidence":0.2,"lift":3}]}`,
	})
	out, res, txt := fetchOut(t, cs, "product:85123a")
	if res.IsError {
		t.Fatal(txt)
	}
	if out.ID != "product:85123A" || !strings.Contains(out.Text, `"revenueRank":2`) || !strings.Contains(out.Text, "RED HANGING HEART") {
		t.Fatalf("%+v", out)
	}
}

func TestFetchRejectsUnknownIDs(t *testing.T) {
	cs, f := searchSession(t, map[string]string{
		"ProductDoc": `{"topProducts":[],"productCompanions":[]}`,
	})
	for id, msg := range map[string]string{
		"":              "jenis:kunci",
		"germany":       "jenis:kunci",
		"overview:nope": "Dokumen tidak dikenal",
		"customer:1234": "Dokumen tidak dikenal",
		"product:99999": "tidak ada di 50 produk teratas",
	} {
		_, res, txt := fetchOut(t, cs, id)
		if !res.IsError || !strings.Contains(txt, msg) {
			t.Errorf("%q: IsError=%v %s", id, res.IsError, txt)
		}
	}
	if n := f.Calls("Kpis"); n != 0 {
		t.Fatalf("id tak dikenal tidak boleh memanggil API, Kpis dipanggil %d kali", n)
	}
}

func TestFetchStaticDocs(t *testing.T) {
	cs, _ := searchSession(t, map[string]string{
		"Kpis":         `{"kpis":{"revenue":"17068582.72"}}`,
		"RfmSegments":  `{"rfmSegments":{"totalCustomers":5852}}`,
		"PipelineRuns": `{"pipelineRuns":[{"task":"clean_to_silver","bronze":1067371,"silver":776579,"quarantine":290792}]}`,
	})
	for id, want := range map[string]string{
		"overview:kpis":   "17068582.72",
		"rfm:segments":    "5852",
		"pipeline:latest": "quarantine",
	} {
		out, res, txt := fetchOut(t, cs, id)
		if res.IsError || out.ID != id || !strings.Contains(out.Text, want) {
			t.Errorf("%s: %s", id, txt)
		}
	}
}
