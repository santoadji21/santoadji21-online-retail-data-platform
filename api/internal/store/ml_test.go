package store_test

import (
	"context"
	"fmt"
	"math"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/testdb"
)

// fixtureModelRun menyisipkan satu baris ops.model_runs berawalan bi-test- (dihapus saat tes selesai;
// sisa run terputus disapu TestMain). trained_at = now() + offset detik agar menjadi run terbaru di atas
// run nyata. Hanya baris fixture yang disentuh.
func fixtureModelRun(t *testing.T, admin *pgxpool.Pool, runID, kind, algorithm, metrics string, offsetSec int) {
	t.Helper()
	if len(runID) < len(testdb.FixturePrefix) || runID[:len(testdb.FixturePrefix)] != testdb.FixturePrefix {
		t.Fatalf("runID fixture harus berawalan %s", testdb.FixturePrefix)
	}
	t.Cleanup(func() {
		for _, q := range []string{
			"DELETE FROM gold.customer_churn_score WHERE model_run_id = $1",
			"DELETE FROM gold.customer_cluster_summary WHERE model_run_id = $1",
			"DELETE FROM ops.model_runs WHERE run_id = $1",
		} {
			if _, err := admin.Exec(context.Background(), q, runID); err != nil {
				t.Errorf("cleanup %s gagal: %v", runID, err)
			}
		}
	})
	if _, err := admin.Exec(context.Background(),
		`INSERT INTO ops.model_runs(run_id, model, trained_at, algorithm, params, metrics)
		 VALUES ($1, $2, now() + make_interval(secs => $3::int), $4, '{}'::jsonb, $5::jsonb)`,
		runID, kind, offsetSec, algorithm, metrics); err != nil {
		t.Fatalf("fixture model_runs: %v", err)
	}
}

// fixtureScores menyisipkan skor churn dengan customer_id fixture (>= 900000000).
func fixtureScores(t *testing.T, admin *pgxpool.Pool, runID string, base int, rows []struct {
	band string
	p    float64
}) {
	t.Helper()
	for i, r := range rows {
		if _, err := admin.Exec(context.Background(),
			`INSERT INTO gold.customer_churn_score(customer_id, snapshot_date, churn_probability, risk_band, model_run_id)
			 VALUES ($1, '2011-12-09', $2, $3, $4)`, 900000000+base+i, r.p, r.band, runID); err != nil {
			t.Fatalf("fixture skor: %v", err)
		}
	}
}

