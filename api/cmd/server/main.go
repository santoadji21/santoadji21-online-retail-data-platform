// Command server menjalankan API GraphQL BI (read-only) di 127.0.0.1:$BI_API_PORT.
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"capstone/bi-api/internal/config"
	"capstone/bi-api/internal/db"
	"capstone/bi-api/internal/graph"
	"capstone/bi-api/internal/store"
)

func main() {
	if err := run(); err != nil {
		log.Fatalf("server berhenti: %v", err)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("konfigurasi: %w", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		return fmt.Errorf("koneksi database: %w", err)
	}
	defer pool.Close()

	opts := graph.DefaultOptions(cfg)
	h := graph.NewServer(opts, graph.NewSchema(&graph.Resolver{Pool: pool, Cache: store.NewCache(store.PgRunStatus{Pool: pool})}),
		func(ctx context.Context) error { return pool.Ping(ctx) })

	srv := &http.Server{
		Addr:              fmt.Sprintf("127.0.0.1:%d", cfg.APIPort),
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      opts.RequestTimeout + 5*time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 16,
	}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()
	log.Printf("API BI mendengarkan di %s", srv.Addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
