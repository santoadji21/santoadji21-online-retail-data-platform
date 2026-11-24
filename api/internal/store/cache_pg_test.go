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
// Baris SUCCESS fixture diberi finished_at jauh di masa depan agar pasti terbaru tanpa menyentuh baris asli.
func TestPgRunStatus(t *testing.T) {
	pool, _ := testdb.Pool(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	ps := store.PgRunStatus{Pool: pool}
	prefix := fmt.Sprintf("bi-test-cache-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		_, _ = admin.Exec(context.Background(), "DELETE FROM ops.pipeline_run_log WHERE run_id LIKE $1", prefix+"%")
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

	// RUNNING lebih tua dari 6 jam = run mati, bukan Running.
	insert(prefix+"-old", "RUNNING", "now() - interval '7 hours'", "NULL")
	if st, err := ps.RunState(ctx); err != nil || st.Running {
		t.Fatalf("RUNNING > 6 jam tidak boleh dianggap aktif: %+v err=%v", st, err)
	}
	// RUNNING segar -> Running.
	insert(prefix+"-fresh", "RUNNING", "now() - interval '5 minutes'", "NULL")
	if st, err := ps.RunState(ctx); err != nil || !st.Running {
		t.Fatalf("RUNNING segar harus Running: %+v err=%v", st, err)
	}
	if _, err := admin.Exec(ctx, "DELETE FROM ops.pipeline_run_log WHERE run_id = $1", prefix+"-fresh"); err != nil {
		t.Fatal(err)
	}

	// Token = baris SUCCESS terbaru menurut finished_at.
	insert(prefix+"-a", "SUCCESS", "now() + interval '1000 days'", "now() + interval '1000 days'")
	insert(prefix+"-b", "SUCCESS", "now() + interval '1001 days'", "now() + interval '1001 days'")
	insert(prefix+"-c", "FAILED", "now() + interval '1002 days'", "now() + interval '1002 days'") // bukan SUCCESS
	st, err := ps.RunState(ctx)
	if err != nil || st.Running || !strings.HasPrefix(st.LatestSuccess, prefix+"-b@") {
		t.Fatalf("token harus run -b: %+v err=%v", st, err)
	}
	// run_id sama selesai lagi lebih lambat -> token berubah.
	before := st.LatestSuccess
	insert(prefix+"-b", "SUCCESS", "now() + interval '1003 days'", "now() + interval '1003 days'")
	st, err = ps.RunState(ctx)
	if err != nil || st.LatestSuccess == before || !strings.HasPrefix(st.LatestSuccess, prefix+"-b@") {
		t.Fatalf("token harus berubah untuk run_id sama: before=%s now=%+v err=%v", before, st, err)
	}
}
