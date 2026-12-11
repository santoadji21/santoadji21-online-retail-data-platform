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

// documentCase: satu dokumen GraphQL yang dikirim tool, variabel contoh yang realistis
// (dipakai agar argumen dapat dikoersi; bila gagal gqlgen jatuh ke biaya bawaan), dan
// kompleksitas yang diharapkan menurut aturan biaya API (graph.NewSchema).
type documentCase struct {
	doc  string
	vars map[string]any
	cost int
}

var documentFilter = map[string]any{"from": "2011-01-01", "to": "2011-06-30", "countries": []any{"Germany"}}

// allDocuments: kunci = operationName yang dikirim client.Do. Konstanta tidak disalin.
func allDocuments() map[string]documentCase {
	f := map[string]any{"filter": documentFilter}
	return map[string]documentCase{
		// kpis 50 + 8 skalar + yoy (1 + 4).
		"Kpis": {summaryKpisQuery, f, 63},
		// salesTrend 50 + 10; kpis 50 + 3.
		"SalesTrend": {summaryTrendQuery, map[string]any{"filter": documentFilter, "grain": "MONTH", "compareLastYear": true}, 113},
		// topProducts 50 + 10; kpis 50 + 3.
		"TopProducts": {summaryTopQuery, map[string]any{"filter": documentFilter, "first": 50, "excludeServiceCodes": true}, 113},
		// countrySummary 50 + 7; kpis 50 + 3.
		"CountrySummary": {countrySummaryQuery, f, 110},
		// kpis 63; salesTrend 60; topProducts 55.
		"CountryProfile": {countryProfileQuery, f, 178},
		// rfmSegments 50 + 3 + segments (1 + 5).
		"RfmSegments": {analyticsRfmQuery, nil, 59},
		// rfmSnapshots 10 + 3.
		"RfmSnapshots": {analyticsSnapshotsQuery, nil, 13},
		// segmentTransitions 50 + 3 + flows (1 + 3).
		"SegmentTransitions": {analyticsTransitionsQuery, map[string]any{"from": "2011-03-31", "to": "2011-06-30"}, 57},
		// basketPairs 50 + 3 + pairs (1 + 9); kpis 50 + 1.
		"BasketPairs": {analyticsBasketQuery, map[string]any{"filter": documentFilter, "sort": "LIFT", "minPairOrders": 30, "limit": 100}, 114},
		// productCompanions 50 + 5; kpis 50 + 3.
		"ProductCompanions": {analyticsCompanionsQuery, map[string]any{"stockCode": "85123A", "filter": documentFilter, "limit": 100}, 108},
		// growthBridge 50 + 5 + effects (1 + 3).
		"GrowthBridge": {analyticsBridgeQuery, nil, 59},
		// yearForecast 50 + 9 + points (1 + 6).
		"YearForecast": {analyticsForecastQuery, nil, 66},
		// pipelineRuns 10 + 8.
		"PipelineRuns": {analyticsRunsQuery, map[string]any{"last": 50}, 18},
		// dataQuality 10 + 5.
		"DataQuality": {analyticsDQQuery, map[string]any{"runId": "run-x"}, 15},
		// search: countrySummary 50 + 5; topProducts 50 + 4.
		"SearchIndex": {searchIndexQuery, map[string]any{"first": 50}, 109},
		// fetch produk: topProducts 50 + 7; productCompanions 50 + 5.
		"ProductDoc": {searchProductQuery, map[string]any{"first": 50, "stockCode": "85123A"}, 112},
	}
}

// Setiap dokumen tool harus valid terhadap skema nyata, operationName-nya sama dengan kunci,
// dan biayanya (aturan biaya API yang sama) di bawah MaxComplexity 400.
func TestDocumentsValidAgainstSchema(t *testing.T) {
	src, err := os.ReadFile("../../../graph/schema.graphqls")
	if err != nil {
		t.Fatal(err)
	}
	schema, gerr := gqlparser.LoadSchema(&ast.Source{Name: "schema.graphqls", Input: string(src)})
	if gerr != nil {
		t.Fatalf("skema: %v", gerr)
	}
	es := graph.NewSchema(&graph.Resolver{})
	const maxComplexity = 400
	docs := allDocuments()
	if len(docs) != 16 {
		t.Fatalf("harus 16 dokumen, dapat %d", len(docs))
	}
	for op, dc := range docs {
		qd, errs := gqlparser.LoadQuery(schema, dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid: %v", op, errs)
			continue
		}
		if len(qd.Operations) != 1 || qd.Operations[0].Name != op {
			t.Errorf("%s: operationName dokumen tidak cocok", op)
			continue
		}
		// Biaya dihitung atas skema eksekusi API (validasi ulang supaya definisi field terikat ke skema itu).
		qe, errs := gqlparser.LoadQuery(es.Schema(), dc.doc)
		if len(errs) > 0 {
			t.Errorf("%s: tidak valid pada skema eksekusi: %v", op, errs)
			continue
		}
		got := complexity.Calculate(context.Background(), es, qe.Operations[0], dc.vars)
		if got != dc.cost || got > maxComplexity {
			t.Errorf("%s: kompleksitas %d, ingin %d (maks %d)", op, got, dc.cost, maxComplexity)
		}
	}
}