func realRuns(t *testing.T, admin *pgxpool.Pool, kind string) int {
	t.Helper()
	var n int
	if err := admin.QueryRow(context.Background(),
		"SELECT count(*) FROM ops.model_runs WHERE model = $1 AND run_id NOT LIKE 'bi-test-%'", kind).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

const churnMetrics = `{"as_of":"2011-12-09","horizon_days":90,"train_until":"2011-06-30","test_from":"2011-07-01",
 "train_rows":4000,"test_rows":1500,"base_rate":0.35,"auc":0.81,"precision":0.62,"recall":0.55,"threshold":0.5,"scored_customers":5}`

// Nilai tepat: metrik dari jsonb, pita dari skor run itu, selalu tiga pita berurutan (pita kosong 0).
func TestChurnOverviewExactValuesAndEmptyBand(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	id := fmt.Sprintf("%schurn-%d", testdb.FixturePrefix, time.Now().UnixNano())
	fixtureModelRun(t, admin, id, "churn", "logistic_regression", churnMetrics, 5)
	// Hanya LOW dan HIGH berisi; MEDIUM kosong.
	fixtureScores(t, admin, id, int(time.Now().UnixNano()%1000000)*10, []struct {
		band string
		p    float64
	}{{"LOW", 0.1}, {"LOW", 0.3}, {"HIGH", 0.8}, {"HIGH", 0.9}, {"HIGH", 1}})

	got, err := s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != id || got.Algorithm != "logistic_regression" {
		t.Fatalf("run: %+v", got)
	}
	d := func(y int, m time.Month, dd int) time.Time { return time.Date(y, m, dd, 0, 0, 0, 0, time.UTC) }
	if !got.AsOf.Equal(d(2011, 12, 9)) || !got.TrainUntil.Equal(d(2011, 6, 30)) || !got.TestFrom.Equal(d(2011, 7, 1)) {
		t.Fatalf("tanggal: %v %v %v", got.AsOf, got.TrainUntil, got.TestFrom)
	}
	if got.HorizonDays != 90 || got.TrainRows != 4000 || got.TestRows != 1500 || got.ScoredCustomers != 5 {
		t.Fatalf("bilangan bulat: %+v", got)
	}
	for name, p := range map[string][2]float64{"base": {got.BaseRate, 0.35}, "auc": {got.Auc, 0.81},
		"precision": {got.Precision, 0.62}, "recall": {got.Recall, 0.55}, "threshold": {got.Threshold, 0.5}} {
		if math.Abs(p[0]-p[1]) > 1e-9 {
			t.Fatalf("%s = %v, want %v", name, p[0], p[1])
		}
	}
	if len(got.Bands) != 3 {
		t.Fatalf("%d pita, want 3", len(got.Bands))
	}
	want := []struct {
		band model.RiskBand
		n    int
		avg  float64
	}{{model.RiskBandLow, 2, 0.2}, {model.RiskBandMedium, 0, 0}, {model.RiskBandHigh, 3, 0.9}}
	for i, w := range want {
		b := got.Bands[i]
		if b.Band != w.band || b.Customers != w.n || math.Abs(b.AvgProbability-w.avg) > 1e-6 {
			t.Fatalf("pita %d: %+v, want %+v", i, *b, w)
		}
	}
}

// Dua run churn: yang trained_at-nya lebih baru dipilih; skornya hanya dari run itu.
func TestChurnOverviewPicksLatestRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	older := fmt.Sprintf("%schurn-old-%d", testdb.FixturePrefix, n)
	newer := fmt.Sprintf("%schurn-new-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, older, "churn", "old_algo", churnMetrics, 3)
	fixtureModelRun(t, admin, newer, "churn", "new_algo", churnMetrics, 7)
	row := []struct {
		band string
		p    float64
	}{{"MEDIUM", 0.5}}
	fixtureScores(t, admin, older, int(n%1000000)*10, row)
	fixtureScores(t, admin, newer, int(n%1000000)*10+5, row)
	got, err := s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != newer || got.Algorithm != "new_algo" {
		t.Fatalf("run = %+v, want %s", got, newer)
	}
	total := 0
	for _, b := range got.Bands {
		total += b.Customers
	}
	if total != 1 {
		t.Fatalf("pelanggan lintas pita = %d, want 1 (hanya run terbaru)", total)
	}
}

// Belum ada run -> nil tanpa galat. Hanya bisa diperiksa selama belum ada run nyata; sesudah pipeline
// mengisi tabel, kasus ini dicatat dan dilewati tanpa t.Skip (tes lain mencakup jalur berisi).
func TestChurnOverviewNilWithoutRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	got, err := s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if realRuns(t, admin, "churn") > 0 {
		t.Log("run churn nyata sudah ada: kasus nil tidak dapat diperiksa tanpa menyentuh baris nyata")
		if got == nil {
			t.Fatal("ada run nyata tetapi hasil nil")
		}
		return
	}
	if got != nil {
		t.Fatalf("tanpa run harus nil, dapat %+v", got)
	}
}

