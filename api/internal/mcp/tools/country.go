package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan web/src/graphql/countrySummary.graphql, ditambah kpis untuk
// provenance (batas data dan bendera parsial). $filter hanya membawa rentang tanggal, jadi kpis
// dihitung atas semua negara pada jendela yang sama dengan countrySummary.
const countrySummaryQuery = `query CountrySummary($filter: SalesFilter) {
  countrySummary(filter: $filter) {
    country continent revenue orders customers sharePct yoyPct
  }
  kpis(filter: $filter) { isPartial dataFrom dataTo }
}`

// Satu dokumen gabungan; ketiga field memakai $filter yang sama (countries == [negara]).
const countryProfileQuery = `query CountryProfile($filter: SalesFilter) {
  kpis(filter: $filter) {
    revenue orders units customers avgOrderValue dataFrom dataTo isPartial
    yoy { revenuePct ordersPct customersPct avgOrderValuePct }
  }
  salesTrend(filter: $filter, grain: MONTH) {
    period periodStart periodEnd revenue orders units customers lastYearRevenue yoyPct isPartial
  }
  topProducts(filter: $filter, first: 5) {
    stockCode description units revenue sharePct
  }
}`

const (
	countryDefaultLimit = 5
	countryMaxLimit     = 50
	countryMinCompare   = 1
	countryMaxCompare   = 10
)

const countryNotes = " Catatan: ringkasan negara mengabaikan filter countries; negara dengan kurang dari 10 pelanggan ditandai data tipis; " +
	"uang dalam GBP (£); growth = perubahan yoy terhadap jendela 364 hari. Data 2009-12-01 s/d 2011-12-09."

type countryRangeArgs struct {
	From string `json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD"`
	To   string `json:"to,omitempty" jsonschema:"tanggal akhir YYYY-MM-DD"`
}

func (a countryRangeArgs) filter() FilterArgs { return FilterArgs{From: a.From, To: a.To} }

type countryListArgs struct {
	countryRangeArgs
	Continent string `json:"continent,omitempty" jsonschema:"nama benua untuk menyaring (opsional)"`
}

type countryTopArgs struct {
	countryRangeArgs
	Metric string `json:"metric,omitempty" jsonschema:"revenue, orders, aov, growth, atau customers (bawaan revenue)"`
	Limit  *int   `json:"limit,omitempty" jsonschema:"jumlah negara 1 sampai 50 (bawaan 5)"`
}

type countryProfileArgs struct {
	Country string `json:"country" jsonschema:"nama negara persis seperti di data, mis. Germany"`
	countryRangeArgs
}

type countryCompareArgs struct {
	Countries []string `json:"countries" jsonschema:"1 sampai 10 nama negara"`
	countryRangeArgs
}

type countryContinentArgs struct {
	countryRangeArgs
	ExcludeUK bool `json:"exclude_uk,omitempty" jsonschema:"true untuk menghitung tanpa United Kingdom"`
}

type countrySummaryPayload struct {
	CountrySummary []CountryRow     `json:"countrySummary"`
	Kpis           *countryKpisHead `json:"kpis"`
}

type countryProfilePayload struct {
	Kpis        json.RawMessage `json:"kpis"`
	SalesTrend  json.RawMessage `json:"salesTrend"`
	TopProducts json.RawMessage `json:"topProducts"`
}

type countryKpisHead struct {
	DataFrom  string `json:"dataFrom"`
	DataTo    string `json:"dataTo"`
	IsPartial bool   `json:"isPartial"`
}

// countryProv: from/to = filter bila ada, selain itu batas data dari kpis; partialPeriods dari kpis.
func countryProv(f FilterArgs, head countryKpisHead, source string, thin []string) Provenance {
	from, to := f.From, f.To
	if from == "" {
		from = head.DataFrom
	}
	if to == "" {
		to = head.DataTo
	}
	return Provenance{From: from, To: to, Currency: "GBP", PartialPeriods: head.IsPartial, ThinCountries: thin, Source: source}
}

func countryReadOnly() *mcp.ToolAnnotations { return &mcp.ToolAnnotations{ReadOnlyHint: true} }

