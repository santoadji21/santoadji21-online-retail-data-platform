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

// Dokumen tugas P6a: TopProducts (diperluas dengan sort dan kolom baru) dan ProductComparison.
// Validasi skema nyata + kompleksitas dipatok (<= 400), dengan aturan biaya API yang sama.
func TestPeriodsDocumentsValidAgainstSchema(t *testing.T) {
	src, err := os.ReadFile("../../../graph/schema.graphqls")
	if err != nil {
		t.Fatal(err)
	}
	schema, gerr := gqlparser.LoadSchema(&ast.Source{Name: "schema.graphqls", Input: string(src)})
	if gerr != nil {
		t.Fatalf("skema: %v", gerr)
	}
	es := graph.NewSchema(&graph.Resolver{})
	win := func(from, to string) map[string]any { return map[string]any{"from": from, "to": to} }
	cases := map[string]documentCase{
		// topProducts 50 + 10 skalar; kpis 50 + 3.
		"TopProducts": {summaryTopQuery, map[string]any{"filter": documentFilter, "first": 50, "excludeServiceCodes": true, "sort": "CUSTOMERS"}, 113},
		// productComparison 100 (2 x pemindaian mahal) + 11 skalar.
		"ProductComparison": {periodsProductQuery, map[string]any{"a": win("2010-01-01", "2010-06-30"), "b": win("2011-01-01", "2011-06-30"), "first": 100, "sort": "RANK_CHANGE", "excludeServiceCodes": true}, 111},
		// dua kpis beralias, masing-masing 50 + 1.
		"PeriodsPartial": {periodsPartialQuery, map[string]any{"a": win("2010-01-01", "2010-06-30"), "b": win("2011-01-01", "2011-06-30")}, 102},
	}
	for op, dc := range cases {
		qd, errs := gqlparser.LoadQuery(schema, dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid: %v", op, errs)
			continue
		}
		if len(qd.Operations) != 1 || qd.Operations[0].Name != op {
			t.Errorf("%s: operationName dokumen tidak cocok", op)
			continue
		}
		qe, errs := gqlparser.LoadQuery(es.Schema(), dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid pada skema eksekusi: %v", op, errs)
			continue
		}
		got := complexity.Calculate(context.Background(), es, qe.Operations[0], dc.vars)
		if got != dc.cost || got > 400 {
			t.Errorf("%s: kompleksitas %d, ingin %d (maks 400)", op, got, dc.cost)
		}
	}
}