// Metrik tidak lengkap menghasilkan galat (bukan angka nol diam-diam).
func TestChurnOverviewMissingMetricIsError(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	id := fmt.Sprintf("%schurn-bad-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, id, "churn", "x", `{"as_of":"2011-12-09"}`, 5)
	// Run harus terpublikasi (skornya ada di gold) agar dipilih; lihat TestChurnOverviewIgnoresUnpublishedRun.
	fixtureScores(t, admin, id, int(n%1000000)*10, []struct {
		band string
		p    float64
	}{{"LOW", 0.1}})
	if got, err := s.ChurnOverview(context.Background()); err == nil {
		t.Fatalf("want galat, dapat %+v", got)
	}
}

// Write-audit-publish: score_customers mencatat run di ops.model_runs sebelum gold_next dipublikasikan. Run yang lebih
// baru tetapi skornya tidak ada di gold (belum dipublikasikan, atau gagal di gerbang berikutnya) harus diabaikan;
// API tetap memakai run yang skornya ada di gold, tidak mengosongkan kartu churn.
func TestChurnOverviewIgnoresUnpublishedRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	published := fmt.Sprintf("%schurn-pub-%d", testdb.FixturePrefix, n)
	unpublished := fmt.Sprintf("%schurn-unpub-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, published, "churn", "published_algo", churnMetrics, 3)
	fixtureModelRun(t, admin, unpublished, "churn", "unpublished_algo", churnMetrics, 9)
	fixtureScores(t, admin, published, int(n%1000000)*10, []struct {
		band string
		p    float64
	}{{"HIGH", 0.9}})
	got, err := s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != published {
		t.Fatalf("run = %+v, want run terpublikasi %s (bukan %s)", got, published, unpublished)
	}
}

// Sama untuk klaster: run lebih baru tanpa baris di gold.customer_cluster_summary diabaikan.
func TestCustomerClustersIgnoresUnpublishedRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	published := fmt.Sprintf("%sclus-pub-%d", testdb.FixturePrefix, n)
	unpublished := fmt.Sprintf("%sclus-unpub-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, published, "cluster", "kmeans", `{"k":1,"silhouette":0.5,"as_of":"2011-12-09"}`, 3)
	fixtureModelRun(t, admin, unpublished, "cluster", "kmeans", `{"k":1,"silhouette":0.5,"as_of":"2011-12-09"}`, 9)
	fixtureClusterRows(t, admin, published, [][]any{{0, "high_value", 10, 100.0, 5.0, 3.0, "50.00", 100.0}})
	got, err := s.CustomerClusters(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != published {
		t.Fatalf("run = %+v, want run terpublikasi %s (bukan %s)", got, published, unpublished)
	}
}

func fixtureClusterRows(t *testing.T, admin *pgxpool.Pool, runID string, rows [][]any) {
	t.Helper()
	for _, r := range rows {
		args := append([]any{runID}, r...)
		if _, err := admin.Exec(context.Background(),
			`INSERT INTO gold.customer_cluster_summary(model_run_id, cluster, label, customers, share_pct, avg_recency_days, avg_orders, avg_revenue, revenue_share_pct)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::numeric, $9)`, args...); err != nil {
			t.Fatalf("fixture klaster: %v", err)
		}
	}
}

// Nilai tepat dan urutan revenue_share_pct turun lalu cluster; avgRevenue teks 2 desimal.
func TestCustomerClustersExactValuesAndOrder(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	id := fmt.Sprintf("%sclu-%d", testdb.FixturePrefix, time.Now().UnixNano())
	fixtureModelRun(t, admin, id, "cluster", "kmeans", `{"k":3,"silhouette":0.4321,"as_of":"2011-12-09"}`, 5)
	fixtureClusterRows(t, admin, id, [][]any{
		{2, "dormant", 3000, 50.0, 300.5, 1.2, "250.10", 10.0},
		{0, "high_value", 500, 8.33, 20.0, 15.5, "9876.50", 70.0},
		{1, "loyal", 2500, 41.67, 60.0, 4.0, "1234.00", 20.0},
		{3, "new", 10, 0.17, 5.0, 1.0, "10.00", 20.0}, // empat revenue_share sama dengan cluster 1 -> urut cluster
	})
	got, err := s.CustomerClusters(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != id || got.K != 3 || math.Abs(got.Silhouette-0.4321) > 1e-9 || !got.AsOf.Equal(time.Date(2011, 12, 9, 0, 0, 0, 0, time.UTC)) {
		t.Fatalf("kepala: %+v", got)
	}
	order := []int{0, 1, 3, 2}
	if len(got.Clusters) != 4 {
		t.Fatalf("%d klaster", len(got.Clusters))
	}
	for i, c := range got.Clusters {
		if c.Cluster != order[i] {
			t.Fatalf("urutan klaster: baris %d = %d, want %d", i, c.Cluster, order[i])
		}
	}
	c0 := got.Clusters[0]
	if c0.Label != "high_value" || c0.Customers != 500 || c0.SharePct != 8.33 || c0.AvgRecencyDays != 20 ||
		c0.AvgOrders != 15.5 || c0.AvgRevenue != "9876.50" || c0.RevenueSharePct != 70 {
		t.Fatalf("klaster 0: %+v", *c0)
	}
}

// Dua run klaster: yang terbaru dipilih dan barisnya tidak tercampur.
func TestCustomerClustersPicksLatestRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	older := fmt.Sprintf("%sclu-old-%d", testdb.FixturePrefix, n)
	newer := fmt.Sprintf("%sclu-new-%d", testdb.FixturePrefix, n)
	m := `{"k":1,"silhouette":0.5,"as_of":"2011-12-09"}`
	fixtureModelRun(t, admin, older, "cluster", "kmeans", m, 3)
	fixtureModelRun(t, admin, newer, "cluster", "kmeans", m, 7)
	fixtureClusterRows(t, admin, older, [][]any{{0, "old", 1, 100.0, 1.0, 1.0, "1.00", 100.0}})
	fixtureClusterRows(t, admin, newer, [][]any{{0, "loyal", 2, 100.0, 1.0, 1.0, "2.00", 100.0}})
	got, err := s.CustomerClusters(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || got.RunID != newer || len(got.Clusters) != 1 || got.Clusters[0].Label != "loyal" {
		t.Fatalf("hasil: %+v", got)
	}
}

func TestCustomerClustersNilWithoutRun(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	got, err := s.CustomerClusters(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if realRuns(t, admin, "cluster") > 0 {
		t.Log("run klaster nyata sudah ada: kasus nil tidak dapat diperiksa tanpa menyentuh baris nyata")
		if got == nil {
			t.Fatal("ada run nyata tetapi hasil nil")
		}
		return
	}
	if got != nil {
		t.Fatalf("tanpa run harus nil, dapat %+v", got)
	}
}

// Grafik bukti churn (PLAN 14.5): nilai tepat dari jsonb; run lama tanpa kuncinya memberi daftar kosong, bukan galat.
func TestChurnOverviewEvidence(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	row := []struct {
		band string
		p    float64
	}{{"HIGH", 0.8}}

	old := fmt.Sprintf("%schurn-ev-old-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, old, "churn", "logistic_regression", churnMetrics, 5)
	fixtureScores(t, admin, old, int(n%1000000)*10, row)
	got, err := s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got.RunID != old || len(got.Roc) != 0 || got.Confusion != nil || len(got.Calibration) != 0 || len(got.FeatureWeights) != 0 {
		t.Fatalf("run lama harus tanpa bukti: %+v", got)
	}
	if got.Roc == nil || got.Calibration == nil || got.FeatureWeights == nil {
		t.Fatal("daftar bukti harus [] (bukan null) agar sesuai skema non-null")
	}

	ev := churnMetrics[:len(churnMetrics)-1] + `,"roc":[{"fpr":0,"tpr":0},{"fpr":0.5,"tpr":0.8},{"fpr":1,"tpr":1}],
 "confusion":{"tp":40,"fp":10,"tn":30,"fn":20},
 "calibration":[{"lower":0.7,"upper":0.8,"predicted":0.75,"actual":0.72,"count":12}],
 "feature_weights":[{"feature":"recency_days","weight":1.25},{"feature":"orders_90d","weight":-0.5}]}`
	newer := fmt.Sprintf("%schurn-ev-new-%d", testdb.FixturePrefix, n)
	fixtureModelRun(t, admin, newer, "churn", "logistic_regression", ev, 9)
	fixtureScores(t, admin, newer, int(n%1000000)*10+5, row)
	got, err = s.ChurnOverview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got.RunID != newer || len(got.Roc) != 3 || got.Roc[1].Fpr != 0.5 || got.Roc[1].Tpr != 0.8 {
		t.Fatalf("roc: %+v", got.Roc)
	}
	if c := got.Confusion; c == nil || c.TruePositive != 40 || c.FalsePositive != 10 || c.TrueNegative != 30 || c.FalseNegative != 20 {
		t.Fatalf("confusion: %+v", got.Confusion)
	}
	if b := got.Calibration; len(b) != 1 || b[0].Lower != 0.7 || b[0].Upper != 0.8 || b[0].Predicted != 0.75 || b[0].Actual != 0.72 || b[0].Count != 12 {
		t.Fatalf("calibration: %+v", got.Calibration)
	}
	if w := got.FeatureWeights; len(w) != 2 || w[0].Feature != "recency_days" || w[0].Weight != 1.25 || w[1].Weight != -0.5 {
		t.Fatalf("weights: %+v", got.FeatureWeights)
	}
}

// Kunci bukti yang ada tetapi rusak adalah galat (bukan diam-diam kosong).
func TestChurnOverviewMalformedEvidenceIsError(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	n := time.Now().UnixNano()
	id := fmt.Sprintf("%schurn-bad-%d", testdb.FixturePrefix, n)
	bad := churnMetrics[:len(churnMetrics)-1] + `,"confusion":{"tp":1,"fp":2}}`
	fixtureModelRun(t, admin, id, "churn", "logistic_regression", bad, 9)
	fixtureScores(t, admin, id, int(n%1000000)*10, []struct {
		band string
		p    float64
	}{{"LOW", 0.1}})
	if _, err := s.ChurnOverview(context.Background()); err == nil {
		t.Fatal("confusion tidak lengkap harus galat")
	}
}

func TestCustomerClustersSilhouetteByK(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	id := fmt.Sprintf("%sclu-k-%d", testdb.FixturePrefix, time.Now().UnixNano())
	fixtureModelRun(t, admin, id, "cluster", "kmeans",
		`{"k":4,"silhouette":0.37,"as_of":"2011-12-09","silhouette_by_k":[{"k":3,"silhouette":0.33},{"k":4,"silhouette":0.37},{"k":5,"silhouette":0.31}]}`, 9)
	fixtureClusterRows(t, admin, id, [][]any{{0, "loyal", 2, 100.0, 1.0, 1.0, "2.00", 100.0}})
	got, err := s.CustomerClusters(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(got.SilhouetteByK) != 3 || got.SilhouetteByK[1].K != 4 || got.SilhouetteByK[1].Silhouette != 0.37 {
		t.Fatalf("silhouetteByK: %+v", got.SilhouetteByK)
	}
}
