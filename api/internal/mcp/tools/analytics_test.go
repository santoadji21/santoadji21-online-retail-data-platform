package tools

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
	"capstone/bi-api/internal/mcp/mcptest"
)

// analyticsSession menyambungkan klien in-memory ke server yang memuat tool analitik.
func analyticsSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	return analyticsSessionFor(t, c), f
}

func analyticsSessionFor(t *testing.T, c *apiclient.Client) *mcp.ClientSession {
	t.Helper()
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerAnalyticsTools(s, c)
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
	return cs
}

// analyticsCall memanggil tool dan mengembalikan seluruh teks konten digabung.
func analyticsCall(t *testing.T, cs *mcp.ClientSession, name string, args map[string]any) (*mcp.CallToolResult, string) {
	t.Helper()
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("galat protokol: %v", err)
	}
	var parts []string
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			parts = append(parts, tc.Text)
		}
	}
	return res, strings.Join(parts, "\n")
}

func TestForecastNullIsNotError(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{"YearForecast": `{"yearForecast":null}`})
	res, txt := analyticsCall(t, cs, "get_year_forecast", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	if !strings.Contains(txt, "Data belum cukup untuk prakiraan.") || !strings.Contains(txt, `"source":"yearForecast"`) {
		t.Errorf("txt = %s", txt)
	}
}

func TestForecastCarriesBasisYear(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{"YearForecast": `{"yearForecast":{"year":2011,"basisYear":2010,"projectedTotal":"1.00"}}`})
	res, txt := analyticsCall(t, cs, "get_year_forecast", nil)
	if res.IsError || !strings.Contains(txt, `"basisYear":2010`) {
		t.Errorf("txt = %s", txt)
	}
}

func TestBridgeNullIsNotError(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{"GrowthBridge": `{"growthBridge":null}`})
	res, txt := analyticsCall(t, cs, "get_growth_bridge", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	if !strings.Contains(txt, "Data belum cukup untuk jembatan pertumbuhan.") || !strings.Contains(txt, `"source":"growthBridge"`) {
		t.Errorf("txt = %s", txt)
	}
}

func TestSegmentTransitionsDefaultsToLastTwoSnapshots(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{
		"RfmSnapshots":       `{"rfmSnapshots":[{"snapshotDate":"2010-12-31"},{"snapshotDate":"2011-03-31"},{"snapshotDate":"2011-06-30"}]}`,
		"SegmentTransitions": `{"segmentTransitions":{"fromLabel":"a","toLabel":"b","segments":[],"flows":[]}}`,
	})
	res, txt := analyticsCall(t, cs, "get_segment_transitions", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("SegmentTransitions")
	if v["from"] != "2011-03-31" || v["to"] != "2011-06-30" {
		t.Errorf("vars = %v", v)
	}
}

func TestSegmentTransitionsExplicit(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{
		"SegmentTransitions": `{"segmentTransitions":{"fromLabel":"a","toLabel":"b","segments":[],"flows":[]}}`,
	})
	res, txt := analyticsCall(t, cs, "get_segment_transitions", map[string]any{"from": "2010-12-31", "to": "2011-06-30"})
	if res.IsError {
		t.Fatal(txt)
	}
	if f.Calls("RfmSnapshots") != 0 {
		t.Error("RfmSnapshots tidak perlu dipanggil")
	}
	if v := f.LastVars("SegmentTransitions"); v["from"] != "2010-12-31" || v["to"] != "2011-06-30" {
		t.Errorf("vars = %v", v)
	}
	// hanya salah satu diberikan -> galat tanpa memanggil API
	res, _ = analyticsCall(t, cs, "get_segment_transitions", map[string]any{"from": "2010-12-31"})
	if !res.IsError {
		t.Error("hanya from harus ditolak")
	}
	res, _ = analyticsCall(t, cs, "get_segment_transitions", map[string]any{"from": "bukan", "to": "2011-06-30"})
	if !res.IsError {
		t.Error("format tanggal salah harus ditolak")
	}
	if f.Calls("SegmentTransitions") != 1 {
		t.Errorf("calls = %d", f.Calls("SegmentTransitions"))
	}
}

