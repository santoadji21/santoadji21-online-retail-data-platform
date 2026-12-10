package tools

import (
	"context"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan operasi churnOverview dan customerClusters di API
// (marts.customer_churn_score, marts.customer_cluster_summary, ops.model_runs). Hanya agregat.
const churnQuery = `query ChurnOverview {
  churnOverview {
    runId algorithm asOf horizonDays trainUntil testFrom trainRows testRows baseRate auc precision recall threshold scoredCustomers
    bands { band customers avgProbability }
  }
}`

const clustersQuery = `query CustomerClusters {
  customerClusters {
    runId k silhouette asOf
    clusters { cluster label customers sharePct avgRecencyDays avgOrders avgRevenue revenueSharePct }
  }
}`

const churnNotes = " Catatan: churn = tidak ada pesanan dalam horizonDays (90) hari sesudah tanggal potret (asOf, hari data terakhir 2011-12-09). " +
	"avgProbability dan pita risiko LOW/MEDIUM/HIGH adalah PROBABILITAS model, bukan kepastian; satu pelanggan tidak bisa disimpulkan akan pergi. " +
	"Metrik (auc, precision, recall pada threshold) milik model yang dilatih sampai trainUntil dan diuji pada potret testFrom..; baseRate adalah porsi churn data uji sebagai pembanding presisi. " +
	"Skor akhir memakai model yang dilatih ulang pada semua data berlabel, jadi metrik tidak persis milik model itu. " +
	"Data hanya sekitar 2 tahun dan jendela label tersensor di kanan; churn pada potret sesudah Oktober tinggi karena musim Natal. " +
	"Hanya agregat: tidak ada Customer ID atau data baris. Bila model belum pernah dilatih, data kosong (null) dengan catatan."

const clusterNotes = " Catatan: klaster K-Means pelanggan teridentifikasi pada fitur terstandar (recency, jumlah pesanan, revenue) per tanggal potret asOf; " +
	"k dipilih lewat silhouette (-1..1, makin tinggi makin terpisah). Label (high_value, loyal, at_risk, new, occasional, dormant) berasal dari ATURAN atas rata-rata klaster, " +
	"bukan temuan model, jadi dua klaster berbeda bisa berlabel mirip dan label bisa berubah antar run. avgRevenue dalam GBP (£, string desimal). " +
	"Urut revenueSharePct turun. Hanya agregat: tidak ada Customer ID atau data baris. Bila model belum pernah dilatih, data kosong (null) dengan catatan."

const mlNotTrained = "Model belum pernah dilatih (belum ada run tahap score_customers); bukan berarti nol pelanggan."

type churnBand struct {
	Band           string  `json:"band"`
	Customers      int     `json:"customers"`
	AvgProbability float64 `json:"avgProbability"`
}

type churnOverview struct {
	RunID           string      `json:"runId"`
	Algorithm       string      `json:"algorithm"`
	AsOf            string      `json:"asOf"`
	HorizonDays     int         `json:"horizonDays"`
	TrainUntil      string      `json:"trainUntil"`
	TestFrom        string      `json:"testFrom"`
	TrainRows       int         `json:"trainRows"`
	TestRows        int         `json:"testRows"`
	BaseRate        float64     `json:"baseRate"`
	Auc             float64     `json:"auc"`
	Precision       float64     `json:"precision"`
	Recall          float64     `json:"recall"`
	Threshold       float64     `json:"threshold"`
	ScoredCustomers int         `json:"scoredCustomers"`
	Bands           []churnBand `json:"bands"`
}

type churnPayload struct {
	ChurnOverview *churnOverview `json:"churnOverview"`
}

type clusterRow struct {
	Cluster         int     `json:"cluster"`
	Label           string  `json:"label"`
	Customers       int     `json:"customers"`
	SharePct        float64 `json:"sharePct"`
	AvgRecencyDays  float64 `json:"avgRecencyDays"`
	AvgOrders       float64 `json:"avgOrders"`
	AvgRevenue      string  `json:"avgRevenue"`
	RevenueSharePct float64 `json:"revenueSharePct"`
}

type clustersSummary struct {
	RunID      string       `json:"runId"`
	K          int          `json:"k"`
	Silhouette float64      `json:"silhouette"`
	AsOf       string       `json:"asOf"`
	Clusters   []clusterRow `json:"clusters"`
}

type clustersPayload struct {
	CustomerClusters *clustersSummary `json:"customerClusters"`
}

type noArgs struct{}

// registerMLTools mendaftarkan tool ringkasan model churn dan klaster pelanggan.
func registerMLTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_churn_overview",
		Description: "Ringkasan model churn pelanggan (run terbaru): algoritma, tanggal potret, metrik uji (AUC, presisi, recall, baseRate), jumlah pelanggan yang diskor, " +
			"dan sebaran pelanggan per pita risiko LOW/MEDIUM/HIGH beserta rata-rata probabilitas. Tanpa argumen. " +
			"Contoh: \"Berapa pelanggan berisiko churn tinggi?\", \"Seberapa akurat model churn?\"" + churnNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ noArgs) (*mcp.CallToolResult, Envelope, error) {
		var out churnPayload
		if err := c.Do(ctx, "ChurnOverview", churnQuery, nil, &out); err != nil {
			return ErrResult(err)
		}
		prov := Provenance{Currency: "GBP", PartialPeriods: true, Source: "churnOverview",
			Note: "Potret per 2011-12-09 (data tersensor di kanan); probabilitas model, bukan kepastian."}
		if out.ChurnOverview == nil {
			prov.PartialPeriods = false
			prov.Note = mlNotTrained
			return OkResult(nil, prov)
		}
		o := *out.ChurnOverview
		if o.Bands == nil {
			o.Bands = []churnBand{}
		}
		prov.To = o.AsOf
		return OkResult(o, prov)
	})

	mcp.AddTool(s, &mcp.Tool{
		Name: "get_customer_clusters",
		Description: "Klaster pelanggan (K-Means, run terbaru): jumlah klaster k, silhouette, dan per klaster label, jumlah pelanggan, porsi, rata-rata recency, pesanan, revenue, serta porsi revenue. Tanpa argumen. " +
			"Contoh: \"Segmen pelanggan apa yang paling besar kontribusinya?\", \"Berapa pelanggan dormant?\"" + clusterNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ noArgs) (*mcp.CallToolResult, Envelope, error) {
		var out clustersPayload
		if err := c.Do(ctx, "CustomerClusters", clustersQuery, nil, &out); err != nil {
			return ErrResult(err)
		}
		prov := Provenance{Currency: "GBP", PartialPeriods: true, Source: "customerClusters",
			Note: "Potret per 2011-12-09; k dipilih silhouette; label klaster dari aturan atas rata-rata, bukan temuan model."}
		if out.CustomerClusters == nil {
			prov.PartialPeriods = false
			prov.Note = mlNotTrained
			return OkResult(nil, prov)
		}
		o := *out.CustomerClusters
		if o.Clusters == nil {
			o.Clusters = []clusterRow{}
		}
		prov.To = o.AsOf
		return OkResult(o, prov)
	})
}
