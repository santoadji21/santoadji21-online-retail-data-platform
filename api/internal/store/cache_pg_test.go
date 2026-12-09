package store_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"capstone/bi-api/internal/store"
	"capstone/bi-api/internal/testdb"
)

// Menguji PgRunStatus yang nyata (role bi_readonly) terhadap baris fixture ber-prefix unik.
// Baris SUCCESS fixture diberi finished_at beberapa detik di masa depan: tes token butuh fixture
// menjadi SUCCESS terbaru di atas baris nyata (finished_at <= now()), dan offset 1..4 detik mengatur
// urutan antar-fixture. Offset dibuat sekecil mungkin; sisa run terputus disapu TestMain.
func TestPgRunStatus(t *testing.T) {
	pool, _ := testdb.Pool(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	ps := store.PgRunStatus{Pool: pool}
	prefix := fmt.Sprintf("%scache-%d", testdb.FixturePrefix, time.Now().UnixNano())
	t.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DELETE FROM ops.pipeline_run_log WHERE run_id LIKE $1", prefix+"%"); err != nil {
			t.Errorf("cleanup fixture gagal (baris masa depan bisa mencemari tes lain): %v", err)
		}
	})
	insert := func(runID, status, started, finished string) {
		t.Helper()
		if _, err := admin.Exec(ctx, fmt.Sprintf(
			`INSERT INTO ops.pipeline_run_log(run_id, task, status, started_at, finished_at, details)
			 VALUES ($1, 'cache_test', $2, %s, %s, '{}'::jsonb)`, started, finished), runID, status); err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	base, err := ps.RunState(ctx)
	if err != nil {
		t.Fatalf("binding interval/query gagal: %v", err)
	}
	if base.Running {
		t.Skip("ada run RUNNING asli: tes status dilewati agar tidak ambigu")
	}

	realRunning := func() bool {
		var n int
		if err := admin.QueryRow(ctx, `SELECT count(*) FROM ops.pipeline_run_log WHERE status='RUNNING' AND run_id NOT LIKE $1`, prefix+"%").Scan(&n); err != nil {
			t.Errorf("cek run RUNNING asli gagal: %v", err)
		}
		return n > 0
	}

	// RUNNING lebih tua dari 6 jam = run mati, bukan Running.
	insert(prefix+"-old", "RUNNING", "now() - interval '7 hours'", "NULL")
	if st, err := ps.RunState(ctx); err != nil || st.Running {
		if err == nil && realRunning() {
			t.Skip("run RUNNING asli mulai selama tes")
		}
		t.Fatalf("RUNNING > 6 jam tidak boleh dianggap aktif: %+v err=%v", st, err)
	}
	// RUNNING segar -> Running.
	insert(prefix+"-fresh", "RUNNING", "now() - interval '1 second'", "NULL")
	if st, err := ps.RunState(ctx); err != nil || !st.Running {
		t.Fatalf("RUNNING segar harus Running: %+v err=%v", st, err)
	}
	if _, err := admin.Exec(ctx, "DELETE FROM ops.pipeline_run_log WHERE run_id = $1", prefix+"-fresh"); err != nil {
		t.Fatal(err)
	}

	// Token = baris SUCCESS terbaru menurut finished_at.
	insert(prefix+"-a", "SUCCESS", "now() + interval '1 second'", "now() + interval '1 second'")
	insert(prefix+"-b", "SUCCESS", "now() + interval '2 seconds'", "now() + interval '2 seconds'")
	insert(prefix+"-c", "FAILED", "now() + interval '3 seconds'", "now() + interval '3 seconds'") // bukan SUCCESS
	st, err := ps.RunState(ctx)
	if err == nil && st.Running && realRunning() {
		t.Skip("run RUNNING asli mulai selama tes")
	}
	if err != nil || st.Running || !strings.HasPrefix(st.LatestSuccess, prefix+"-b@") {
		t.Fatalf("token harus run -b: %+v err=%v", st, err)
	}
	// run_id sama selesai lagi lebih lambat -> token berubah.
	before := st.LatestSuccess
	insert(prefix+"-b", "SUCCESS", "now() + interval '4 seconds'", "now() + interval '4 seconds'")
	st, err = ps.RunState(ctx)
	if err != nil || st.LatestSuccess == before || !strings.HasPrefix(st.LatestSuccess, prefix+"-b@") {
		t.Fatalf("token harus berubah untuk run_id sama: before=%s now=%+v err=%v", before, st, err)
	}
}

// Marker stabil bila tidak ada baris berubah, dan bergerak saat ada baris run baru berstatus apa pun
// (termasuk FAILED: run yang mulai lalu gagal tidak mengubah token SUCCESS maupun Running).
func TestPgRunStatusMarker(t *testing.T) {
	pool, _ := testdb.Pool(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	ps := store.PgRunStatus{Pool: pool}
	runID := fmt.Sprintf("%smarker-%d", testdb.FixturePrefix, time.Now().UnixNano())
	t.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DELETE FROM ops.pipeline_run_log WHERE run_id = $1", runID); err != nil {
			t.Errorf("cleanup fixture gagal: %v", err)
		}
	})
	a, err := ps.RunState(ctx)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := ps.RunState(ctx)
	if a != b {
		t.Skipf("data run berubah di antara dua pembacaan (pipeline asli aktif?): %+v vs %+v", a, b)
	}
	if _, err := admin.Exec(ctx, `INSERT INTO ops.pipeline_run_log(run_id, task, status, started_at, finished_at, details)
		VALUES ($1, 'marker', 'FAILED', now() - interval '1 minute', now(), '{}'::jsonb)`, runID); err != nil {
		t.Fatal(err)
	}
	c, err := ps.RunState(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if c.Marker == a.Marker {
		t.Fatalf("marker harus bergerak setelah baris FAILED: %s", c.Marker)
	}
	if c.LatestSuccess != a.LatestSuccess || c.Running != a.Running {
		t.Skip("state lain berubah bersamaan (pipeline asli aktif?)")
	}
}
