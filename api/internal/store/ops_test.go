package store_test

import (
	"context"
	"fmt"
	"strconv"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

func intp(n int) *int { return &n }

func newStore(t *testing.T) *store.Store {
	pool, _ := testdb.Pool(t)
	return &store.Store{Pool: pool}
}

// fixtureRun menyisipkan baris sebagai admin pada run_id uji ("bi-test-..."), dan menghapusnya saat
// tes selesai (sisa run yang terputus disapu TestMain). Tidak pernah menyentuh baris run nyata.
//
// started_at = now() + (1 + offset) DETIK. Offset masa depan kecil ini perlu: tes memeriksa bahwa
// fixture menjadi run terbaru (urutan pipelineRuns dan pilihan default dataQuality) di atas baris run
// nyata, yang started_at-nya <= now(). offset (detik) mengatur urutan antar-fixture dalam satu tes.
// Sebelumnya offset 60+ menit: sisa baris yang tidak terhapus tampil sebagai "Run terbaru" palsu dan
// RUNNING palsu mematikan cache berjam-jam.
type logRow struct {
	task, status, details string
	finished              bool
	offsetSec             int
}

func fixtureRun(t *testing.T, admin *pgxpool.Pool, name string, rows []logRow, dq [][3]string) string {
	t.Helper()
	runID := fmt.Sprintf("%s%s-%d", testdb.FixturePrefix, name, time.Now().UnixNano())
	ctx := context.Background()
	t.Cleanup(func() {
		c := context.Background()
		for _, tbl := range []string{"ops.pipeline_run_log", "ops.dq_results"} {
			if _, err := admin.Exec(c, "DELETE FROM "+tbl+" WHERE run_id = $1", runID); err != nil {
				t.Errorf("cleanup fixture %s gagal: %v", tbl, err)
			}
		}
	})
	for _, r := range rows {
		_, err := admin.Exec(ctx,
			`INSERT INTO ops.pipeline_run_log(run_id, task, status, started_at, finished_at, details)
			 VALUES ($1, $2, $3, now() + make_interval(secs => 1 + $4::int),
			         CASE WHEN $5 THEN now() + make_interval(secs => 2 + $4::int) END, $6::jsonb)`,
			runID, r.task, r.status, r.offsetSec, r.finished, r.details)
		if err != nil {
			t.Fatalf("fixture log: %v", err)
		}
	}
	for _, d := range dq {
		_, err := admin.Exec(ctx,
			"INSERT INTO ops.dq_results(run_id, check_name, status, expected, actual) VALUES ($1,$2,$3,$4::numeric,$5::numeric)",
			runID, d[0], d[1], nullable(d[2]), nullable(d[2]))
		if err != nil {
			t.Fatalf("fixture dq: %v", err)
		}
	}
	return runID
}

func nullable(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func TestPipelineRunsMatchesLog(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	var total int
	if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM ops.pipeline_run_log").Scan(&total); err != nil {
		t.Fatal(err)
	}
	for _, n := range []int{1, 7, 100} {
		got, err := s.PipelineRuns(ctx, intp(n))
		if err != nil {
			t.Fatal(err)
		}
		want := min(n, total)
		if len(got) != want {
			t.Fatalf("last=%d: %d baris, want %d", n, len(got), want)
		}
		rows, err := s.Pool.Query(ctx,
			"SELECT run_id, task FROM ops.pipeline_run_log ORDER BY started_at DESC, run_id DESC, task DESC LIMIT $1", want)
		if err != nil {
			t.Fatal(err)
		}
		i := 0
		for rows.Next() {
			var rid, task string
			if err := rows.Scan(&rid, &task); err != nil {
				t.Fatal(err)
			}
			if got[i].RunID != rid || got[i].Task != task {
				t.Fatalf("last=%d baris %d: (%s,%s), want (%s,%s)", n, i, got[i].RunID, got[i].Task, rid, task)
			}
			i++
		}
		rows.Close()
	}
}

func TestPipelineRunSummaryFromCleanTask(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	id := fixtureRun(t, admin, "sum", []logRow{
		{"build_silver", "SUCCESS", `{"bronze": 100, "silver": 93, "quarantine": 7}`, true, 0},
		{"reconcile", "SUCCESS", `{"bronze": 5}`, true, 1}, // bukan task clean: tidak boleh jadi bronze
	}, nil)
	got, err := s.PipelineRuns(ctx, intp(100))
	if err != nil {
		t.Fatal(err)
	}
	seen := 0
	for _, r := range got {
		if r.RunID != id {
			continue
		}
		seen++
		switch r.Task {
		case "build_silver":
			if r.Bronze == nil || r.Silver == nil || r.Quarantine == nil ||
				*r.Bronze != 100 || *r.Silver != 93 || *r.Quarantine != 7 {
				t.Fatalf("ringkasan salah: %+v", r)
			}
			if *r.Bronze != *r.Silver+*r.Quarantine {
				t.Fatal("bronze != silver + quarantine")
			}
			if r.FinishedAt == nil {
				t.Fatal("finishedAt harus terisi untuk SUCCESS")
			}
		case "reconcile":
			if r.Bronze != nil || r.Silver != nil || r.Quarantine != nil {
				t.Fatalf("task non-clean harus null: %+v", r)
			}
		}
	}
	if seen != 2 {
		t.Fatalf("baris fixture ditemukan %d, want 2", seen)
	}
	// Data nyata: setiap run clean SUCCESS terekonsiliasi dan sama dengan details.
	for _, r := range got {
		if r.Task != "build_silver" || r.Status != "SUCCESS" || r.RunID == id {
			continue
		}
		if r.Bronze == nil || r.Silver == nil || r.Quarantine == nil || *r.Bronze != *r.Silver+*r.Quarantine {
			t.Fatalf("run nyata %s tidak terekonsiliasi: %+v", r.RunID, r)
		}
		var bronze string
		if err := s.Pool.QueryRow(ctx,
			"SELECT details->>'bronze' FROM ops.pipeline_run_log WHERE run_id=$1 AND task=$2", r.RunID, r.Task).Scan(&bronze); err != nil {
			t.Fatal(err)
		}
		if bronze != strconv.Itoa(*r.Bronze) {
			t.Fatalf("bronze %d != details %s", *r.Bronze, bronze)
		}
	}
}

func TestLastIsClamped(t *testing.T) {
	s := newStore(t)
	ctx := context.Background()
	var total int
	if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM ops.pipeline_run_log").Scan(&total); err != nil {
		t.Fatal(err)
	}
	cases := map[int]int{0: min(1, total), -5: min(1, total), 10000: min(100, total)}
	for in, want := range cases {
		got, err := s.PipelineRuns(ctx, intp(in))
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != want {
			t.Fatalf("last=%d: %d baris, want %d", in, len(got), want)
		}
	}
	if store.ClampLast(0) != 1 || store.ClampLast(10000) != 100 || store.ClampLast(50) != 50 {
		t.Fatal("ClampLast salah")
	}
	if got, _ := s.PipelineRuns(ctx, nil); len(got) != min(10, total) {
		t.Fatalf("default last harus 10, dapat %d", len(got))
	}
}

