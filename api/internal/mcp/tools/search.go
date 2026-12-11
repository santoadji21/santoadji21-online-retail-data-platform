package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"sort"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Tool `search` dan `fetch` mengikuti bentuk yang diharapkan konektor ChatGPT (developer mode / deep research):
//
//	search(query) -> {"results": [{"id", "title", "url"}]}
//	fetch(id)     -> {"id", "title", "text", "url", "metadata"}
//
// Dokumen yang dapat dicari: ringkasan KPI, segmentasi RFM, status pipeline, semua negara, dan
// produk teratas (searchMaxProducts menurut revenue, batas API topProducts). Semuanya agregat, tanpa
// Customer ID atau data baris. Isi `text` adalah JSON yang sama dengan tool khusus terkait.

// searchIndexQuery memuat bahan indeks pencarian: semua negara dan produk teratas seluruh data.
const searchIndexQuery = `query SearchIndex($first: Int) {
  countrySummary { country continent revenue orders customers }
  topProducts(first: $first) { stockCode description revenue units }
}`

// searchProductQuery: baris produk (dicari di produk teratas) dan produk yang sering dibeli bersamanya.
const searchProductQuery = `query ProductDoc($first: Int, $stockCode: String!) {
  topProducts(first: $first) { stockCode description units revenue sharePct orders customers }
  productCompanions(stockCode: $stockCode, limit: 5) { stockCode name pairOrders confidence lift }
}`

const (
	searchMaxProducts = 50 // batas atas topProducts di API
	searchMaxResults  = 10
	searchURIPrefix   = "retail-bi://"
)

// searchDoc adalah satu dokumen statis (bukan negara/produk).
type searchDoc struct {
	ID, Title, Keywords string
}

var searchStaticDocs = []searchDoc{
	{"overview:kpis", "Ringkasan KPI seluruh data (revenue, pesanan, unit, pelanggan, AOV, perubahan YoY)", "kpi revenue penjualan sales total pesanan orders pelanggan customers aov ringkasan overview"},
	{"rfm:segments", "Segmentasi pelanggan RFM (Champions, Loyal, At Risk, Lost, dst.)", "rfm segmen segment pelanggan customers champions loyal risk lost churn"},
	{"pipeline:latest", "Run pipeline terbaru: tahap bronze, silver, gold dan jumlah baris", "pipeline run etl status bronze silver gold quarantine data quality kualitas airflow"},
}

type searchResult struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	URL   string `json:"url"`
}

// SearchOutput adalah keluaran tool search (bentuk konektor ChatGPT).
type SearchOutput struct {
	Results []searchResult `json:"results"`
}

// FetchOutput adalah keluaran tool fetch (bentuk konektor ChatGPT).
type FetchOutput struct {
	ID       string            `json:"id"`
	Title    string            `json:"title"`
	Text     string            `json:"text"`
	URL      string            `json:"url"`
	Metadata map[string]string `json:"metadata,omitempty"`
}

type searchArgs struct {
	Query string `json:"query" jsonschema:"kata kunci: nama negara, kode atau nama produk, atau topik (kpi, rfm, pipeline)"`
}

type fetchArgs struct {
	ID string `json:"id" jsonschema:"id dari hasil search, mis. country:Germany, product:85123A, overview:kpis"`
}

type searchIndexPayload struct {
	CountrySummary []struct {
		Country   string `json:"country"`
		Continent string `json:"continent"`
		Revenue   string `json:"revenue"`
	} `json:"countrySummary"`
	TopProducts []struct {
		StockCode   string `json:"stockCode"`
		Description string `json:"description"`
		Revenue     string `json:"revenue"`
	} `json:"topProducts"`
}

func searchURI(id string) string {
	kind, key, _ := strings.Cut(id, ":")
	return searchURIPrefix + kind + "/" + url.PathEscape(key)
}

// searchTokens: kata kunci huruf kecil, minimal 2 karakter.
func searchTokens(q string) []string {
	var out []string
	for _, f := range strings.Fields(strings.ToLower(q)) {
		if f = strings.Trim(f, `.,;:!?"'()`); len(f) >= 2 {
			out = append(out, f)
		}
	}
	return out
}

// searchScore = jumlah token yang muncul di teks (huruf kecil).
func searchScore(tokens []string, text string) int {
	text = strings.ToLower(text)
	n := 0
	for _, t := range tokens {
		if strings.Contains(text, t) {
			n++
		}
	}
	return n
}

