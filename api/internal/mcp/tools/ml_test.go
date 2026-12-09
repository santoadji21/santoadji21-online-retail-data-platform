package tools

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/99designs/gqlgen/complexity"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/vektah/gqlparser/v2"
	"github.com/vektah/gqlparser/v2/ast"

	"capstone/bi-api/internal/graph"
	"capstone/bi-api/internal/mcp/mcptest"
)

func mlSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerMLTools(s, c)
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

const churnOK = `{"churnOverview":{"runId":"r1","algorithm":"gradient_boosting","asOf":"2011-12-09","horizonDays":90,
"trainUntil":"2011-03-31","testFrom":"2011-06-30","trainRows":100,"testRows":50,"baseRate":0.618,"auc":0.8,"precision":0.764,
"recall":0.849,"threshold":0.5,"scoredCustomers":5852,"bands":[
{"band":"LOW","customers":1551,"avgProbability":0.2},{"band":"MEDIUM","customers":1880,"avgProbability":0.5},{"band":"HIGH","customers":2421,"avgProbability":0.8}]}}`

const clustersOK = `{"customerClusters":{"runId":"r1","k":4,"silhouette":0.365,"asOf":"2011-12-09","clusters":[
{"cluster":0,"label":"high_value","customers":1110,"sharePct":19,"avgRecencyDays":30,"avgOrders":12,"avgRevenue":"9000.50","revenueSharePct":60},
{"cluster":1,"label":"dormant","customers":2054,"sharePct":35,"avgRecencyDays":400,"avgOrders":1,"avgRevenue":"200.00","revenueSharePct":5}]}}`

func TestChurnOverviewPassThrough(t *testing.T) {
	cs, f := mlSession(t, map[string]string{"ChurnOverview": churnOK})
	res, txt := countryCall(t, cs, "get_churn_overview", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	if f.Calls("ChurnOverview") != 1 {
		t.Fatal("API harus dipanggil sekali")
	}
	env := countryDecode(t, txt)
	d := env["data"].(map[string]any)
	if d["scoredCustomers"] != float64(5852) || d["auc"] != 0.8 || len(d["bands"].([]any)) != 3 {
		t.Fatalf("data = %v", d)
	}
	p := env["provenance"].(map[string]any)
	if p["source"] != "churnOverview" || p["partialPeriods"] != true || !strings.Contains(p["note"].(string), "bukan kepastian") {
		t.Fatalf("provenance = %v", p)
	}
	if strings.Contains(strings.ToLower(txt), "customerid") || strings.Contains(strings.ToLower(txt), "customer_id") {
		t.Fatalf("tidak boleh memuat Customer ID: %s", txt)
	}
}

func TestClustersPassThrough(t *testing.T) {
	cs, _ := mlSession(t, map[string]string{"CustomerClusters": clustersOK})
	res, txt := countryCall(t, cs, "get_customer_clusters", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	d := env["data"].(map[string]any)
	if d["k"] != float64(4) || len(d["clusters"].([]any)) != 2 || !strings.Contains(txt, `"avgRevenue":"9000.50"`) {
		t.Fatalf("data = %v", d)
	}
	p := env["provenance"].(map[string]any)
	if p["source"] != "customerClusters" || !strings.Contains(p["note"].(string), "silhouette") || !strings.Contains(p["note"].(string), "aturan") {
		t.Fatalf("provenance = %v", p)
	}
}

func TestMLNotTrainedIsSuccessWithNote(t *testing.T) {
	cs, _ := mlSession(t, map[string]string{"ChurnOverview": `{"churnOverview":null}`, "CustomerClusters": `{"customerClusters":null}`})
	for _, name := range []string{"get_churn_overview", "get_customer_clusters"} {
		res, txt := countryCall(t, cs, name, nil)
		if res.IsError {
			t.Fatalf("%s: %s", name, txt)
		}
		env := countryDecode(t, txt)
		if env["data"] != nil || !strings.Contains(env["provenance"].(map[string]any)["note"].(string), "belum") {
			t.Fatalf("%s: %s", name, txt)
		}
	}
}

func TestMLAPIErrorMapped(t *testing.T) {
	cs, _ := mlSession(t, map[string]string{"ChurnOverview": `ERR:[{"message":"boom rahasia","extensions":{"code":"INTERNAL"}}]`, "CustomerClusters": `ERR:[{"message":"boom rahasia"}]`})
	for _, name := range []string{"get_churn_overview", "get_customer_clusters"} {
		res, txt := countryCall(t, cs, name, nil)
		if !res.IsError || strings.Contains(txt, "rahasia") {
			t.Fatalf("%s: harus galat aman: %v %s", name, res.IsError, txt)
		}
	}
}

func TestMLDocumentsValidAgainstSchema(t *testing.T) {
	src, err := os.ReadFile("../../../graph/schema.graphqls")
	if err != nil {
		t.Fatal(err)
	}
	schema, gerr := gqlparser.LoadSchema(&ast.Source{Name: "schema.graphqls", Input: string(src)})
	if gerr != nil {
		t.Fatalf("skema: %v", gerr)
	}
	es := graph.NewSchema(&graph.Resolver{})
	for op, doc := range map[string]string{"ChurnOverview": churnQuery, "CustomerClusters": clustersQuery} {
		if _, errs := gqlparser.LoadQuery(schema, doc); len(errs) > 0 {
			t.Errorf("%s: %v", op, errs)
			continue
		}
		qe, errs := gqlparser.LoadQuery(es.Schema(), doc)
		if len(errs) > 0 {
			t.Errorf("%s: %v", op, errs)
			continue
		}
		got := complexity.Calculate(context.Background(), es, qe.Operations[0], map[string]any{})
		t.Logf("%s: kompleksitas %d", op, got)
		if got > 400 {
			t.Errorf("%s: kompleksitas %d > 400", op, got)
		}
	}
}
