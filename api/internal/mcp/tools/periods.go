package tools

import (
	"context"
	"sort"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan operasi productComparison di API (jendela A vs B, seluruh produk).
const periodsProductQuery = `query ProductComparison($a: SalesFilter!, $b: SalesFilter!, $first: Int, $sort: ComparisonSort, $excludeServiceCodes: Boolean) {
  productComparison(a: $a, b: $b, first: $first, sort: $sort, excludeServiceCodes: $excludeServiceCodes) {
    stockCode description revenueA revenueB diff pctChange unitsA unitsB rankA rankB rankChange
  }
}`

// Bendera parsial entity=product: isPartial jendela A dan B dalam satu dokumen ringan (hanya tanggal).
const periodsPartialQuery = `query PeriodsPartial($a: SalesFilter, $b: SalesFilter) {
  a: kpis(filter: $a) { isPartial }
  b: kpis(filter: $b) { isPartial }
}`

type periodsPartialPayload struct {
	A *struct {
		IsPartial bool `json:"isPartial"`
	} `json:"a"`
	B *struct {
		IsPartial bool `json:"isPartial"`
	} `json:"b"`
}

const (
	periodsDefaultLimit = 20
	periodsDefaultSort  = "diff"
	periodsDateLayout   = "2006-01-02"
)

const periodsNotes = " Catatan: diff, pct, rank_change diurutkan menurut nilai mutlak; rankChange positif = naik peringkat (rankA - rankB); " +
	"produk atau negara yang hanya ada di satu jendela bernilai 0 di jendela lain dengan peringkat null, dan pctChange null bila revenueA = 0. " +
	"Peringkat dihitung atas semua entitas pada jendela itu, bukan hanya baris yang dikembalikan. Uang dalam GBP (£). Data 2009-12-01 s/d 2011-12-09."

type periodsArgs struct {
	Entity  string `json:"entity" jsonschema:"product atau country"`
	AFrom   string `json:"a_from" jsonschema:"awal jendela A, YYYY-MM-DD"`
	ATo     string `json:"a_to" jsonschema:"akhir jendela A, YYYY-MM-DD"`
	BFrom   string `json:"b_from" jsonschema:"awal jendela B, YYYY-MM-DD"`
	BTo     string `json:"b_to" jsonschema:"akhir jendela B, YYYY-MM-DD"`
	Country string `json:"country,omitempty" jsonschema:"menyaring produk ke satu negara (hanya untuk entity=product)"`
	Sort    string `json:"sort,omitempty" jsonschema:"diff, pct, revenue_b, atau rank_change (bawaan diff)"`
	Limit   *int   `json:"limit,omitempty" jsonschema:"jumlah baris 1 sampai 100 (bawaan 20)"`
}

// periodsRow adalah satu baris hasil; pctChange null bila revenueA = 0.
type periodsRow struct {
	Key        string   `json:"key"`
	Name       string   `json:"name"`
	RevenueA   string   `json:"revenueA"`
	RevenueB   string   `json:"revenueB"`
	Diff       string   `json:"diff"`
	PctChange  *float64 `json:"pctChange"`
	RankA      *int     `json:"rankA"`
	RankB      *int     `json:"rankB"`
	RankChange *int     `json:"rankChange"`
}

type periodsWindow struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type periodsProductPayload struct {
	ProductComparison []struct {
		StockCode   string   `json:"stockCode"`
		Description string   `json:"description"`
		RevenueA    string   `json:"revenueA"`
		RevenueB    string   `json:"revenueB"`
		Diff        string   `json:"diff"`
		PctChange   *float64 `json:"pctChange"`
		RankA       *int     `json:"rankA"`
		RankB       *int     `json:"rankB"`
		RankChange  *int     `json:"rankChange"`
	} `json:"productComparison"`
}

// periodsSortEnum memetakan sort tool ke enum ComparisonSort API.
var periodsSortEnum = map[string]string{"diff": "DIFF", "pct": "PCT", "revenue_b": "REVENUE_B", "rank_change": "RANK_CHANGE"}

func periodsBad(msg string) error { return &apiclient.ToolError{Msg: "Masukan tidak valid: " + msg} }

// periodsValidDate mengurai satu tanggal wajib YYYY-MM-DD.
func periodsValidDate(name, v string) error {
	if _, err := time.Parse(periodsDateLayout, v); err != nil {
		return periodsBad(name + " wajib berformat YYYY-MM-DD.")
	}
	return nil
}

// periodsValidate memeriksa seluruh masukan sebelum API dipanggil; mengembalikan entity, sort, limit ternormalisasi.
func periodsValidate(in periodsArgs) (entity, sortBy string, limit int, err error) {
	entity = strings.ToLower(strings.TrimSpace(in.Entity))
	if entity != "product" && entity != "country" {
		return "", "", 0, periodsBad("entity harus product atau country.")
	}
	for _, d := range []struct{ n, v string }{{"a_from", in.AFrom}, {"a_to", in.ATo}, {"b_from", in.BFrom}, {"b_to", in.BTo}} {
		if err := periodsValidDate(d.n, d.v); err != nil {
			return "", "", 0, err
		}
	}
	// Format sama (YYYY-MM-DD terurai ketat), jadi urutan leksikal = urutan kalender.
	if in.AFrom > in.ATo {
		return "", "", 0, periodsBad("a_from tidak boleh sesudah a_to.")
	}
	if in.BFrom > in.BTo {
		return "", "", 0, periodsBad("b_from tidak boleh sesudah b_to.")
	}
	sortBy = strings.ToLower(strings.TrimSpace(in.Sort))
	if sortBy == "" {
		sortBy = periodsDefaultSort
	}
	if _, ok := periodsSortEnum[sortBy]; !ok {
		return "", "", 0, periodsBad("sort harus diff, pct, revenue_b, atau rank_change.")
	}
	limit = periodsDefaultLimit
	if in.Limit != nil {
		limit = *in.Limit
	}
	if limit < 1 || limit > periodsMaxLimit {
		return "", "", 0, periodsBad("limit harus antara 1 dan 100.")
	}
	if strings.TrimSpace(in.Country) != "" && entity == "country" {
		return "", "", 0, periodsBad("country hanya untuk entity=product; entity=country membandingkan semua negara.")
	}
	return entity, sortBy, limit, nil
}

func periodsMin(a, b string) string {
	if a < b {
		return a
	}
	return b
}

func periodsMax(a, b string) string {
	if a > b {
		return a
	}
	return b
}

// periodsCountryRows menjalankan perbandingan negara: dua CountrySummary (jendela A dan B, hanya
// rentang tanggal), lalu ComparePeriodsCountry. partial = isPartial jendela A atau B.
func periodsCountryRows(ctx context.Context, c *apiclient.Client, in periodsArgs, sortBy string, limit int) ([]periodsRow, bool, []string, error) {
	rowsA, headA, err := countryFetch(ctx, c, FilterArgs{From: in.AFrom, To: in.ATo})
	if err != nil {
		return nil, false, nil, err
	}
	rowsB, headB, err := countryFetch(ctx, c, FilterArgs{From: in.BFrom, To: in.BTo})
	if err != nil {
		return nil, false, nil, err
	}
	deltas, err := ComparePeriodsCountry(rowsA, rowsB, sortBy, limit)
	if err != nil {
		return nil, false, nil, err
	}
	rows := make([]periodsRow, len(deltas))
	shown := map[string]bool{}
	for i, d := range deltas {
		rows[i] = periodsRow{Key: d.Key, Name: d.Name, RevenueA: d.RevenueA, RevenueB: d.RevenueB, Diff: d.Diff,
			PctChange: d.PctChange, RankA: d.RankA, RankB: d.RankB, RankChange: d.RankChange}
		shown[d.Key] = true
	}
	// Data tipis: < 10 pelanggan di jendela A atau B, di antara negara yang ditampilkan.
	thinSet := map[string]bool{}
	for _, n := range append(ThinNames(rowsA), ThinNames(rowsB)...) {
		if shown[n] {
			thinSet[n] = true
		}
	}
	thin := make([]string, 0, len(thinSet))
	for n := range thinSet {
		thin = append(thin, n)
	}
	sort.Strings(thin)
	return rows, headA.IsPartial || headB.IsPartial, thin, nil
}

// periodsProductRows memanggil productComparison (API mengurutkan dan memotong), lalu PeriodsPartial
// agar partialPeriods = isPartial(A) atau isPartial(B), sama dengan entity=country.
func periodsProductRows(ctx context.Context, c *apiclient.Client, in periodsArgs, sortBy string, limit int) ([]periodsRow, bool, error) {
	fa := FilterArgs{From: in.AFrom, To: in.ATo}
	fb := FilterArgs{From: in.BFrom, To: in.BTo}
	if cn := strings.TrimSpace(in.Country); cn != "" {
		fa.Countries, fb.Countries = []string{cn}, []string{cn}
	}
	vars := map[string]any{"a": fa.gql(), "b": fb.gql(), "first": limit, "sort": periodsSortEnum[sortBy], "excludeServiceCodes": true}
	var out periodsProductPayload
	if err := c.Do(ctx, "ProductComparison", periodsProductQuery, vars, &out); err != nil {
		return nil, false, err
	}
	rows := make([]periodsRow, len(out.ProductComparison))
	for i, p := range out.ProductComparison {
		rows[i] = periodsRow{Key: p.StockCode, Name: p.Description, RevenueA: p.RevenueA, RevenueB: p.RevenueB, Diff: p.Diff,
			PctChange: p.PctChange, RankA: p.RankA, RankB: p.RankB, RankChange: p.RankChange}
	}
	// productComparison tidak mengembalikan kpis; isPartial tidak bergantung pada negara, jadi cukup tanggal.
	pv := map[string]any{
		"a": FilterArgs{From: in.AFrom, To: in.ATo}.gql(),
		"b": FilterArgs{From: in.BFrom, To: in.BTo}.gql(),
	}
	var pp periodsPartialPayload
	if err := c.Do(ctx, "PeriodsPartial", periodsPartialQuery, pv, &pp); err != nil {
		return nil, false, err
	}
	// Gagal membaca isPartial tidak boleh diam-diam menjadi false (batas data).
	if pp.A == nil || pp.B == nil {
		return nil, false, &apiclient.ToolError{Msg: msgGeneric}
	}
	return rows, pp.A.IsPartial || pp.B.IsPartial, nil
}

// registerPeriodsTools mendaftarkan tool perbandingan periode.
func registerPeriodsTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "compare_periods",
		Description: "Bandingkan dua jendela tanggal (A lalu B) per produk atau per negara: revenue A dan B, selisih (diff = B - A), persen perubahan, peringkat A/B, dan perubahan peringkat. " +
			"entity=product memakai productComparison atas seluruh produk (country opsional menyaring ke satu negara); entity=country membandingkan semua negara dan tidak menerima country. " +
			"sort: diff (bawaan), pct, revenue_b, atau rank_change; limit 1 sampai 100 (bawaan 20). Keempat tanggal wajib YYYY-MM-DD. " +
			"Contoh: \"Produk apa yang paling naik antara 2010-Q4 dan 2011-Q4?\", \"Negara mana yang paling turun peringkatnya?\"." + periodsNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in periodsArgs) (*mcp.CallToolResult, Envelope, error) {
		entity, sortBy, limit, err := periodsValidate(in)
		if err != nil {
			return ErrResult(err)
		}
		var (
			rows    []periodsRow
			partial bool
			thin    []string
			source  string
		)
		if entity == "country" {
			rows, partial, thin, err = periodsCountryRows(ctx, c, in, sortBy, limit)
			source = "countrySummary"
		} else {
			rows, partial, err = periodsProductRows(ctx, c, in, sortBy, limit)
			source = "productComparison"
		}
		if err != nil {
			return ErrResult(err)
		}
		prov := Provenance{
			From: periodsMin(in.AFrom, in.BFrom), To: periodsMax(in.ATo, in.BTo), Currency: "GBP",
			PartialPeriods: partial, ThinCountries: thin, Source: source,
		}
		return OkResult(map[string]any{
			"entity":  entity,
			"windowA": periodsWindow{From: in.AFrom, To: in.ATo},
			"windowB": periodsWindow{From: in.BFrom, To: in.BTo},
			"rows":    rows,
		}, prov)
	})
}
