package store_test

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"capstone/bi-api/internal/testdb"
)

// TestMain menyapu baris fixture "bi-test-%" dari ops.pipeline_run_log, ops.dq_results dan ops.reject_reasons
// sebelum dan sesudah suite. Sapuan awal membersihkan sisa run tes yang terputus (Ctrl-C, panic,
// timeout) sehingga sisa itu tidak menetap di halaman Pipeline & DQ atau mengunci token cache.
// Tanpa POSTGRES_DSN (admin) sapuan tidak dilakukan; tes fixture sendiri dilewati lewat testdb.AdminPool.
func TestMain(m *testing.M) {
	sweep := func(when string) bool {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		pool, err := testdb.OpenAdmin(ctx)
		if err != nil {
			fmt.Fprintf(os.Stderr, "sapuan fixture %s dilewati: admin DB tidak terjangkau (%T)\n", when, err)
			return true
		}
		if pool == nil {
			return true // POSTGRES_DSN tidak diset
		}
		defer pool.Close()
		n, err := testdb.SweepFixtures(ctx, pool)
		if err != nil {
			fmt.Fprintf(os.Stderr, "sapuan fixture %s gagal: %v\n", when, err)
			return false
		}
		if n > 0 {
			fmt.Fprintf(os.Stderr, "sapuan fixture %s: %d baris bi-test-%% dihapus\n", when, n)
		}
		return true
	}
	if !sweep("awal") {
		os.Exit(1)
	}
	code := m.Run()
	if !sweep("akhir") && code == 0 {
		code = 1
	}
	os.Exit(code)
}

// Sapuan menghapus baris bi-test-% di ketiga tabel ops, dan tidak menyentuh baris lain.
func TestSweepFixturesRemovesStrayRows(t *testing.T) {
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	stray := fmt.Sprintf("%ssweep-%d", testdb.FixturePrefix, time.Now().UnixNano())
	t.Cleanup(func() {
		for _, tbl := range []string{"ops.pipeline_run_log", "ops.dq_results", "ops.reject_reasons"} {
			if _, err := admin.Exec(context.Background(), "DELETE FROM "+tbl+" WHERE run_id = $1", stray); err != nil {
				t.Errorf("cleanup %s gagal: %v", tbl, err)
			}
		}
	})
	countOthers := func() int {
		t.Helper()
		var n int
		if err := admin.QueryRow(ctx, `SELECT (SELECT count(*) FROM ops.pipeline_run_log WHERE run_id NOT LIKE 'bi-test-%')
			+ (SELECT count(*) FROM ops.dq_results WHERE run_id NOT LIKE 'bi-test-%')
			+ (SELECT count(*) FROM ops.reject_reasons WHERE run_id NOT LIKE 'bi-test-%')`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	others := countOthers()
	if _, err := admin.Exec(ctx, `INSERT INTO ops.pipeline_run_log(run_id, task, status, started_at, finished_at)
		VALUES ($1, 'sweep', 'RUNNING', now(), NULL)`, stray); err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, `INSERT INTO ops.dq_results(run_id, check_name, status) VALUES ($1, 'sweep', 'FAIL')`, stray); err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, `INSERT INTO ops.reject_reasons(run_id, reason, rows) VALUES ($1, 'sweep', 1)`, stray); err != nil {
		t.Fatal(err)
	}
	n, err := testdb.SweepFixtures(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	if n < 3 {
		t.Fatalf("sapuan menghapus %d baris, want >= 3", n)
	}
	var left int
	if err := admin.QueryRow(ctx, `SELECT (SELECT count(*) FROM ops.pipeline_run_log WHERE run_id LIKE 'bi-test-%')
		+ (SELECT count(*) FROM ops.dq_results WHERE run_id LIKE 'bi-test-%')
		+ (SELECT count(*) FROM ops.reject_reasons WHERE run_id LIKE 'bi-test-%')`).Scan(&left); err != nil {
		t.Fatal(err)
	}
	if left != 0 {
		t.Fatalf("masih ada %d baris bi-test-%% setelah sapuan", left)
	}
	if got := countOthers(); got != others {
		t.Fatalf("sapuan menyentuh baris non-fixture: %d -> %d", others, got)
	}
}