// countryFetch memuat countrySummary dan kepala kpis (hanya rentang tanggal; countries diabaikan API).
// kpis yang hilang atau null menjadi galat generik, agar partialPeriods tidak diam-diam false.
func countryFetch(ctx context.Context, c *apiclient.Client, f FilterArgs) ([]CountryRow, countryKpisHead, error) {
	if err := f.validate(); err != nil {
		return nil, countryKpisHead{}, err
	}
	vars := map[string]any{}
	if g := f.gql(); len(g) > 0 {
		vars["filter"] = g
	}
	var out countrySummaryPayload
	if err := c.Do(ctx, "CountrySummary", countrySummaryQuery, vars, &out); err != nil {
		return nil, countryKpisHead{}, err
	}
	if out.Kpis == nil {
		return nil, countryKpisHead{}, &apiclient.ToolError{Msg: msgGeneric}
	}
	return out.CountrySummary, *out.Kpis, nil
}

// registerCountryTools mendaftarkan tool negara.
func registerCountryTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "list_countries",
		Description: "Daftar semua negara dengan revenue, pesanan, pelanggan, porsi, dan pertumbuhan yoy; dapat disaring per benua. " +
			"Contoh: \"Negara apa saja di Asia?\", \"Daftar negara Eropa beserta revenue-nya.\"" + countryNotes,
		Annotations: countryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in countryListArgs) (*mcp.CallToolResult, Envelope, error) {
		f := in.filter()
		rows, head, err := countryFetch(ctx, c, f)
		if err != nil {
			return ErrResult(err)
		}
		out := []CountryRow{}
		for _, r := range rows {
			if in.Continent == "" || strings.EqualFold(strings.TrimSpace(in.Continent), r.Continent) {
				out = append(out, r)
			}
		}
		return OkResult(map[string]any{"countries": out}, countryProv(f, head, "countrySummary", ThinNames(out)))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_top_countries",
		Description: "Negara teratas menurut metrik (revenue, orders, aov, growth, customers). Growth mengecualikan negara data tipis atau tanpa yoy. " +
			"Contoh: \"5 negara dengan revenue tertinggi?\", \"Negara mana tumbuh paling cepat?\"" + countryNotes,
		Annotations: countryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in countryTopArgs) (*mcp.CallToolResult, Envelope, error) {
		limit := countryDefaultLimit
		if in.Limit != nil {
			limit = *in.Limit
		}
		if limit < 1 || limit > countryMaxLimit {
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: limit harus antara 1 dan 50."})
		}
		metric := Metric(strings.ToLower(strings.TrimSpace(in.Metric)))
		if metric == "" {
			metric = MetricRevenue
		}
		switch metric {
		case MetricRevenue, MetricOrders, MetricAOV, MetricGrowth, MetricCustomers:
		default:
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: metric harus revenue, orders, aov, growth, atau customers."})
		}
		f := in.filter()
		rows, head, err := countryFetch(ctx, c, f)
		if err != nil {
			return ErrResult(err)
		}
		top, excluded, err := TopCountries(rows, metric, limit)
		if err != nil {
			return ErrResult(err)
		}
		data := map[string]any{"metric": string(metric), "countries": top}
		// thinCountries hanya negara dengan < 10 pelanggan (di antara hasil dan yang dikecualikan);
		// negara yang dikecualikan karena yoy kosong tetap di data.excluded dan dijelaskan di note.
		thinRows := top
		if metric == MetricGrowth {
			data["excluded"] = excluded
			thinRows = countryThinAmong(rows, top, excluded)
		}
		prov := countryProv(f, head, "countrySummary", ThinNames(thinRows))
		if metric == MetricGrowth && len(excluded) > 0 {
			prov.Note = fmt.Sprintf("%d negara dikecualikan (yoy kosong atau < 10 pelanggan); growth butuh jendela dengan data tahun sebelumnya.", len(excluded))
		}
		return OkResult(data, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_country_profile",
		Description: "Profil satu negara: KPI, tren bulanan, dan 5 produk teratas. " +
			"Contoh: \"Bagaimana performa Germany?\", \"Produk terlaris di France?\"" + countryNotes,
		Annotations: countryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in countryProfileArgs) (*mcp.CallToolResult, Envelope, error) {
		name := strings.TrimSpace(in.Country)
		if name == "" {
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: country wajib diisi."})
		}
		f := in.filter()
		rows, _, err := countryFetch(ctx, c, f)
		if err != nil {
			return ErrResult(err)
		}
		found, _ := Compare(rows, []string{name})
		if len(found) == 0 {
			return ErrResult(&apiclient.ToolError{Msg: "Negara tidak ditemukan pada rentang ini: " + name + " (cek list_countries atau lebarkan rentang)"})
		}
		// Pakai ejaan kanonik dari data agar filter API cocok persis.
		canon := found[0].Country
		pf := FilterArgs{From: in.From, To: in.To, Countries: []string{canon}}
		var out countryProfilePayload
		if err := c.Do(ctx, "CountryProfile", countryProfileQuery, map[string]any{"filter": pf.gql()}, &out); err != nil {
			return ErrResult(err)
		}
		var head countryKpisHead
		// Gagal membaca isPartial tidak boleh diam-diam menjadi false (batas data).
		if err := json.Unmarshal(out.Kpis, &head); err != nil {
			return ErrResult(&apiclient.ToolError{Msg: msgGeneric})
		}
		prov := countryProv(f, head, "kpis+salesTrend+topProducts", ThinNames(found))
		return OkResult(map[string]any{
			"country": canon, "continent": found[0].Continent,
			"kpis": out.Kpis, "trend": out.SalesTrend, "topProducts": out.TopProducts,
		}, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "compare_countries",
		Description: fmt.Sprintf("Bandingkan %d sampai %d negara berdampingan; nama yang tidak ditemukan dilaporkan di data.missing. ", countryMinCompare, countryMaxCompare) +
			"Contoh: \"Bandingkan Germany dan France.\"" + countryNotes,
		Annotations: countryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in countryCompareArgs) (*mcp.CallToolResult, Envelope, error) {
		if n := len(in.Countries); n < countryMinCompare || n > countryMaxCompare {
			return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: countries harus 1 sampai 10 nama."})
		}
		f := in.filter()
		rows, head, err := countryFetch(ctx, c, f)
		if err != nil {
			return ErrResult(err)
		}
		found, missing := Compare(rows, in.Countries)
		return OkResult(map[string]any{"countries": found, "missing": missing},
			countryProv(f, head, "countrySummary", ThinNames(found)))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_continent_breakdown",
		Description: "Revenue, jumlah negara, dan pelanggan per benua dengan porsinya; opsi exclude_uk untuk membuang United Kingdom (porsi dihitung setelah pengecualian). " +
			"Contoh: \"Benua mana terbesar di luar UK?\"" + countryNotes,
		Annotations: countryReadOnly(),
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in countryContinentArgs) (*mcp.CallToolResult, Envelope, error) {
		f := in.filter()
		rows, head, err := countryFetch(ctx, c, f)
		if err != nil {
			return ErrResult(err)
		}
		cont, err := ByContinent(rows, in.ExcludeUK)
		if err != nil {
			return ErrResult(err)
		}
		kept := []CountryRow{}
		for _, r := range rows {
			if !(in.ExcludeUK && r.Country == "United Kingdom") {
				kept = append(kept, r)
			}
		}
		return OkResult(map[string]any{"continents": cont, "excludeUK": in.ExcludeUK},
			countryProv(f, head, "countrySummary", ThinNames(kept)))
	})
}

// countryThinAmong mengembalikan baris top ditambah baris yang namanya ada di excluded.
func countryThinAmong(rows, top []CountryRow, excluded []string) []CountryRow {
	ex := map[string]bool{}
	for _, n := range excluded {
		ex[n] = true
	}
	out := append([]CountryRow{}, top...)
	for _, r := range rows {
		if ex[r.Country] {
			out = append(out, r)
		}
	}
	return out
}