// searchRank menyusun hasil: urut skor turun, lalu urutan asli (statis, negara menurut revenue, produk
// menurut revenue). Query kosong -> dokumen statis ditambah negara teratas.
func searchRank(query string, idx searchIndexPayload) []searchResult {
	type cand struct {
		r     searchResult
		text  string
		order int
	}
	var cands []cand
	add := func(id, title, text string) {
		cands = append(cands, cand{searchResult{ID: id, Title: title, URL: searchURI(id)}, text, len(cands)})
	}
	for _, d := range searchStaticDocs {
		add(d.ID, d.Title, d.Title+" "+d.Keywords)
	}
	for _, c := range idx.CountrySummary {
		add("country:"+c.Country, fmt.Sprintf("Profil negara %s (%s)", c.Country, c.Continent), c.Country+" "+c.Continent+" negara country")
	}
	for _, p := range idx.TopProducts {
		add("product:"+p.StockCode, fmt.Sprintf("Produk %s: %s", p.StockCode, p.Description), p.StockCode+" "+p.Description+" produk product")
	}
	tokens := searchTokens(query)
	out := []searchResult{}
	if len(tokens) == 0 {
		for _, c := range cands {
			if len(out) == searchMaxResults {
				break
			}
			out = append(out, c.r)
		}
		return out
	}
	type scored struct {
		cand
		score int
	}
	var hits []scored
	for _, c := range cands {
		if s := searchScore(tokens, c.text); s > 0 {
			hits = append(hits, scored{c, s})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool { return hits[i].score > hits[j].score })
	for _, h := range hits {
		if len(out) == searchMaxResults {
			break
		}
		out = append(out, h.r)
	}
	return out
}

// searchOK dan fetchOK: teks JSON = keluaran terstruktur (klien tanpa structured output tetap membacanya).
func searchOK[T any](out T) (*mcp.CallToolResult, T, error) {
	b, err := json.Marshal(out)
	if err != nil {
		return searchErr[T](&apiclient.ToolError{Msg: msgGeneric})
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(b)}}}, out, nil
}

func searchErr[T any](err error) (*mcp.CallToolResult, T, error) {
	res, _, _ := ErrResult(err)
	var zero T
	return res, zero, nil
}

func searchFetchIndex(ctx context.Context, c *apiclient.Client) (searchIndexPayload, error) {
	var idx searchIndexPayload
	err := c.Do(ctx, "SearchIndex", searchIndexQuery, map[string]any{"first": searchMaxProducts}, &idx)
	return idx, err
}

