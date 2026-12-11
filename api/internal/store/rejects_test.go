package store_test

import (
	"context"
	"errors"
	"fmt"
	"math"
	"regexp"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

// fixtureRejects menyisipkan baris ops.reject_reasons (admin) untuk runID fixture; dihapus saat tes
// selesai (sisa run terputus disapu TestMain lewat testdb.SweepFixtures).
func fixtureRejects(t *testing.T, admin *pgxpool.Pool, runID string, rows [][4]string) {
	t.Helper()
	if len(runID) < len(testdb.FixturePrefix) || runID[:len(testdb.FixturePrefix)] != testdb.FixturePrefix {
		t.Fatalf("runID fixture harus berawalan %s", testdb.FixturePrefix)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DELETE FROM ops.reject_reasons WHERE run_id = $1", runID); err != nil {
			t.Errorf("cleanup reject_reasons gagal: %v", err)
		}
	})
	for _, r := range rows {
		if _, err := admin.Exec(context.Background(),
			`INSERT INTO ops.reject_reasons(run_id, reason, rows, quantity, revenue) VALUES ($1, $2, $3::bigint, $4::numeric, $5::numeric)`,
			runID, r[0], r[1], nullable(r[2]), nullable(r[3])); err != nil {
			t.Fatalf("fixture reject: %v", err)
		}
	}
}

var twoDecimals = regexp.MustCompile(`^-?\d+\.\d{2}$`)

