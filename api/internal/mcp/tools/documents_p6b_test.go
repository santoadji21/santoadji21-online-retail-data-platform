package tools

import (
	"context"
	"os"
	"testing"

	"github.com/99designs/gqlgen/complexity"
	"github.com/vektah/gqlparser/v2"
	"github.com/vektah/gqlparser/v2/ast"

	"capstone/bi-api/internal/graph"
)

// Dokumen tugas P6b divalidasi terhadap skema nyata dan kompleksitasnya dipatok (<= 400).
func TestP6bDocumentsValidAgainstSchema(t *testing.T) {
	src, err := os.ReadFile("../../../graph/schema.graphqls")
	if err != nil {
		t.Fatal(err)
	}
	schema, gerr := gqlparser.LoadSchema(&ast.Source{Name: "schema.graphqls", Input: string(src)})
	if gerr != nil {
		t.Fatalf("skema: %v", gerr)
	}
	es := graph.NewSchema(&graph.Resolver{})
	cases := map[string]documentCase{
		"NewCustomers":     {acqQuery, map[string]any{"filter": documentFilter, "grain": "QUARTER"}, 107},
		"CountryRetention": {retentionQuery, map[string]any{}, 59},
		"RejectReasons":    {rejectsQuery, map[string]any{"runId": "r1"}, 21},
	}
	for op, dc := range cases {
		qd, errs := gqlparser.LoadQuery(schema, dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid: %v", op, errs)
			continue
		}
		if len(qd.Operations) != 1 || qd.Operations[0].Name != op {
			t.Errorf("%s: operationName tidak cocok", op)
			continue
		}
		qe, errs := gqlparser.LoadQuery(es.Schema(), dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid pada skema eksekusi: %v", op, errs)
			continue
		}
		got := complexity.Calculate(context.Background(), es, qe.Operations[0], dc.vars)
		t.Logf("%s: kompleksitas %d", op, got)
		if got != dc.cost || got > 400 {
			t.Errorf("%s: kompleksitas %d, ingin %d (maks 400)", op, got, dc.cost)
		}
	}
}
