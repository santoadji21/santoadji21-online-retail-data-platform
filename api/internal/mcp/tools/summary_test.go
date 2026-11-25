package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

// summarySession menyambungkan klien in-memory ke server yang memuat tool ringkasan.
func summarySession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerSummaryTools(s, c)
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

func summaryCall(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any) (*mcp.CallToolResult, string) {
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

const summaryKpisAnswer = `{"kpis":{"revenue":"17068582.72","orders":36000,"units":10000000,"customers":5852,"avgOrderValue":"474.1","dataFrom":"2009-12-01","dataTo":"2011-12-09","isPartial":true,"yoy":{"revenuePct":1.5,"ordersPct":2,"customersPct":3,"avgOrderValuePct":4}}}`

func summaryTrendAnswer(partial bool) string {
	return fmt.Sprintf(`{"salesTrend":[{"period":"2011-01","revenue":"1.00","isPartial":false}],"kpis":{"isPartial":%t,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`, partial)
}

func summaryTopAnswer(partial bool) string {
	return fmt.Sprintf(`{"topProducts":[],"kpis":{"isPartial":%t,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`, partial)
}

func summaryProvOf(t *testing.T, txt string) Provenance {
	t.Helper()
	var env struct {
		Provenance Provenance `json:"provenance"`
	}
	if err := json.Unmarshal([]byte(txt), &env); err != nil {
		t.Fatal(err)
	}
	return env.Provenance
}

func TestSummaryProvenanceWindowAndPartial(t *testing.T) {
	cs, _ := summarySession(t, map[string]string{"Kpis": summaryKpisAnswer, "SalesTrend": summaryTrendAnswer(true), "TopProducts": summaryTopAnswer(true)})
	for _, tool := range []string{"get_kpis", "get_sales_trend", "get_top_products"} {
		_, txt := summaryCall(t, cs, tool, map[string]any{})
		p := summaryProvOf(t, txt)
		if p.From != "2009-12-01" || p.To != "2011-12-09" || !p.PartialPeriods {
			t.Errorf("%s tanpa filter: %+v", tool, p)
		}
		_, txt = summaryCall(t, cs, tool, map[string]any{"from": "2011-01-01", "to": "2011-03-31"})
		p = summaryProvOf(t, txt)
		if p.From != "2011-01-01" || p.To != "2011-03-31" {
			t.Errorf("%s dengan filter: %+v", tool, p)
		}
	}
}

func TestSummaryPartialFalse(t *testing.T) {
	cs, _ := summarySession(t, map[string]string{"SalesTrend": summaryTrendAnswer(false), "TopProducts": summaryTopAnswer(false)})
	for _, tool := range []string{"get_sales_trend", "get_top_products"} {
		_, txt := summaryCall(t, cs, tool, map[string]any{})
		if summaryProvOf(t, txt).PartialPeriods {
			t.Errorf("%s: partialPeriods harus false", tool)
		}
	}
}

func TestSummaryTrendPointPartial(t *testing.T) {
	ans := `{"salesTrend":[{"period":"2011-12","revenue":"1.00","isPartial":true}],"kpis":{"isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`
	cs, _ := summarySession(t, map[string]string{"SalesTrend": ans})
	_, txt := summaryCall(t, cs, "get_sales_trend", map[string]any{})
	if !summaryProvOf(t, txt).PartialPeriods {
		t.Error("titik parsial harus menandai partialPeriods")
	}
}

func TestSummaryInvalidFromRejected(t *testing.T) {
	cs, f := summarySession(t, map[string]string{"Kpis": summaryKpisAnswer, "SalesTrend": summaryTrendAnswer(false), "TopProducts": summaryTopAnswer(false)})
	for _, tool := range []string{"get_kpis", "get_sales_trend", "get_top_products"} {
		res, _ := summaryCall(t, cs, tool, map[string]any{"from": "2011-13-45"})
		if !res.IsError {
			t.Errorf("%s: from tak valid harus ditolak", tool)
		}
	}
	if f.Calls("Kpis")+f.Calls("SalesTrend")+f.Calls("TopProducts") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
}

func TestGetKpisProvenance(t *testing.T) {
	cs, _ := summarySession(t, map[string]string{"Kpis": summaryKpisAnswer})
	res, txt := summaryCall(t, cs, "get_kpis", map[string]any{})
	if res.IsError {
		t.Fatal(txt)
	}
	var env struct {
		Data       map[string]any `json:"data"`
		Provenance Provenance     `json:"provenance"`
	}
	if err := json.Unmarshal([]byte(txt), &env); err != nil {
		t.Fatal(err)
	}
	if env.Data["revenue"] != "17068582.72" {
		t.Errorf("revenue = %#v", env.Data["revenue"])
	}
	if env.Provenance.Currency != "GBP" || env.Provenance.Source != "kpis" || !env.Provenance.PartialPeriods {
		t.Errorf("provenance = %+v", env.Provenance)
	}
}

func TestGetDataCoverageUsesKpisBounds(t *testing.T) {
	cs, f := summarySession(t, map[string]string{"Kpis": summaryKpisAnswer})
	res, txt := summaryCall(t, cs, "get_data_coverage", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	var env struct {
		Data       map[string]any `json:"data"`
		Provenance Provenance     `json:"provenance"`
	}
	_ = json.Unmarshal([]byte(txt), &env)
	if env.Provenance.From != "2009-12-01" || env.Provenance.To != "2011-12-09" {
		t.Errorf("provenance = %+v", env.Provenance)
	}
	if env.Data["dataFrom"] != "2009-12-01" || env.Data["isPartial"] != true {
		t.Errorf("data = %v", env.Data)
	}
	if c, _ := env.Data["caveats"].(string); !strings.Contains(c, "GBP") {
		t.Errorf("caveats = %v", env.Data["caveats"])
	}
	if _, has := f.LastVars("Kpis")["filter"]; has {
		t.Error("coverage tidak boleh memakai filter")
	}
}

func TestGetSalesTrendDefaultGrain(t *testing.T) {
	cs, f := summarySession(t, map[string]string{"SalesTrend": summaryTrendAnswer(false)})
	res, txt := summaryCall(t, cs, "get_sales_trend", map[string]any{})
	if res.IsError {
		t.Fatal(txt)
	}
	if g := f.LastVars("SalesTrend")["grain"]; g != "MONTH" {
		t.Errorf("grain = %v", g)
	}
	res, _ = summaryCall(t, cs, "get_sales_trend", map[string]any{"grain": "DECADE"})
	if !res.IsError {
		t.Error("grain tak dikenal harus ditolak")
	}
}

func TestGetTopProductsLimitRejected(t *testing.T) {
	cs, f := summarySession(t, map[string]string{"TopProducts": summaryTopAnswer(false)})
	for _, l := range []int{0, 51} {
		res, txt := summaryCall(t, cs, "get_top_products", map[string]any{"limit": l})
		if !res.IsError || !strings.Contains(txt, "limit") {
			t.Errorf("limit %d: IsError=%v txt=%q", l, res.IsError, txt)
		}
	}
	if f.Calls("TopProducts") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
	res, txt := summaryCall(t, cs, "get_top_products", map[string]any{})
	if res.IsError {
		t.Fatal(txt)
	}
	if v := f.LastVars("TopProducts")["first"]; v != float64(8) {
		t.Errorf("first = %v", v)
	}
}

func TestFilterTooManyCountries(t *testing.T) {
	cs, f := summarySession(t, map[string]string{"Kpis": summaryKpisAnswer})
	cc := make([]any, 51)
	for i := range cc {
		cc[i] = "X"
	}
	res, _ := summaryCall(t, cs, "get_kpis", map[string]any{"countries": cc})
	if !res.IsError {
		t.Error("51 negara harus ditolak")
	}
	if f.Calls("Kpis") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
}

func TestSummaryToolsReadOnly(t *testing.T) {
	cs, _ := summarySession(t, map[string]string{})
	lt, err := cs.ListTools(context.Background(), nil)
	if err != nil || len(lt.Tools) != 4 {
		t.Fatalf("tools=%d err=%v", len(lt.Tools), err)
	}
	for _, tl := range lt.Tools {
		if tl.Annotations == nil || !tl.Annotations.ReadOnlyHint {
			t.Errorf("%s bukan read-only", tl.Name)
		}
	}
}
