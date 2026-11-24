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

// AdminPool membuka pool dengan POSTGRES_DSN (admin) untuk menyiapkan/membersihkan fixture tes.
// Dipakai HANYA di tes; API tidak pernah memakainya. Tes dilewati bila DSN tidak tersedia.
func AdminPool(t testing.TB) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("POSTGRES_DSN")
	if dsn == "" {
		t.Skip("tes fixture dilewati: POSTGRES_DSN (admin) tidak diset. Jalankan lewat `make api-test` dengan .env terisi.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err == nil {
		err = pool.Ping(ctx)
	}
	if err != nil {
		t.Skipf("tes fixture dilewati: tidak bisa terhubung dengan POSTGRES_DSN (%T).", err)
	}
	t.Cleanup(pool.Close)
	return pool
}
