package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"

	"capstone/bi-api/internal/graph/model"
)

// modelRun adalah satu baris ops.model_runs terbaru untuk satu model.
type modelRun struct {
	runID, algorithm string
	metrics          map[string]json.RawMessage
}

// latestModelRun mengambil run model 'churn' atau 'cluster' yang keluarannya ADA di gold yang dipublikasikan
// (terbaru menurut trained_at lalu run_id bila ada beberapa). Bukan sekadar run terbaru di ops.model_runs: dengan
// write-audit-publish (PLAN 14.2) score_customers mencatat run baru sebelum gold_next dipublikasikan, dan run yang gagal
// di gerbang berikutnya tidak pernah sampai ke gold. Mengembalikan nil (tanpa galat) bila belum ada run terpublikasi.
func (s *Store) latestModelRun(ctx context.Context, kind string) (*modelRun, error) {
	const q = `
SELECT m.run_id, m.algorithm, m.metrics
FROM ops.model_runs m
WHERE m.model = $1
  AND m.run_id IN (
    SELECT model_run_id FROM gold.customer_churn_score WHERE $1 = 'churn'
    UNION
    SELECT model_run_id FROM gold.customer_cluster_summary WHERE $1 = 'cluster')
ORDER BY m.trained_at DESC, m.run_id DESC
LIMIT 1`
	var r modelRun
	var raw []byte
	if err := s.Pool.QueryRow(ctx, q, kind).Scan(&r.runID, &r.algorithm, &raw); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	if err := json.Unmarshal(raw, &r.metrics); err != nil {
		return nil, fmt.Errorf("metrics run %s bukan objek JSON: %w", r.runID, err)
	}
	return &r, nil
}

func (r *modelRun) num(key string) (float64, error) {
	var v float64
	raw, ok := r.metrics[key]
	if !ok {
		return 0, fmt.Errorf("metrics run %s: kunci %q tidak ada", r.runID, key)
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return 0, fmt.Errorf("metrics run %s: kunci %q bukan angka", r.runID, key)
	}
	return v, nil
}

func (r *modelRun) date(key string) (time.Time, error) {
	var s string
	raw, ok := r.metrics[key]
	if !ok {
		return time.Time{}, fmt.Errorf("metrics run %s: kunci %q tidak ada", r.runID, key)
	}
	if err := json.Unmarshal(raw, &s); err != nil {
		return time.Time{}, fmt.Errorf("metrics run %s: kunci %q bukan teks", r.runID, key)
	}
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return time.Time{}, fmt.Errorf("metrics run %s: kunci %q bukan tanggal YYYY-MM-DD", r.runID, key)
	}
	return t, nil
}

// optional membaca kunci JSON opsional ke dst. Kunci tidak ada = false tanpa galat (run lama sebelum grafik bukti
// disimpan); kunci ada tetapi bentuknya salah = galat.
func (r *modelRun) optional(key string, dst any) (bool, error) {
	raw, ok := r.metrics[key]
	if !ok || string(raw) == "null" {
		return false, nil
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return false, fmt.Errorf("metrics run %s: kunci %q tidak sesuai bentuknya", r.runID, key)
	}
	return true, nil
}

// churnEvidence mengisi grafik bukti model churn (ROC, matriks kebingungan, kalibrasi, bobot fitur) dari metrics.
// Semua agregat atas data uji; run lama tanpa kunci ini menghasilkan daftar kosong dan confusion nil.
func churnEvidence(run *modelRun, out *model.ChurnOverview) error {
	out.Roc = []*model.RocPoint{}
	out.Calibration = []*model.CalibrationBin{}
	out.FeatureWeights = []*model.FeatureWeight{}
	if _, err := run.optional("roc", &out.Roc); err != nil {
		return err
	}
	if _, err := run.optional("calibration", &out.Calibration); err != nil {
		return err
	}
	if _, err := run.optional("feature_weights", &out.FeatureWeights); err != nil {
		return err
	}
	var cm struct{ TP, FP, TN, FN *int }
	ok, err := run.optional("confusion", &cm)
	if err != nil {
		return err
	}
	if ok {
		if cm.TP == nil || cm.FP == nil || cm.TN == nil || cm.FN == nil {
			return fmt.Errorf("metrics run %s: confusion tidak lengkap", run.runID)
		}
		out.Confusion = &model.ConfusionMatrix{TruePositive: *cm.TP, FalsePositive: *cm.FP, TrueNegative: *cm.TN, FalseNegative: *cm.FN}
	}
	return nil
}

