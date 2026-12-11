package mcp

import (
	"context"
	"sort"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

// serverSession menyambungkan klien in-memory ke server rakitan penuh.
func serverSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := NewServer(c)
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

func TestToolsListHas25ReadOnly(t *testing.T) {
	cs, _ := serverSession(t, nil)
	res, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	want := strings.Split("get_data_coverage,get_kpis,get_sales_trend,get_top_products,list_countries,get_top_countries,get_country_profile,compare_countries,get_continent_breakdown,get_rfm_segments,get_segment_transitions,get_basket_pairs,get_product_companions,get_growth_bridge,get_year_forecast,get_pipeline_runs,get_data_quality,get_new_customers,compare_periods,get_country_retention,get_rejects_by_reason,get_churn_overview,get_customer_clusters,search,fetch", ",")
	var got []string
	for _, tl := range res.Tools {
		got = append(got, tl.Name)
		if tl.Annotations == nil || !tl.Annotations.ReadOnlyHint {
			t.Errorf("%s: ReadOnlyHint harus true", tl.Name)
		}
		if strings.TrimSpace(tl.Description) == "" {
			t.Errorf("%s: deskripsi kosong", tl.Name)
		}
	}
	sort.Strings(got)
	sort.Strings(want)
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("daftar tool tidak cocok:\n got %v\nwant %v", got, want)
	}
}

func TestSchemaRejectsOutOfRange(t *testing.T) {
	cs, f := serverSession(t, nil)
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{
		Name: "get_top_countries", Arguments: map[string]any{"limit": 999},
	})
	if err != nil {
		t.Fatalf("harus hasil IsError, bukan galat protokol: %v", err)
	}
	if res == nil || !res.IsError || len(res.Content) == 0 {
		t.Fatalf("limit 999 harus ditolak sebagai IsError: %+v", res)
	}
	if tc, ok := res.Content[0].(*mcp.TextContent); !ok || !strings.Contains(tc.Text, "limit") {
		t.Fatalf("pesan harus menyebut limit: %+v", res.Content[0])
	}
	if n := f.Calls("CountrySummary"); n != 0 {
		t.Fatalf("API tidak boleh dipanggil, dipanggil %d kali", n)
	}
}

func TestGlossaryResource(t *testing.T) {
	cs, _ := serverSession(t, nil)
	res, err := cs.ReadResource(context.Background(), &mcp.ReadResourceParams{URI: "glossary://caveats"})
	if err != nil {
		t.Fatal(err)
	}
	if len(res.Contents) != 1 || res.Contents[0].MIMEType != "text/markdown" {
		t.Fatalf("isi/MIME tak sesuai: %+v", res.Contents)
	}
	for _, w := range []string{"GBP", "2011-12-09", "satu tahun basis"} {
		if !strings.Contains(res.Contents[0].Text, w) {
			t.Errorf("glosarium tanpa %q", w)
		}
	}
}

func TestPromptsListed(t *testing.T) {
	cs, _ := serverSession(t, nil)
	res, err := cs.ListPrompts(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]bool{}
	for _, p := range res.Prompts {
		names[p.Name] = true
	}
	if !names["review_country"] || !names["explain_latest_dq_run"] || len(names) != 2 {
		t.Fatalf("prompt tak sesuai: %v", names)
	}
}

func TestPromptContent(t *testing.T) {
	cs, _ := serverSession(t, nil)
	ctx := context.Background()
	r, err := cs.GetPrompt(ctx, &mcp.GetPromptParams{Name: "review_country", Arguments: map[string]string{"country": "Germany"}})
	if err != nil {
		t.Fatal(err)
	}
	txt := r.Messages[0].Content.(*mcp.TextContent).Text
	for _, w := range []string{"Germany", "get_country_profile", "get_data_coverage", "GBP"} {
		if !strings.Contains(txt, w) {
			t.Errorf("review_country tanpa %q", w)
		}
	}
	r, err = cs.GetPrompt(ctx, &mcp.GetPromptParams{Name: "explain_latest_dq_run"})
	if err != nil {
		t.Fatal(err)
	}
	txt = r.Messages[0].Content.(*mcp.TextContent).Text
	for _, w := range []string{"get_pipeline_runs", "get_data_quality"} {
		if !strings.Contains(txt, w) {
			t.Errorf("explain_latest_dq_run tanpa %q", w)
		}
	}
}

func TestReviewCountryRequiresArgument(t *testing.T) {
	cs, _ := serverSession(t, nil)
	if _, err := cs.GetPrompt(context.Background(), &mcp.GetPromptParams{Name: "review_country"}); err == nil {
		t.Fatal("tanpa argumen country harus galat")
	}
}