func TestSegmentTransitionsNeedsTwoSnapshots(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{
		"RfmSnapshots": `{"rfmSnapshots":[{"snapshotDate":"2011-06-30"}]}`,
	})
	res, txt := analyticsCall(t, cs, "get_segment_transitions", nil)
	if !res.IsError || !strings.Contains(txt, "Perlu minimal dua potret RFM.") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
	if f.Calls("SegmentTransitions") != 0 {
		t.Error("SegmentTransitions tidak boleh dipanggil")
	}
}

func TestBasketPairsBounds(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{"BasketPairs": `{"basketPairs":{"appliedFrom":"2010-01-01","appliedTo":"2010-12-31","totalOrders":1,"pairs":[]},"kpis":{"isPartial":false}}`})
	for _, a := range []map[string]any{
		{"limit": 0}, {"limit": 101}, {"min_pair_orders": 0}, {"sort": "RANDOM"},
	} {
		res, txt := analyticsCall(t, cs, "get_basket_pairs", a)
		if !res.IsError {
			t.Errorf("%v harus ditolak, txt=%q", a, txt)
		}
	}
	if f.Calls("BasketPairs") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
	res, txt := analyticsCall(t, cs, "get_basket_pairs", map[string]any{})
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("BasketPairs")
	if v["sort"] != "LIFT" || v["minPairOrders"] != float64(30) || v["limit"] != float64(20) {
		t.Errorf("vars = %v", v)
	}
	if _, has := v["filter"]; has {
		t.Error("tanpa tanggal tidak boleh ada filter")
	}
	res, txt = analyticsCall(t, cs, "get_basket_pairs", map[string]any{"from": "2010-01-01", "to": "2010-06-30", "sort": "pair_orders"})
	if res.IsError {
		t.Fatal(txt)
	}
	v = f.LastVars("BasketPairs")
	f2, _ := v["filter"].(map[string]any)
	if v["sort"] != "PAIR_ORDERS" || f2["from"] != "2010-01-01" || f2["to"] != "2010-06-30" {
		t.Errorf("vars = %v", v)
	}
}

func TestProductCompanionsRequiresStockCode(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{"ProductCompanions": `{"productCompanions":[],"kpis":{"isPartial":false}}`})
	for _, a := range []map[string]any{{}, {"stock_code": "  "}, {"stock_code": "X", "limit": 0}, {"stock_code": "X", "limit": 101}} {
		res, txt := analyticsCall(t, cs, "get_product_companions", a)
		if !res.IsError {
			t.Errorf("%v harus ditolak, txt=%q", a, txt)
		}
	}
	if f.Calls("ProductCompanions") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
	res, txt := analyticsCall(t, cs, "get_product_companions", map[string]any{"stock_code": " 85123a "})
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("ProductCompanions")
	if v["stockCode"] != "85123A" || v["limit"] != float64(5) {
		t.Errorf("vars = %v", v)
	}
}

func TestPipelineRunsLastBounds(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{"PipelineRuns": `{"pipelineRuns":[]}`})
	for _, l := range []int{0, 51} {
		res, _ := analyticsCall(t, cs, "get_pipeline_runs", map[string]any{"last": l})
		if !res.IsError {
			t.Errorf("last %d harus ditolak", l)
		}
	}
	if f.Calls("PipelineRuns") != 0 {
		t.Error("API tidak boleh dipanggil")
	}
	res, txt := analyticsCall(t, cs, "get_pipeline_runs", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	if v := f.LastVars("PipelineRuns")["last"]; v != float64(10) {
		t.Errorf("last = %v", v)
	}
}

func TestDataQualityPassesRunID(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{"DataQuality": `{"dataQuality":[]}`})
	res, txt := analyticsCall(t, cs, "get_data_quality", map[string]any{"run_id": "run-1"})
	if res.IsError {
		t.Fatal(txt)
	}
	if v := f.LastVars("DataQuality")["runId"]; v != "run-1" {
		t.Errorf("runId = %v", v)
	}
	analyticsCall(t, cs, "get_data_quality", nil)
	if _, has := f.LastVars("DataQuality")["runId"]; has {
		t.Error("tanpa run_id tidak boleh ada runId")
	}
}