// ChurnOverview mengembalikan metrik run churn terbaru dan sebaran pelanggan per pita risiko.
// nil (bukan galat) bila belum ada run. Hanya agregat: tidak ada Customer ID di keluaran.
func (s *Store) ChurnOverview(ctx context.Context) (*model.ChurnOverview, error) {
	run, err := s.latestModelRun(ctx, "churn")
	if err != nil || run == nil {
		return nil, err
	}
	out := &model.ChurnOverview{RunID: run.runID, Algorithm: run.algorithm}
	for _, f := range []struct {
		key string
		dst *time.Time
	}{{"as_of", &out.AsOf}, {"train_until", &out.TrainUntil}, {"test_from", &out.TestFrom}} {
		if *f.dst, err = run.date(f.key); err != nil {
			return nil, err
		}
	}
	ints := []struct {
		key string
		dst *int
	}{{"horizon_days", &out.HorizonDays}, {"train_rows", &out.TrainRows}, {"test_rows", &out.TestRows}, {"scored_customers", &out.ScoredCustomers}}
	for _, f := range ints {
		v, err := run.num(f.key)
		if err != nil {
			return nil, err
		}
		*f.dst = int(v)
	}
	floats := []struct {
		key string
		dst *float64
	}{{"base_rate", &out.BaseRate}, {"auc", &out.Auc}, {"precision", &out.Precision}, {"recall", &out.Recall}, {"threshold", &out.Threshold}}
	for _, f := range floats {
		if *f.dst, err = run.num(f.key); err != nil {
			return nil, err
		}
	}

	if err := churnEvidence(run, out); err != nil {
		return nil, err
	}

	const q = `
SELECT risk_band, count(*)::int, avg(churn_probability)::float8
FROM gold.customer_churn_score
WHERE model_run_id = $1
GROUP BY risk_band`
	rows, err := s.Pool.Query(ctx, q, run.runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byBand := map[string]*model.ChurnBand{}
	for rows.Next() {
		var band string
		var b model.ChurnBand
		if err := rows.Scan(&band, &b.Customers, &b.AvgProbability); err != nil {
			return nil, err
		}
		byBand[band] = &b
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Selalu tiga pita berurutan; pita kosong = 0 pelanggan, rata-rata 0.
	out.Bands = make([]*model.ChurnBand, 0, 3)
	for _, rb := range []model.RiskBand{model.RiskBandLow, model.RiskBandMedium, model.RiskBandHigh} {
		b := byBand[string(rb)]
		if b == nil {
			b = &model.ChurnBand{}
		}
		b.Band = rb
		out.Bands = append(out.Bands, b)
	}
	return out, nil
}

// CustomerClusters mengembalikan run klaster terbaru beserta ringkasan per klaster (urut
// revenue_share_pct turun lalu cluster). nil (bukan galat) bila belum ada run. Hanya agregat.
func (s *Store) CustomerClusters(ctx context.Context) (*model.CustomerClusters, error) {
	run, err := s.latestModelRun(ctx, "cluster")
	if err != nil || run == nil {
		return nil, err
	}
	out := &model.CustomerClusters{RunID: run.runID}
	k, err := run.num("k")
	if err != nil {
		return nil, err
	}
	out.K = int(k)
	if out.Silhouette, err = run.num("silhouette"); err != nil {
		return nil, err
	}
	if out.AsOf, err = run.date("as_of"); err != nil {
		return nil, err
	}
	out.SilhouetteByK = []*model.SilhouetteScore{}
	if _, err := run.optional("silhouette_by_k", &out.SilhouetteByK); err != nil {
		return nil, err
	}

	const q = `
SELECT cluster, label, customers, share_pct::float8, avg_recency_days::float8, avg_orders::float8,
       avg_revenue::numeric(14,2)::text, revenue_share_pct::float8
FROM gold.customer_cluster_summary
WHERE model_run_id = $1
ORDER BY revenue_share_pct DESC, cluster`
	rows, err := s.Pool.Query(ctx, q, run.runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out.Clusters = []*model.CustomerCluster{}
	for rows.Next() {
		var c model.CustomerCluster
		if err := rows.Scan(&c.Cluster, &c.Label, &c.Customers, &c.SharePct, &c.AvgRecencyDays, &c.AvgOrders,
			&c.AvgRevenue, &c.RevenueSharePct); err != nil {
			return nil, err
		}
		out.Clusters = append(out.Clusters, &c)
	}
	return out, rows.Err()
}
