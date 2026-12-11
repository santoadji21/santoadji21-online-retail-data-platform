package tools

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL, satu per panggilan; pilihan field mengikuti graph/schema.graphqls.
const analyticsRfmQuery = `query RfmSegments {
  rfmSegments {
    asOf totalCustomers totalRevenue
    segments { segment customers revenue revenueSharePct revenuePerCustomer }
  }
}`

const analyticsSnapshotsQuery = `query RfmSnapshots {
  rfmSnapshots { snapshotDate retailYear retailQuarter }
}`

const analyticsTransitionsQuery = `query SegmentTransitions($from: Date!, $to: Date!) {
  segmentTransitions(from: $from, to: $to) {
    fromLabel toLabel segments
    flows { from to customers }
  }
}`

const analyticsBasketQuery = `query BasketPairs($filter: SalesFilter, $sort: BasketSort, $minPairOrders: Int, $limit: Int) {
  basketPairs(filter: $filter, sort: $sort, minPairOrders: $minPairOrders, limit: $limit) {
    appliedFrom appliedTo totalOrders
    pairs { productA nameA productB nameB pairOrders supportPct confidenceAB confidenceBA lift }
  }
  kpis(filter: $filter) { isPartial }
}`

const analyticsCompanionsQuery = `query ProductCompanions($stockCode: String!, $filter: SalesFilter, $limit: Int) {
  productCompanions(stockCode: $stockCode, filter: $filter, limit: $limit) {
    stockCode name pairOrders confidence lift
  }
  kpis(filter: $filter) { isPartial dataFrom dataTo }
}`

const analyticsBridgeQuery = `query GrowthBridge {
  growthBridge {
    yearFrom yearTo throughWeek revenueFrom revenueTo
    effects { key amount pct }
  }
}`

const analyticsForecastQuery = `query YearForecast {
  yearForecast {
    year basisYear weeksObserved growthRatio sigma actualToDate projectedTotal low high
    points { retailWeek weekStart actual projected low high }
  }
}`

const analyticsRunsQuery = `query PipelineRuns($last: Int = 10) {
  pipelineRuns(last: $last) {
    runId task status startedAt finishedAt bronze silver quarantine
  }
}`

const analyticsDQQuery = `query DataQuality($runId: ID) {
  dataQuality(runId: $runId) {
    runId checkName status expected actual
  }
}`

const (
	analyticsMaxLimit   = 100
	analyticsMaxRuns    = 50
	analyticsDefPairs   = 20
	analyticsDefMinPair = 30
	analyticsDefCompan  = 5
	analyticsDefRuns    = 10
)

const analyticsBounds = " Batas data: 2009-12-01 s/d 2011-12-09, uang dalam GBP."

const (
	analyticsForecastEmpty = "Data belum cukup untuk prakiraan."
	analyticsBridgeEmpty   = "Data belum cukup untuk jembatan pertumbuhan."
)

type analyticsNoArgs struct{}

type analyticsTransitionsArgs struct {
	From string `json:"from,omitempty" jsonschema:"tanggal potret awal YYYY-MM-DD; kosong bersama to berarti dua potret terakhir"`
	To   string `json:"to,omitempty" jsonschema:"tanggal potret akhir YYYY-MM-DD; kosong bersama from berarti dua potret terakhir"`
}

type analyticsBasketArgs struct {
	From          string `json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD (opsional)"`
	To            string `json:"to,omitempty" jsonschema:"tanggal akhir YYYY-MM-DD (opsional)"`
	Sort          string `json:"sort,omitempty" jsonschema:"LIFT (bawaan), PAIR_ORDERS, atau CONFIDENCE"`
	MinPairOrders *int   `json:"min_pair_orders,omitempty" jsonschema:"minimal jumlah pesanan berpasangan, 1 atau lebih (bawaan 30)"`
	Limit         *int   `json:"limit,omitempty" jsonschema:"jumlah pasangan 1 sampai 100 (bawaan 20)"`
}

type analyticsCompanionsArgs struct {
	StockCode string `json:"stock_code" jsonschema:"kode produk (StockCode), wajib"`
	From      string `json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD (opsional)"`
	To        string `json:"to,omitempty" jsonschema:"tanggal akhir YYYY-MM-DD (opsional)"`
	Limit     *int   `json:"limit,omitempty" jsonschema:"jumlah produk 1 sampai 100 (bawaan 5)"`
}