func TestRfmSegmentsAndProvenance(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{"RfmSegments": `{"rfmSegments":{"asOf":"2011-12-09","totalCustomers":5852,"totalRevenue":"1.00","segments":[]}}`})
	res, txt := analyticsCall(t, cs, "get_rfm_segments", nil)
	if res.IsError || !strings.Contains(txt, `"source":"rfmSegments"`) || !strings.Contains(txt, `"totalCustomers":5852`) {
		t.Errorf("txt = %s", txt)
	}
}

func TestAPIDownIsToolError(t *testing.T) {
	c, f := mcptest.FakeClient(t, map[string]string{"PipelineRuns": `{"pipelineRuns":[]}`})
	f.Close()
	cs := analyticsSessionFor(t, c)
	res, txt := analyticsCall(t, cs, "get_pipeline_runs", nil)
	if !res.IsError || !strings.Contains(txt, "API BI tidak terjangkau.") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
}

func TestAnalyticsToolsReadOnly(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{})
	lt, err := cs.ListTools(context.Background(), nil)
	if err != nil || len(lt.Tools) != 8 {
		t.Fatalf("tools=%d err=%v", len(lt.Tools), err)
	}
	for _, tl := range lt.Tools {
		if tl.Annotations == nil || !tl.Annotations.ReadOnlyHint {
			t.Errorf("%s bukan read-only", tl.Name)
		}
	}
}

// analyticsStructured mengambil structuredContent hasil tool sebagai envelope generik.
func analyticsStructured(t *testing.T, res *mcp.CallToolResult) (data any, prov map[string]any) {
	t.Helper()
	m, ok := res.StructuredContent.(map[string]any)
	if !ok {
		b, _ := json.Marshal(res.StructuredContent)
		t.Fatalf("structuredContent bukan objek: %s", b)
	}
	prov, _ = m["provenance"].(map[string]any)
	return m["data"], prov
}

func TestNullResultsCarryNoteInStructuredContent(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{
		"YearForecast": `{"yearForecast":null}`,
		"GrowthBridge": `{"growthBridge":null}`,
	})
	for tool, want := range map[string]string{
		"get_year_forecast": "Data belum cukup untuk prakiraan.",
		"get_growth_bridge": "Data belum cukup untuk jembatan pertumbuhan.",
	} {
		res, txt := analyticsCall(t, cs, tool, nil)
		if res.IsError {
			t.Fatalf("%s: %s", tool, txt)
		}
		data, prov := analyticsStructured(t, res)
		if data != nil {
			t.Errorf("%s: data = %v", tool, data)
		}
		if prov["note"] != want {
			t.Errorf("%s: note = %v", tool, prov["note"])
		}
		if prov["partialPeriods"] != false {
			t.Errorf("%s: partialPeriods = %v", tool, prov["partialPeriods"])
		}
		if len(res.Content) != 1 {
			t.Errorf("%s: blok teks = %d", tool, len(res.Content))
		}
	}
}

func TestForecastBridgePartialWhenData(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{
		"YearForecast": `{"yearForecast":{"year":2011,"basisYear":2010}}`,
		"GrowthBridge": `{"growthBridge":{"yearFrom":2010,"yearTo":2011}}`,
	})
	for _, tool := range []string{"get_year_forecast", "get_growth_bridge"} {
		res, txt := analyticsCall(t, cs, tool, nil)
		if res.IsError {
			t.Fatal(txt)
		}
		_, prov := analyticsStructured(t, res)
		if prov["partialPeriods"] != true || prov["note"] != nil {
			t.Errorf("%s: prov = %v", tool, prov)
		}
	}
}