// Run terbaru yang punya rincian dipilih secara bawaan (bukan run lebih baru tanpa rincian); angka
// bronze/silver/quarantine dari baris build_silver; urut rows turun; sharePct ~100; revenue 2 desimal.
func TestRejectReasonsLatestRunWithRows(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	id := fixtureRun(t, admin, "rej", []logRow{
		{"build_silver", "SUCCESS", `{"bronze": 100, "silver": 90, "quarantine": 10}`, true, 0},
		{"reconcile", "SUCCESS", `{"checks": 3}`, true, 1},
	}, nil)
	fixtureRejects(t, admin, id, [][4]string{
		{"missing_customer_id", "6", "12", "30.123456"},
		{"duplicate_row", "3", "3", "-4.505000"},
		{"cancelled_invoice", "1", "", ""},
	})
	// Run lebih baru tanpa rincian tidak boleh dipilih sebagai bawaan.
	fixtureRun(t, admin, "rejnone", []logRow{{"build_silver", "SUCCESS", `{"bronze": 5, "silver": 5, "quarantine": 0}`, true, 10}}, nil)

	got, err := s.RejectReasons(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if got.RunID != id || !got.DetailRecorded {
		t.Fatalf("run bawaan = %s (detail %v), want %s", got.RunID, got.DetailRecorded, id)
	}
	if got.Bronze == nil || *got.Bronze != 100 || got.Silver == nil || *got.Silver != 90 || got.Quarantine == nil || *got.Quarantine != 10 {
		t.Fatalf("bronze/silver/quarantine: %v %v %v", got.Bronze, got.Silver, got.Quarantine)
	}
	wantOrder := []string{"missing_customer_id", "duplicate_row", "cancelled_invoice"}
	wantShare := []float64{60, 30, 10}
	if len(got.Reasons) != 3 {
		t.Fatalf("%d alasan, want 3", len(got.Reasons))
	}
	share, rows := 0.0, 0
	for i, r := range got.Reasons {
		if r.Reason != wantOrder[i] || math.Abs(r.SharePct-wantShare[i]) > 1e-9 {
			t.Fatalf("alasan %d: %+v, want %s %.0f%%", i, *r, wantOrder[i], wantShare[i])
		}
		share += r.SharePct
		rows += r.Rows
	}
	if math.Abs(share-100) > 1e-9 || rows != 10 {
		t.Fatalf("sharePct total %v, rows %d", share, rows)
	}
	if r := got.Reasons[0]; r.Revenue == nil || *r.Revenue != "30.12" || r.Quantity == nil || *r.Quantity != "12" {
		t.Fatalf("revenue/quantity: %+v", *r)
	}
	if r := got.Reasons[1]; r.Revenue == nil || !twoDecimals.MatchString(*r.Revenue) || *r.Revenue != "-4.51" {
		t.Fatalf("revenue negatif 2 desimal: %v", r.Revenue)
	}
	if r := got.Reasons[2]; r.Revenue != nil || r.Quantity != nil {
		t.Fatalf("NULL harus tetap null: %+v", *r)
	}
	// runId eksplisit memberi hasil yang sama.
	exp, err := s.RejectReasons(ctx, &id)
	if err != nil || exp.RunID != id || len(exp.Reasons) != 3 {
		t.Fatalf("runId eksplisit: %v %+v", err, exp)
	}
}

// Run yang ada di log tetapi tanpa rincian: detailRecorded=false, reasons [] (bukan galat, bukan nol palsu).
func TestRejectReasonsRunWithoutDetail(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	id := fixtureRun(t, admin, "rejold", []logRow{{"build_silver", "SUCCESS", `{"bronze": 50, "silver": 40, "quarantine": 10}`, true, 0}}, nil)
	got, err := s.RejectReasons(context.Background(), &id)
	if err != nil {
		t.Fatal(err)
	}
	if got.DetailRecorded || got.Reasons == nil || len(got.Reasons) != 0 || got.RunID != id {
		t.Fatalf("want detailRecorded=false, reasons=[]: %+v", got)
	}
	if got.Quarantine == nil || *got.Quarantine != 10 {
		t.Fatalf("rejected dari log: %v", got.Quarantine)
	}
	// Run tanpa baris build_silver: bronze/silver/quarantine null.
	id2 := fixtureRun(t, admin, "rejrec", []logRow{{"reconcile", "SUCCESS", `{"checks": 1}`, true, 0}}, nil)
	got, err = s.RejectReasons(context.Background(), &id2)
	if err != nil || got.Bronze != nil || got.Silver != nil || got.Quarantine != nil || got.DetailRecorded {
		t.Fatalf("tanpa build_silver: %v %+v", err, got)
	}
}

func TestRejectReasonsUnknownRun(t *testing.T) {
	s := newStore(t)
	id := fmt.Sprintf("%stidak-ada-%d", testdb.FixturePrefix, time.Now().UnixNano())
	got, err := s.RejectReasons(context.Background(), &id)
	if !isBadInput(err) || got != nil {
		t.Fatalf("run tak dikenal: want BAD_USER_INPUT, got %v %+v", err, got)
	}
}

// Data asli (hanya baca): run non-fixture terbaru yang punya rincian (urutan sama dengan pilihan bawaan
// store: started_at log terbaru, run tanpa log di akhir). Jumlah rows = rejected log bila ada, dan
// raw - processed = rejected bila ketiganya ada. Skip HANYA bila tidak ada run non-fixture berincian.
func TestRejectReasonsRealRun(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	var id string
	err := s.Pool.QueryRow(ctx, `
SELECT rr.run_id FROM ops.reject_reasons rr
LEFT JOIN ops.pipeline_run_log l ON l.run_id = rr.run_id
WHERE rr.run_id NOT LIKE 'bi-test-%'
GROUP BY rr.run_id
ORDER BY max(l.started_at) DESC NULLS LAST, rr.run_id DESC
LIMIT 1`).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		t.Skip("tidak ada run non-fixture dengan baris di ops.reject_reasons")
	}
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("run nyata: %s", id)
	got, err := s.RejectReasons(ctx, &id)
	if err != nil {
		t.Fatal(err)
	}
	rows, share := 0, 0.0
	for _, r := range got.Reasons {
		rows += r.Rows
		share += r.SharePct
		if r.Revenue == nil || !twoDecimals.MatchString(*r.Revenue) {
			t.Fatalf("%s revenue bukan 2 desimal: %v", r.Reason, r.Revenue)
		}
	}
	if !got.DetailRecorded || len(got.Reasons) == 0 || math.Abs(share-100) > 1e-9 {
		t.Fatalf("detail %v, %d alasan, share %v", got.DetailRecorded, len(got.Reasons), share)
	}
	if got.Quarantine != nil && rows != *got.Quarantine {
		t.Fatalf("sum rows %d != rejected log %d", rows, *got.Quarantine)
	}
	if got.Bronze != nil && got.Silver != nil && got.Quarantine != nil && *got.Bronze-*got.Silver != *got.Quarantine {
		t.Fatalf("raw %d - processed %d != rejected %d", *got.Bronze, *got.Silver, *got.Quarantine)
	}
	t.Logf("raw=%v processed=%v rejected=%v sum(rows)=%d alasan=%d", derefInt(got.Bronze), derefInt(got.Silver), derefInt(got.Quarantine), rows, len(got.Reasons))
}

func derefInt(p *int) any {
	if p == nil {
		return nil
	}
	return *p
}

// DB tanpa run sama sekali tidak bisa dibuat di DB hidup; kode galatnya diuji lewat fungsinya: BAD_USER_INPUT
// dengan pesan yang diteruskan ke klien, dan tiap panggilan memberi galat baru (gqlgen mengisi Path).
func TestRejectReasonsNoRunsError(t *testing.T) {
	a, b := store.ErrNoRunsForTest(), store.ErrNoRunsForTest()
	var ge *gqlerror.Error
	if !isBadInput(a) || !errors.As(a, &ge) || ge.Message != "belum ada run dengan rincian penolakan" {
		t.Fatalf("want BAD_USER_INPUT 'belum ada run dengan rincian penolakan', got %v", a)
	}
	if a == b {
		t.Fatal("galat harus baru tiap panggilan")
	}
}
