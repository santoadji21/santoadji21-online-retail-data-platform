// Package db membuat pool pgx untuk role read-only.
package db

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/config"
)

const (
	connectTimeout   = 5 * time.Second
	statementTimeout = "8000" // ms; di bawah timeout request HTTP (10 dtk) agar DB menyerah lebih dulu
	maxConns         = 8
)

// NewPool membuka pool. Tidak ada tracer/logger query, jadi argumen dan baris tidak pernah tercatat.
func NewPool(ctx context.Context, cfg config.Config) (*pgxpool.Pool, error) {
	cc, err := pgx.ParseConfig("")
	if err != nil {
		return nil, err
	}
	cc.Host = cfg.DBHost
	cc.Port = uint16(cfg.DBPort)
	cc.Database = cfg.DBName
	cc.User = config.DBUser
	cc.Password = cfg.DBPassword
	cc.ConnectTimeout = connectTimeout
	cc.TLSConfig = nil
	cc.Fallbacks = nil
	cc.RuntimeParams["statement_timeout"] = statementTimeout
	cc.RuntimeParams["default_transaction_read_only"] = "on"
	cc.RuntimeParams["application_name"] = "bi-api"

	pc, err := pgxpool.ParseConfig("")
	if err != nil {
		return nil, err
	}
	pc.ConnConfig = cc
	pc.MaxConns = maxConns
	pc.MaxConnLifetime = time.Hour
	pc.MaxConnIdleTime = 5 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}