func TestBasketProvenanceAppliedWindowAndPartial(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{"BasketPairs": `{"basketPairs":{"appliedFrom":"2010-01-04","appliedTo":"2010-07-04","totalOrders":1,"pairs":[]},"kpis":{"isPartial":true}}`})
	res, txt := analyticsCall(t, cs, "get_basket_pairs", map[string]any{"from": "2010-01-01", "to": "2010-06-30"})
	if res.IsError {
		t.Fatal(txt)
	}
	_, prov := analyticsStructured(t, res)
	if prov["from"] != "2010-01-04" || prov["to"] != "2010-07-04" || prov["partialPeriods"] != true {
		t.Errorf("prov = %v", prov)
	}
	flt, _ := f.LastVars("BasketPairs")["filter"].(map[string]any)
	if flt["from"] != "2010-01-01" || flt["to"] != "2010-06-30" || len(flt) != 2 {
		t.Errorf("filter = %v", flt)
	}
}

func TestCompanionsPartialFromKpis(t *testing.T) {
	for _, partial := range []bool{true, false} {
		ans := `{"productCompanions":[],"kpis":{"isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`
		if partial {
			ans = `{"productCompanions":[],"kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`
		}
		cs, _ := analyticsSession(t, map[string]string{"ProductCompanions": ans})
		res, txt := analyticsCall(t, cs, "get_product_companions", map[string]any{"stock_code": "X", "from": "2010-01-01", "to": "2010-02-01"})
		if res.IsError {
			t.Fatal(txt)
		}
		_, prov := analyticsStructured(t, res)
		if prov["partialPeriods"] != partial || prov["from"] != "2010-01-01" || prov["to"] != "2010-02-01" {
			t.Errorf("partial=%v prov=%v", partial, prov)
		}
		// Tanpa filter: jendela = batas data dari kpis.
		res, txt = analyticsCall(t, cs, "get_product_companions", map[string]any{"stock_code": "X"})
		if res.IsError {
			t.Fatal(txt)
		}
		_, prov = analyticsStructured(t, res)
		if prov["partialPeriods"] != partial || prov["from"] != "2009-12-01" || prov["to"] != "2011-12-09" {
			t.Errorf("tanpa filter partial=%v prov=%v", partial, prov)
		}
	}
}

func TestStaticToolsNotPartial(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{
		"RfmSegments":  `{"rfmSegments":{"asOf":"2011-12-09","totalCustomers":1,"totalRevenue":"1","segments":[]}}`,
		"PipelineRuns": `{"pipelineRuns":[]}`,
		"DataQuality":  `{"dataQuality":[]}`,
	})
	for _, tool := range []string{"get_rfm_segments", "get_pipeline_runs", "get_data_quality"} {
		res, txt := analyticsCall(t, cs, tool, nil)
		if res.IsError {
			t.Fatal(txt)
		}
		if _, prov := analyticsStructured(t, res); prov["partialPeriods"] != false {
			t.Errorf("%s: prov = %v", tool, prov)
		}
	}
}

func TestSegmentTransitionsDefaultsWithExactlyTwoSnapshots(t *testing.T) {
	cs, f := analyticsSession(t, map[string]string{
		"RfmSnapshots":       `{"rfmSnapshots":[{"snapshotDate":"2011-03-31"},{"snapshotDate":"2011-06-30"}]}`,
		"SegmentTransitions": `{"segmentTransitions":{"fromLabel":"a","toLabel":"b","segments":[],"flows":[]}}`,
	})
	res, txt := analyticsCall(t, cs, "get_segment_transitions", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("SegmentTransitions")
	if v["from"] != "2011-03-31" || v["to"] != "2011-06-30" {
		t.Errorf("vars = %v", v)
	}
}

func TestSegmentTransitionsUnknownDateHintsCoverage(t *testing.T) {
	cs, _ := analyticsSession(t, map[string]string{
		"SegmentTransitions": `ERR:[{"message":"tanggal potret tidak ada","extensions":{"code":"BAD_USER_INPUT"}}]`,
	})
	res, txt := analyticsCall(t, cs, "get_segment_transitions", map[string]any{"from": "2011-01-01", "to": "2011-06-30"})
	if !res.IsError || !strings.Contains(txt, "get_data_coverage") || !strings.Contains(txt, "rfmSnapshots") || !strings.Contains(txt, "tanggal potret tidak ada") {
		t.Errorf("IsError=%v txt=%q", res.IsError, txt)
	}
}
