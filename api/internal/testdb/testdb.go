// Package testdb menyediakan koneksi tes ke Postgres proyek lewat role bi_readonly.
package testdb

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/config"
	"capstone/bi-api/internal/db"
)

// Config membaca konfigurasi dari environment; tes dilewati bila tidak lengkap.
func Config(t testing.TB) config.Config {
	t.Helper()
	cfg, err := config.Load()
	if err != nil {
		t.Skipf("DB tes dilewati: konfigurasi environment tidak lengkap (%v). Jalankan lewat `make api-test`.", err)
	}
	return cfg
}

// Pool membuka pool API (role bi_readonly). Tes dilewati bila DB tidak terjangkau
// atau marts.fact_sales kosong (jalankan `make up` dan `make run` lebih dulu).
func Pool(t testing.TB) (*pgxpool.Pool, config.Config) {
	t.Helper()
	cfg := Config(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		t.Skipf("DB tes dilewati: tidak bisa terhubung ke Postgres proyek (%T). Jalankan `make up`.", err)
	}
	t.Cleanup(pool.Close)
	var n int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM marts.fact_sales").Scan(&n); err != nil {
		t.Skipf("DB tes dilewati: marts.fact_sales tidak bisa dibaca (%T). Jalankan `make run`.", err)
	}
	if n == 0 {
		t.Skip("DB tes dilewati: marts.fact_sales kosong. Jalankan `make run` lebih dulu.")
	}
	return pool, cfg
}

// FixturePrefix adalah awalan run_id untuk SEMUA baris fixture tes di tabel ops.
// SweepFixtures menghapus baris berawalan ini; jangan pakai awalan lain untuk fixture.
const FixturePrefix = "bi-test-"

// OpenAdmin membuka pool admin dari POSTGRES_DSN. Mengembalikan (nil, nil) bila DSN tidak diset.
func OpenAdmin(ctx context.Context) (*pgxpool.Pool, error) {
	dsn := os.Getenv("POSTGRES_DSN")
	if dsn == "" {
		return nil, nil
	}
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// SweepFixtures menghapus semua baris fixture (run_id LIKE 'bi-test-%') dari ops.dq_results,
// ops.reject_reasons dan ops.pipeline_run_log dalam satu transaksi, dan mengembalikan jumlah baris yang dihapus.
// Dipanggil TestMain sebelum dan sesudah suite agar sisa run tes yang terputus tidak menetap.
func SweepFixtures(ctx context.Context, admin *pgxpool.Pool) (int64, error) {
	tx, err := admin.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	for _, tbl := range []string{"ops.dq_results", "ops.reject_reasons", "ops.pipeline_run_log"} {
		tag, err := tx.Exec(ctx, "DELETE FROM "+tbl+" WHERE run_id LIKE $1", FixturePrefix+"%")
		if err != nil {
			return 0, err
		}
		total += tag.RowsAffected()
	}
	// Keluaran model ML: fixture memakai model_run_id/run_id berawalan sama; baris run nyata tidak disentuh.
	for _, t := range []struct{ tbl, col string }{
		{"marts.customer_churn_score", "model_run_id"},
		{"marts.customer_cluster_summary", "model_run_id"},
		{"ops.model_runs", "run_id"},
	} {
		tag, err := tx.Exec(ctx, "DELETE FROM "+t.tbl+" WHERE "+t.col+" LIKE $1", FixturePrefix+"%")
		if err != nil {
			return 0, err
		}
		total += tag.RowsAffected()
	}
	return total, tx.Commit(ctx)
}

// AdminPool membuka pool dengan POSTGRES_DSN (admin) untuk menyiapkan/membersihkan fixture tes.
// Dipakai HANYA di tes; API tidak pernah memakainya. Tes dilewati (terlihat di -v) bila DSN tidak tersedia.
func AdminPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	if os.Getenv("POSTGRES_DSN") == "" {
		t.Skip("tes fixture dilewati: POSTGRES_DSN (admin) tidak diset. Jalankan lewat `make api-test` dengan .env terisi.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := OpenAdmin(ctx)
	if err != nil {
		t.Skipf("tes fixture dilewati: tidak bisa terhubung dengan POSTGRES_DSN (%T).", err)
	}
	t.Cleanup(pool.Close)
	return pool
}