func TestDataQualityDefaultsToLatestRunWithRows(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	id := fixtureRun(t, admin, "dq", []logRow{
		{"reconcile", "SUCCESS", `{"checks": 2}`, true, 0},
		{"notify_run", "RUNNING", `{}`, false, 5}, // run lebih baru tanpa baris DQ tidak boleh dipilih
	}, [][3]string{{"revenue_match", "PASS", "123.45"}, {"row_count", "FAIL", ""}})
	// run tanpa baris DQ yang lebih baru
	fixtureRun(t, admin, "nodq", []logRow{{"reconcile", "RUNNING", `{}`, false, 10}}, nil)

	got, err := s.DataQuality(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("%d baris, want 2: %+v", len(got), got)
	}
	for _, r := range got {
		if r.RunID != id {
			t.Fatalf("runId = %s, want %s", r.RunID, id)
		}
	}
	byName := map[string]string{}
	for _, r := range got {
		v := "<nil>"
		if r.Expected != nil {
			v = *r.Expected
		}
		byName[r.CheckName] = r.Status + "/" + v
	}
	if byName["revenue_match"] != "PASS/123.45" || byName["row_count"] != "FAIL/<nil>" {
		t.Fatalf("isi salah: %v", byName)
	}
	// runId eksplisit
	exp, err := s.DataQuality(ctx, &id)
	if err != nil || len(exp) != 2 {
		t.Fatalf("runId eksplisit: %v %d", err, len(exp))
	}
}

// Hasil dataQuality dibatasi MaxDQRows walau satu run punya lebih banyak baris.
func TestDataQualityResultCapped(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	var dq [][3]string
	for i := 0; i < store.MaxDQRows+50; i++ {
		dq = append(dq, [3]string{fmt.Sprintf("check_%04d", i), "PASS", "1"})
	}
	id := fixtureRun(t, admin, "dqcap", []logRow{{"reconcile", "SUCCESS", `{}`, true, 0}}, dq)
	got, err := s.DataQuality(context.Background(), &id)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != store.MaxDQRows {
		t.Fatalf("%d baris, want %d", len(got), store.MaxDQRows)
	}
}

func TestDataQualityUnknownRunIdEmpty(t *testing.T) {
	s := newStore(t)
	id := "tidak-ada"
	got, err := s.DataQuality(context.Background(), &id)
	if err != nil {
		t.Fatal(err)
	}
	if got == nil || len(got) != 0 {
		t.Fatalf("want slice kosong non-nil, got %#v", got)
	}
}

func TestLatestRunRunningOrFailedDoesNotBreak(t *testing.T) {
	s := newStore(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	running := fixtureRun(t, admin, "run", []logRow{{"ingest_bronze", "RUNNING", `{}`, false, 5}}, nil)
	failed := fixtureRun(t, admin, "fail", []logRow{
		{"build_silver", "FAILED", `{"error": "StageFailed: x"}`, true, 6}}, nil)

	got, err := s.PipelineRuns(ctx, intp(100))
	if err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	for _, r := range got {
		switch r.RunID {
		case running:
			found["running"] = true
			if r.Status != "RUNNING" || r.FinishedAt != nil || r.Bronze != nil {
				t.Fatalf("RUNNING salah: %+v", r)
			}
		case failed:
			found["failed"] = true
			if r.Status != "FAILED" || r.Bronze != nil || r.Silver != nil || r.Quarantine != nil {
				t.Fatalf("FAILED salah: %+v", r)
			}
		}
	}
	if len(found) != 2 {
		t.Fatalf("baris fixture tidak muncul: %v", found)
	}
	dq, err := s.DataQuality(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(dq) == 0 {
		t.Fatal("dataQuality default kosong padahal ada run nyata dengan baris DQ")
	}
	for _, r := range dq {
		if r.RunID == running || r.RunID == failed {
			t.Fatal("run RUNNING/FAILED tanpa DQ tidak boleh terpilih")
		}
	}
}