type analyticsRunsArgs struct {
	Last *int `json:"last,omitempty" jsonschema:"jumlah run terakhir 1 sampai 50 (bawaan 10)"`
}

type analyticsDQArgs struct {
	RunID string `json:"run_id,omitempty" jsonschema:"ID run; kosong berarti run terbaru"`
}

func analyticsInvalid(msg string) (*mcp.CallToolResult, Envelope, error) {
	return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: " + msg})
}

func analyticsProv(source, from, to string) Provenance {
	return Provenance{From: from, To: to, Currency: "GBP", Source: source}
}

// analyticsRange memvalidasi from/to opsional dan membangun variabel filter.
func analyticsRange(from, to string) (map[string]any, error) {
	f := FilterArgs{From: from, To: to}
	if err := f.validate(); err != nil {
		return nil, err
	}
	return f.gql(), nil
}

// analyticsNullable meneruskan hasil query yang boleh null. Bila null: sukses dengan data
// null dan provenance.note berisi penjelasan (terlihat juga di structuredContent). Bila ada
// data: prakiraan dan jembatan mencakup tahun retail berjalan yang parsial, jadi
// PartialPeriods = true.
func analyticsNullable(raw json.RawMessage, prov Provenance, empty string) (*mcp.CallToolResult, Envelope, error) {
	if len(raw) == 0 || string(raw) == "null" {
		prov.Note = empty
		return OkResult(nil, prov)
	}
	prov.PartialPeriods = true
	return OkResult(raw, prov)
}

// analyticsKpisPartial adalah bagian kpis yang ikut dalam dokumen keranjang
// (basketPairs memilih isPartial saja; productCompanions juga dataFrom dan dataTo).
type analyticsKpisPartial struct {
	Kpis struct {
		IsPartial bool   `json:"isPartial"`
		DataFrom  string `json:"dataFrom"`
		DataTo    string `json:"dataTo"`
	} `json:"kpis"`
}