// fetchDoc memuat isi dokumen untuk id; galat masukan memakai ToolError agar pesannya sampai ke agen.
func fetchDoc(ctx context.Context, c *apiclient.Client, id string) (FetchOutput, error) {
	kind, key, ok := strings.Cut(strings.TrimSpace(id), ":")
	key = strings.TrimSpace(key)
	if !ok || key == "" {
		return FetchOutput{}, &apiclient.ToolError{Msg: "Masukan tidak valid: id harus berbentuk jenis:kunci dari hasil search (mis. country:Germany)."}
	}
	id = kind + ":" + key
	out := FetchOutput{ID: id, URL: searchURI(id), Metadata: map[string]string{"currency": "GBP", "dataRange": "2009-12-01..2011-12-09", "partialPeriods": "true"}}
	var raw any
	switch kind {
	case "overview":
		if key != "kpis" {
			break
		}
		var p struct {
			Kpis json.RawMessage `json:"kpis"`
		}
		if err := c.Do(ctx, "Kpis", summaryKpisQuery, map[string]any{}, &p); err != nil {
			return out, err
		}
		out.Title, raw = searchStaticDocs[0].Title, p.Kpis
	case "rfm":
		if key != "segments" {
			break
		}
		var p struct {
			RfmSegments json.RawMessage `json:"rfmSegments"`
		}
		if err := c.Do(ctx, "RfmSegments", analyticsRfmQuery, nil, &p); err != nil {
			return out, err
		}
		out.Title, raw = searchStaticDocs[1].Title, p.RfmSegments
	case "pipeline":
		if key != "latest" {
			break
		}
		var p struct {
			PipelineRuns json.RawMessage `json:"pipelineRuns"`
		}
		if err := c.Do(ctx, "PipelineRuns", analyticsRunsQuery, map[string]any{"last": 10}, &p); err != nil {
			return out, err
		}
		out.Title, raw = searchStaticDocs[2].Title, p.PipelineRuns
	case "country":
		rows, _, err := countryFetch(ctx, c, FilterArgs{})
		if err != nil {
			return out, err
		}
		found, _ := Compare(rows, []string{key})
		if len(found) == 0 {
			return out, &apiclient.ToolError{Msg: "Negara tidak ditemukan: " + key + " (pakai search dulu)"}
		}
		canon := found[0].Country
		var p countryProfilePayload
		pf := FilterArgs{Countries: []string{canon}}
		if err := c.Do(ctx, "CountryProfile", countryProfileQuery, map[string]any{"filter": pf.gql()}, &p); err != nil {
			return out, err
		}
		out.ID, out.URL = "country:"+canon, searchURI("country:"+canon)
		out.Title = fmt.Sprintf("Profil negara %s (%s)", canon, found[0].Continent)
		raw = map[string]any{"country": canon, "continent": found[0].Continent, "kpis": p.Kpis, "monthlyTrend": p.SalesTrend, "topProducts": p.TopProducts}
	case "product":
		var p struct {
			TopProducts       []json.RawMessage `json:"topProducts"`
			ProductCompanions json.RawMessage   `json:"productCompanions"`
		}
		vars := map[string]any{"first": searchMaxProducts, "stockCode": key}
		if err := c.Do(ctx, "ProductDoc", searchProductQuery, vars, &p); err != nil {
			return out, err
		}
		for i, rm := range p.TopProducts {
			var row struct {
				StockCode   string `json:"stockCode"`
				Description string `json:"description"`
			}
			if json.Unmarshal(rm, &row) == nil && strings.EqualFold(row.StockCode, key) {
				out.ID, out.URL = "product:"+row.StockCode, searchURI("product:"+row.StockCode)
				out.Title = fmt.Sprintf("Produk %s: %s", row.StockCode, row.Description)
				raw = map[string]any{"product": rm, "revenueRank": i + 1, "boughtTogether": p.ProductCompanions}
				break
			}
		}
		if raw == nil {
			return out, &apiclient.ToolError{Msg: fmt.Sprintf("Produk %s tidak ada di %d produk teratas (search dan fetch hanya mencakup produk teratas; pakai get_top_products atau compare_periods).", key, searchMaxProducts)}
		}
	}
	if raw == nil {
		return out, &apiclient.ToolError{Msg: "Dokumen tidak dikenal: " + id + " (pakai id dari hasil search)"}
	}
	b, err := json.Marshal(raw)
	if err != nil {
		return out, &apiclient.ToolError{Msg: msgGeneric}
	}
	out.Text = string(b)
	return out, nil
}

// registerSearchTools mendaftarkan search dan fetch (dibutuhkan konektor ChatGPT / deep research).
func registerSearchTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "search",
		Description: "Cari dokumen data ritel: negara, produk teratas (50 menurut revenue), ringkasan KPI, segmentasi RFM, dan status pipeline. " +
			"Mengembalikan daftar id untuk dibaca dengan fetch. Contoh: \"Germany\", \"lantern\", \"85123A\", \"rfm\", \"pipeline\". " +
			"Hanya angka agregat, tanpa Customer ID. Uang dalam GBP; data 2009-12-01 s/d 2011-12-09 (awal dan akhir parsial).",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in searchArgs) (*mcp.CallToolResult, SearchOutput, error) {
		idx, err := searchFetchIndex(ctx, c)
		if err != nil {
			return searchErr[SearchOutput](err)
		}
		return searchOK(SearchOutput{Results: searchRank(in.Query, idx)})
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "fetch",
		Description: "Ambil isi lengkap satu dokumen dari hasil search berdasarkan id (mis. country:Germany, product:85123A, overview:kpis, rfm:segments, pipeline:latest). " +
			"text berisi JSON agregat; metadata menjelaskan mata uang dan rentang data.",
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in fetchArgs) (*mcp.CallToolResult, FetchOutput, error) {
		out, err := fetchDoc(ctx, c, in.ID)
		if err != nil {
			return searchErr[FetchOutput](err)
		}
		return searchOK(out)
	})
}
