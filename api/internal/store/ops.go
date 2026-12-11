// Package store berisi query baca ke schema ops dan gold lewat pool role bi_readonly.
// Semua parameter di-bind, ctx selalu diteruskan ke DB, angka numeric dibaca sebagai teks.
package store

import (
	"context"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/graph/model"
)

const (
	DefaultLast = 10
	MaxLast     = 100
	// MaxDQRows membatasi hasil dataQuality per run (satu run nyata hanya belasan cek).
	MaxDQRows = 2 * MaxLast
)

type Store struct{ Pool *pgxpool.Pool }

// ClampLast membatasi jumlah baris ke rentang 1..MaxLast.
func ClampLast(n int) int {
	return min(max(n, 1), MaxLast)
}

// PipelineRuns mengembalikan baris ops.pipeline_run_log terbaru lebih dulu. bronze/silver/quarantine
// hanya terisi untuk task build_silver bila details memuat bilangan bulat.
func (s *Store) PipelineRuns(ctx context.Context, last *int) ([]*model.PipelineRun, error) {
	n := DefaultLast
	if last != nil {
		n = ClampLast(*last)
	}
	const q = `
SELECT run_id, task, status, started_at, finished_at,
       CASE WHEN task = 'build_silver' AND jsonb_typeof(details->'bronze') = 'number' THEN details->>'bronze' END,
       CASE WHEN task = 'build_silver' AND jsonb_typeof(details->'silver') = 'number' THEN details->>'silver' END,
       CASE WHEN task = 'build_silver' AND jsonb_typeof(details->'quarantine') = 'number' THEN details->>'quarantine' END
FROM ops.pipeline_run_log
ORDER BY started_at DESC, run_id DESC, task DESC
LIMIT $1`
	rows, err := s.Pool.Query(ctx, q, n)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]*model.PipelineRun, 0, n)
	for rows.Next() {
		var r model.PipelineRun
		var started time.Time
		var finished *time.Time
		var bronze, silver, quarantine *string
		if err := rows.Scan(&r.RunID, &r.Task, &r.Status, &started, &finished, &bronze, &silver, &quarantine); err != nil {
			return nil, err
		}
		r.StartedAt = started.UTC().Format(time.RFC3339Nano)
		if finished != nil {
			f := finished.UTC().Format(time.RFC3339Nano)
			r.FinishedAt = &f
		}
		r.Bronze, r.Silver, r.Quarantine = atoi(bronze), atoi(silver), atoi(quarantine)
		out = append(out, &r)
	}
	return out, rows.Err()
}

// atoi mengubah teks bilangan bulat; bukan bilangan bulat -> nil.
func atoi(s *string) *int {
	if s == nil {
		return nil
	}
	v, err := strconv.Atoi(*s)
	if err != nil {
		return nil
	}
	return &v
}

// DataQuality mengembalikan ops.dq_results untuk runID, atau untuk run terbaru (menurut waktu mulai
// di pipeline_run_log) yang punya baris DQ bila runID nil atau kosong. Run tak dikenal -> slice kosong.
func (s *Store) DataQuality(ctx context.Context, runID *string) ([]*model.DqResult, error) {
	q := `
SELECT run_id, check_name, status, expected::text, actual::text
FROM ops.dq_results
WHERE run_id = COALESCE(NULLIF($1::text, ''), (
    SELECT d.run_id
    FROM ops.dq_results d
    JOIN ops.pipeline_run_log l ON l.run_id = d.run_id
    GROUP BY d.run_id
    ORDER BY max(l.started_at) DESC, d.run_id DESC
    LIMIT 1))
ORDER BY check_name
LIMIT ` + strconv.Itoa(MaxDQRows)
	rows, err := s.Pool.Query(ctx, q, runID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []*model.DqResult{}
	for rows.Next() {
		var r model.DqResult
		if err := rows.Scan(&r.RunID, &r.CheckName, &r.Status, &r.Expected, &r.Actual); err != nil {
			return nil, err
		}
		out = append(out, &r)
	}
	return out, rows.Err()
}