// registerAnalyticsTools mendaftarkan tool pelanggan, analitik, dan pipeline.
func registerAnalyticsTools(s *mcp.Server, c *apiclient.Client) {
	ro := &mcp.ToolAnnotations{ReadOnlyHint: true}

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_rfm_segments",
		Description: "Segmentasi pelanggan RFM: jumlah pelanggan, revenue, porsi, dan revenue per pelanggan untuk tiap segmen (Champions, Berisiko, dst.). " +
			"Potret statis per tanggal asOf (partialPeriods selalu false), tidak bisa difilter tanggal atau negara. Contoh: \"Berapa pelanggan Champions?\", \"Segmen mana yang menyumbang revenue terbesar?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ analyticsNoArgs) (*mcp.CallToolResult, Envelope, error) {
		var out struct {
			RfmSegments json.RawMessage `json:"rfmSegments"`
		}
		if err := c.Do(ctx, "RfmSegments", analyticsRfmQuery, map[string]any{}, &out); err != nil {
			return ErrResult(err)
		}
		return OkResult(out.RfmSegments, analyticsProv("rfmSegments", "", ""))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_segment_transitions",
		Description: "Matriks perpindahan pelanggan antar segmen RFM di antara dua potret kuartalan (flows: dari, ke, jumlah pelanggan; NEW_ENTRANT untuk pelanggan baru). " +
			"from dan to (YYYY-MM-DD) harus tanggal potret yang ada; kosongkan keduanya untuk memakai dua potret terakhir. Contoh: \"Berapa Champions yang turun jadi Berisiko kuartal lalu?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in analyticsTransitionsArgs) (*mcp.CallToolResult, Envelope, error) {
		from, to := strings.TrimSpace(in.From), strings.TrimSpace(in.To)
		if (from == "") != (to == "") {
			return analyticsInvalid("from dan to harus diisi keduanya atau dikosongkan keduanya.")
		}
		if _, err := analyticsRange(from, to); err != nil {
			return ErrResult(err)
		}
		if from == "" {
			var snaps struct {
				RfmSnapshots []struct {
					SnapshotDate string `json:"snapshotDate"`
				} `json:"rfmSnapshots"`
			}
			if err := c.Do(ctx, "RfmSnapshots", analyticsSnapshotsQuery, map[string]any{}, &snaps); err != nil {
				return ErrResult(err)
			}
			n := len(snaps.RfmSnapshots)
			if n < 2 {
				return ErrResult(&apiclient.ToolError{Msg: "Perlu minimal dua potret RFM."})
			}
			from, to = snaps.RfmSnapshots[n-2].SnapshotDate, snaps.RfmSnapshots[n-1].SnapshotDate
		}
		var out struct {
			SegmentTransitions json.RawMessage `json:"segmentTransitions"`
		}
		if err := c.Do(ctx, "SegmentTransitions", analyticsTransitionsQuery, map[string]any{"from": from, "to": to}, &out); err != nil {
			// Tanggal potret tak dikenal dilaporkan API sebagai masukan tidak valid: arahkan ke daftar potret.
			var te *apiclient.ToolError
			if errors.As(err, &te) && strings.HasPrefix(te.Msg, "Masukan tidak valid") {
				return ErrResult(&apiclient.ToolError{Msg: te.Msg + " Panggil get_data_coverage untuk melihat tanggal potret yang tersedia (rfmSnapshots)."})
			}
			return ErrResult(err)
		}
		return OkResult(out.SegmentTransitions, analyticsProv("segmentTransitions", from, to))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_basket_pairs",
		Description: "Pasangan produk yang sering dibeli bersama (analisis keranjang): pairOrders, supportPct, confidence A->B dan B->A, lift. " +
			"sort: LIFT (bawaan), PAIR_ORDERS, CONFIDENCE; min_pair_orders bawaan 30; limit 1 sampai 100 (bawaan 20). Hanya 300 produk teratas yang dianalisis dan filter negara diabaikan; " +
			"rentang tanggal dipetakan ke minggu retail yang beririsan (lihat appliedFrom/appliedTo). Contoh: \"Produk apa yang sering dibeli bersamaan?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in analyticsBasketArgs) (*mcp.CallToolResult, Envelope, error) {
		filter, err := analyticsRange(in.From, in.To)
		if err != nil {
			return ErrResult(err)
		}
		sort := strings.ToUpper(strings.TrimSpace(in.Sort))
		if sort == "" {
			sort = "LIFT"
		}
		switch sort {
		case "LIFT", "PAIR_ORDERS", "CONFIDENCE":
		default:
			return analyticsInvalid("sort harus LIFT, PAIR_ORDERS, atau CONFIDENCE.")
		}
		minPair := analyticsDefMinPair
		if in.MinPairOrders != nil {
			minPair = *in.MinPairOrders
		}
		if minPair < 1 {
			return analyticsInvalid("min_pair_orders minimal 1.")
		}
		limit := analyticsDefPairs
		if in.Limit != nil {
			limit = *in.Limit
		}
		if limit < 1 || limit > analyticsMaxLimit {
			return analyticsInvalid("limit harus antara 1 dan 100.")
		}
		vars := map[string]any{"sort": sort, "minPairOrders": minPair, "limit": limit}
		if len(filter) > 0 {
			vars["filter"] = filter
		}
		var out struct {
			analyticsKpisPartial
			BasketPairs json.RawMessage `json:"basketPairs"`
		}
		if err := c.Do(ctx, "BasketPairs", analyticsBasketQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		// Jendela yang benar-benar dipakai API (minggu retail) menggantikan masukan.
		var applied struct {
			AppliedFrom string `json:"appliedFrom"`
			AppliedTo   string `json:"appliedTo"`
		}
		_ = json.Unmarshal(out.BasketPairs, &applied)
		prov := analyticsProv("basketPairs", in.From, in.To)
		if applied.AppliedFrom != "" {
			prov.From, prov.To = applied.AppliedFrom, applied.AppliedTo
		}
		prov.PartialPeriods = out.Kpis.IsPartial
		return OkResult(out.BasketPairs, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_product_companions",
		Description: "Produk yang paling sering dibeli bersama satu produk (stock_code): pairOrders, confidence = P(pendamping | produk), lift. limit 1 sampai 100 (bawaan 5). " +
			"Kode tak dikenal atau di luar 300 produk teratas menghasilkan daftar kosong; filter negara tidak berlaku. Contoh: \"Apa yang biasanya dibeli bersama 85123A?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in analyticsCompanionsArgs) (*mcp.CallToolResult, Envelope, error) {
		code := strings.ToUpper(strings.TrimSpace(in.StockCode))
		if code == "" {
			return analyticsInvalid("stock_code wajib diisi.")
		}
		filter, err := analyticsRange(in.From, in.To)
		if err != nil {
			return ErrResult(err)
		}
		limit := analyticsDefCompan
		if in.Limit != nil {
			limit = *in.Limit
		}
		if limit < 1 || limit > analyticsMaxLimit {
			return analyticsInvalid("limit harus antara 1 dan 100.")
		}
		vars := map[string]any{"stockCode": code, "limit": limit}
		if len(filter) > 0 {
			vars["filter"] = filter
		}
		var out struct {
			analyticsKpisPartial
			ProductCompanions json.RawMessage `json:"productCompanions"`
		}
		if err := c.Do(ctx, "ProductCompanions", analyticsCompanionsQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		// API pendamping tidak mengembalikan jendela terpakai: from/to = filter, selain itu batas data.
		from, to := in.From, in.To
		if from == "" {
			from = out.Kpis.DataFrom
		}
		if to == "" {
			to = out.Kpis.DataTo
		}
		prov := analyticsProv("productCompanions", from, to)
		prov.PartialPeriods = out.Kpis.IsPartial
		return OkResult(out.ProductCompanions, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_growth_bridge",
		Description: "Jembatan pertumbuhan revenue tahun-ke-tahun (dekomposisi LMDI) pada minggu retail yang sama: kontribusi pelanggan, frekuensi, unit per pesanan, dan harga per unit. " +
			"Tanpa argumen. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil tetap sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Apa pendorong pertumbuhan revenue tahun ini?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ analyticsNoArgs) (*mcp.CallToolResult, Envelope, error) {
		var out struct {
			GrowthBridge json.RawMessage `json:"growthBridge"`
		}
		if err := c.Do(ctx, "GrowthBridge", analyticsBridgeQuery, map[string]any{}, &out); err != nil {
			return ErrResult(err)
		}
		return analyticsNullable(out.GrowthBridge, analyticsProv("growthBridge", "", ""), analyticsBridgeEmpty)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_year_forecast",
		Description: "Prakiraan total revenue tahun retail berjalan (actualToDate, projectedTotal, pita low/high, titik mingguan). Ini PERKIRAAN dari satu tahun basis (lihat basisYear) memakai rasio musiman, " +
			"bukan janji; pita lebar. partialPeriods true karena mencakup tahun retail berjalan. Bila data belum cukup, hasil sukses dengan data null dan provenance.note menjelaskannya. Contoh: \"Berapa prakiraan revenue akhir tahun?\"." + analyticsBounds,
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ analyticsNoArgs) (*mcp.CallToolResult, Envelope, error) {
		var out struct {
			YearForecast json.RawMessage `json:"yearForecast"`
		}
		if err := c.Do(ctx, "YearForecast", analyticsForecastQuery, map[string]any{}, &out); err != nil {
			return ErrResult(err)
		}
		return analyticsNullable(out.YearForecast, analyticsProv("yearForecast", "", ""), analyticsForecastEmpty)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_pipeline_runs",
		Description: "Riwayat run pipeline data (task, status, waktu mulai/selesai, jumlah baris bronze, silver, quarantine; bronze = silver + quarantine). last 1 sampai 50 (bawaan 10). " +
			"Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah pipeline terakhir berhasil?\", \"Berapa baris ditolak di run terakhir?\".",
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in analyticsRunsArgs) (*mcp.CallToolResult, Envelope, error) {
		last := analyticsDefRuns
		if in.Last != nil {
			last = *in.Last
		}
		if last < 1 || last > analyticsMaxRuns {
			return analyticsInvalid("last harus antara 1 dan 50.")
		}
		var out struct {
			PipelineRuns json.RawMessage `json:"pipelineRuns"`
		}
		if err := c.Do(ctx, "PipelineRuns", analyticsRunsQuery, map[string]any{"last": last}, &out); err != nil {
			return ErrResult(err)
		}
		return OkResult(out.PipelineRuns, analyticsProv("pipelineRuns", "", ""))
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_data_quality",
		Description: "Hasil cek kualitas data (checkName, status, expected, actual) untuk satu run; tanpa run_id memakai run terbaru. " +
			"Hanya angka agregat, tanpa data baris atau ID pelanggan. Contoh: \"Apakah ada cek kualitas yang gagal?\".",
		Annotations: ro,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in analyticsDQArgs) (*mcp.CallToolResult, Envelope, error) {
		vars := map[string]any{}
		if id := strings.TrimSpace(in.RunID); id != "" {
			vars["runId"] = id
		}
		var out struct {
			DataQuality json.RawMessage `json:"dataQuality"`
		}
		if err := c.Do(ctx, "DataQuality", analyticsDQQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		return OkResult(out.DataQuality, analyticsProv("dataQuality", "", ""))
	})
}
