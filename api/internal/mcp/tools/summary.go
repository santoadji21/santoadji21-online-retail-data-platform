package tools

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan pilihan field web/src/graphql/*.graphql.
const summaryKpisQuery = `query Kpis($filter: SalesFilter) {
  kpis(filter: $filter) {
    revenue orders units customers avgOrderValue dataFrom dataTo isPartial
    yoy { revenuePct ordersPct customersPct avgOrderValuePct }
  }
}`

const summaryTrendQuery = `query SalesTrend($filter: SalesFilter, $grain: TimeGrain!, $compareLastYear: Boolean = false) {
  salesTrend(filter: $filter, grain: $grain, compareLastYear: $compareLastYear) {
    period periodStart periodEnd revenue orders units customers lastYearRevenue yoyPct isPartial
  }
  kpis(filter: $filter) { isPartial dataFrom dataTo }
}`

const summaryTopQuery = `query TopProducts($filter: SalesFilter, $first: Int, $excludeServiceCodes: Boolean, $sort: ProductSort) {
  topProducts(filter: $filter, first: $first, excludeServiceCodes: $excludeServiceCodes, sort: $sort) {
    stockCode description units revenue sharePct orders customers maxOrderUnits maxOrderUnitsSharePct bulkDriven
  }
  kpis(filter: $filter) { isPartial dataFrom dataTo }
}`

const (
	summaryDefaultGrain = "MONTH"
	summaryDefaultLimit = 8
	summaryMaxLimit     = 50
	summaryDefaultSort  = "revenue"
)

// summaryCaveats adalah catatan tetap tentang batas data.
const summaryCaveats = "Semua uang dalam GBP (£). Data hanya 2009-12-01 s/d 2011-12-09; periode di tepi rentang bersifat parsial. " +
	"Prakiraan hanya memakai satu tahun basis, jadi bukan janji."

const summaryBounds = " Tanpa from/to berarti seluruh data. Batas data: 2009-12-01 s/d 2011-12-09 (partialPeriods=true bila jendela menyentuh periode parsial), uang dalam GBP."

// summaryKpisPayload mempertahankan angka persis (revenue tetap string) lewat RawMessage.
type summaryKpisPayload struct {
	Kpis json.RawMessage `json:"kpis"`
}

type summaryKpisHead struct {
	DataFrom  string `json:"dataFrom"`
	DataTo    string `json:"dataTo"`
	IsPartial bool   `json:"isPartial"`
}

type summaryCoverageArgs struct{}

type summaryTrendArgs struct {
	FilterArgs
	Grain string `json:"grain,omitempty" jsonschema:"MONTH, QUARTER, YEAR, atau WEEK_RETAIL (bawaan MONTH)"`
}

type summaryTopArgs struct {
	FilterArgs
	Limit *int   `json:"limit,omitempty" jsonschema:"jumlah produk 1 sampai 50 (bawaan 8)"`
	Sort  string `json:"sort,omitempty" jsonschema:"revenue, units, orders, atau customers (bawaan revenue)"`
}

func summaryFilterVars(f FilterArgs) map[string]any {
	vars := map[string]any{}
	if g := f.gql(); len(g) > 0 {
		vars["filter"] = g
	}
	return vars
}

// summaryProv mengisi jendela jawaban: filter bila ada, selain itu batas data dari kpis.
func summaryProv(f FilterArgs, head summaryKpisHead, source string, partial bool) Provenance {
	from, to := f.From, f.To
	if from == "" {
		from = head.DataFrom
	}
	if to == "" {
		to = head.DataTo
	}
	return Provenance{From: from, To: to, Currency: "GBP", PartialPeriods: partial, Source: source}
}

func summaryReadOnly() *mcp.ToolAnnotations { return &mcp.ToolAnnotations{ReadOnlyHint: true} }

// registerSummaryTools mendaftarkan tool konteks dan ringkasan.
func registerSummaryTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_data_coverage",
		Description: "Mengembalikan rentang data yang tersedia (dataFrom, dataTo), apakah ujungnya parsial, dan catatan batas data. " +
			"Juga memuat rfmSnapshots (tanggal potret RFM kuartalan: snapshotDate, retailYear, retailQuarter) yang dipakai get_segment_transitions. " +
			"Panggil lebih dulu bila perlu tahu periode apa yang bisa ditanyakan. Contoh: \"Data mencakup periode apa?\", \"Apakah data tahun 2011 lengkap?\"." + summaryBounds,
		Annotations: summaryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ summaryCoverageArgs) (*mcp.CallToolResult, Envelope, error) {
		var out summaryKpisPayload
		if err := c.Do(ctx, "Kpis", summaryKpisQuery, map[string]any{}, &out); err != nil {
			return ErrResult(err)
		}
		var head summaryKpisHead
		if err := json.Unmarshal(out.Kpis, &head); err != nil {
			return ErrResult(&apiclient.ToolError{Msg: "Terjadi kesalahan pada API."})
		}
		// Tanpa data parsial: galat potret RFM menggagalkan seluruh jawaban.
		var snaps struct {
			RfmSnapshots json.RawMessage `json:"rfmSnapshots"`
		}
		if err := c.Do(ctx, "RfmSnapshots", analyticsSnapshotsQuery, map[string]any{}, &snaps); err != nil {
			return ErrResult(err)
		}
		prov := Provenance{From: head.DataFrom, To: head.DataTo, Currency: "GBP", PartialPeriods: head.IsPartial, Source: "kpis"}
		return OkResult(map[string]any{
			"dataFrom": head.DataFrom, "dataTo": head.DataTo, "isPartial": head.IsPartial, "caveats": summaryCaveats,
			"rfmSnapshots": snaps.RfmSnapshots,
		}, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_kpis",
		Description: "KPI penjualan (revenue, pesanan, unit, pelanggan, nilai pesanan rata-rata) beserta perubahan tahun lalu (yoy) untuk rentang tanggal dan negara tertentu. " +
			"Contoh: \"Berapa revenue 2011?\", \"Berapa pelanggan di Germany?\". Tanpa filter berarti seluruh data. Revenue berupa string desimal GBP; jangan dibulatkan." + summaryBounds,
		Annotations: summaryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in FilterArgs) (*mcp.CallToolResult, Envelope, error) {
		if err := in.validate(); err != nil {
			return ErrResult(err)
		}
		var out summaryKpisPayload
		if err := c.Do(ctx, "Kpis", summaryKpisQuery, summaryFilterVars(in), &out); err != nil {
			return ErrResult(err)
		}
		var head summaryKpisHead
		if err := json.Unmarshal(out.Kpis, &head); err != nil {
			return ErrResult(&apiclient.ToolError{Msg: "Terjadi kesalahan pada API."})
		}
		return OkResult(out.Kpis, summaryProv(in, head, "kpis", head.IsPartial))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_sales_trend",
		Description: "Tren penjualan per periode (revenue, pesanan, unit, pelanggan, revenue tahun lalu, yoyPct). grain: MONTH (bawaan), QUARTER, YEAR, atau WEEK_RETAIL (minggu kalender retail). " +
			"Contoh: \"Bagaimana tren revenue bulanan 2011?\", \"Kuartal mana yang terkuat?\". Periode parsial ditandai isPartial." + summaryBounds,
		Annotations: summaryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in summaryTrendArgs) (*mcp.CallToolResult, Envelope, error) {
		if err := in.validate(); err != nil {
			return ErrResult(err)
		}
		grain := strings.ToUpper(strings.TrimSpace(in.Grain))
		if grain == "" {
			grain = summaryDefaultGrain
		}
		switch grain {
		case "MONTH", "QUARTER", "YEAR", "WEEK_RETAIL":
		default:
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: grain harus MONTH, QUARTER, YEAR, atau WEEK_RETAIL."})
		}
		vars := summaryFilterVars(in.FilterArgs)
		vars["grain"] = grain
		vars["compareLastYear"] = true
		var out struct {
			SalesTrend json.RawMessage `json:"salesTrend"`
			Kpis       summaryKpisHead `json:"kpis"`
		}
		if err := c.Do(ctx, "SalesTrend", summaryTrendQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		var pts []struct {
			IsPartial bool `json:"isPartial"`
		}
		if err := json.Unmarshal(out.SalesTrend, &pts); err != nil {
			return ErrResult(&apiclient.ToolError{Msg: "Terjadi kesalahan pada API."})
		}
		partial := out.Kpis.IsPartial
		for _, p := range pts {
			partial = partial || p.IsPartial
		}
		return OkResult(out.SalesTrend, summaryProv(in.FilterArgs, out.Kpis, "salesTrend", partial))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_top_products",
		Description: "Produk teratas (kode, deskripsi, unit, revenue, sharePct, orders, customers, maxOrderUnits, maxOrderUnitsSharePct, bulkDriven); kode layanan non-produk dikecualikan. " +
			"sort: revenue (bawaan), units, orders, atau customers. limit 1 sampai 50 (bawaan 8). " +
			"customers = jumlah pelanggan teridentifikasi yang membeli produk itu. " +
			"bulkDriven=true berarti satu invoice menyumbang >= 50% unit (pembelian massal). Tool ini selalu meminta kolom orders/customers/bulkDriven, sehingga setiap panggilan memakan sekitar 1,7-1,8 s pada data penuh. " +
			"Contoh: \"Produk apa yang paling laku di UK?\", \"10 produk teratas 2010\", \"Produk dengan pelanggan terbanyak?\"." + summaryBounds,
		Annotations: summaryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in summaryTopArgs) (*mcp.CallToolResult, Envelope, error) {
		if err := in.validate(); err != nil {
			return ErrResult(err)
		}
		limit := summaryDefaultLimit
		if in.Limit != nil {
			limit = *in.Limit
		}
		if limit < 1 || limit > summaryMaxLimit {
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: limit harus antara 1 dan 50."})
		}
		sortBy := strings.ToLower(strings.TrimSpace(in.Sort))
		if sortBy == "" {
			sortBy = summaryDefaultSort
		}
		switch sortBy {
		case "revenue", "units", "orders", "customers":
		default:
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: sort harus revenue, units, orders, atau customers."})
		}
		vars := summaryFilterVars(in.FilterArgs)
		vars["first"] = limit
		vars["excludeServiceCodes"] = true
		vars["sort"] = strings.ToUpper(sortBy)
		var out struct {
			TopProducts json.RawMessage `json:"topProducts"`
			Kpis        summaryKpisHead `json:"kpis"`
		}
		if err := c.Do(ctx, "TopProducts", summaryTopQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		return OkResult(out.TopProducts, summaryProv(in.FilterArgs, out.Kpis, "topProducts", out.Kpis.IsPartial))
	})
}
