package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"capstone/bi-api/internal/graph/model"
)

// MaxRejectReasons membatasi jumlah alasan per run (pipeline hanya punya tujuh alasan).
const MaxRejectReasons = 100

// errNoRuns: belum ada run sama sekali (ops.reject_reasons dan ops.pipeline_run_log kosong). Dikirim
// sebagai BAD_USER_INPUT agar pesannya sampai ke klien (seperti galat validasi lain), bukan INTERNAL
// generik. Fungsi, bukan variabel: gqlgen mengisi Path pada *gqlerror.Error, jadi tiap galat harus baru.
func errNoRuns() error { return badInput("belum ada run dengan rincian penolakan") }

// RejectReasons mengembalikan rincian penolakan per alasan untuk satu run.
//
//   - runID nil/kosong: run terbaru (menurut started_at maksimum di ops.pipeline_run_log; run tanpa baris
//     log di urutan akhir, seri dipecah run_id turun) yang punya baris di ops.reject_reasons. Bila tabel
//     itu kosong, jatuh ke run terbaru di pipeline_run_log dengan detailRecorded=false.
//   - runID dikenal bila ada di ops.pipeline_run_log ATAU ops.reject_reasons (run yang hanya menjalankan
//     tahap clean di luar run_all tidak punya baris log). Tidak dikenal di keduanya ->
//     BAD_USER_INPUT (padanan not-found; dataQuality sendiri mengembalikan daftar kosong).
//   - Run dikenal tanpa baris rincian -> detailRecorded=false dan reasons=[] (bukan galat, bukan nol palsu).
//     Run tanpa penolakan sama sekali juga tidak punya baris, jadi keduanya tidak bisa dibedakan.
//   - bronze/silver/quarantine dari baris task build_silver run itu (sama dengan pipelineRuns);
//     null bila tidak ada.
//   - sharePct = rows / jumlah rows semua alasan run itu x 100; revenue dibulatkan 2 desimal
//     (kolom sumber 6 desimal).
func (s *Store) RejectReasons(ctx context.Context, runID *string) (*model.RejectSummary, error) {
	id := ""
	if runID != nil {
		id = *runID
	}
	if id == "" {
		var err error
		if id, err = s.latestRejectRun(ctx); err != nil {
			return nil, err
		}
	}
	const head = `
SELECT EXISTS (SELECT 1 FROM ops.pipeline_run_log WHERE run_id = $1),
       EXISTS (SELECT 1 FROM ops.reject_reasons WHERE run_id = $1),
       c.bronze, c.silver, c.quarantine
FROM (SELECT 1) one
LEFT JOIN LATERAL (
  SELECT CASE WHEN jsonb_typeof(details->'bronze') = 'number' THEN details->>'bronze' END AS bronze,
         CASE WHEN jsonb_typeof(details->'silver') = 'number' THEN details->>'silver' END AS silver,
         CASE WHEN jsonb_typeof(details->'quarantine') = 'number' THEN details->>'quarantine' END AS quarantine
  FROM ops.pipeline_run_log
  WHERE run_id = $1 AND task = 'build_silver'
  ORDER BY started_at DESC
  LIMIT 1) c ON true`
	var inLog, hasDetail bool
	var bronze, silver, quarantine *string
	if err := s.Pool.QueryRow(ctx, head, id).Scan(&inLog, &hasDetail, &bronze, &silver, &quarantine); err != nil {
		return nil, err
	}
	if !inLog && !hasDetail {
		return nil, badInput("runId tidak dikenal")
	}
	out := &model.RejectSummary{
		RunID: id, Bronze: atoi(bronze), Silver: atoi(silver), Quarantine: atoi(quarantine),
		Reasons: []*model.RejectReason{}, DetailRecorded: hasDetail,
	}
	if !hasDetail {
		return out, nil
	}
	const q = `
SELECT reason, rows,
       CASE WHEN sum(rows) OVER () > 0 THEN (rows::numeric / sum(rows) OVER () * 100)::float8 ELSE 0 END,
       quantity::text, revenue::numeric(14,2)::text
FROM ops.reject_reasons
WHERE run_id = $1
ORDER BY rows DESC, reason COLLATE "C"
LIMIT $2`
	rows, err := s.Pool.Query(ctx, q, id, MaxRejectReasons)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var r model.RejectReason
		if err := rows.Scan(&r.Reason, &r.Rows, &r.SharePct, &r.Quantity, &r.Revenue); err != nil {
			return nil, err
		}
		out.Reasons = append(out.Reasons, &r)
	}
	return out, rows.Err()
}

// latestRejectRun memilih run bawaan rejectReasons (lihat RejectReasons).
func (s *Store) latestRejectRun(ctx context.Context) (string, error) {
	const q = `
SELECT run_id FROM (
  SELECT 0 AS pref, rr.run_id, max(l.started_at) AS started
  FROM ops.reject_reasons rr
  LEFT JOIN ops.pipeline_run_log l ON l.run_id = rr.run_id
  GROUP BY rr.run_id
  UNION ALL
  SELECT 1, run_id, max(started_at)
  FROM ops.pipeline_run_log
  GROUP BY run_id
) c
ORDER BY pref, started DESC NULLS LAST, run_id DESC
LIMIT 1`
	var id string
	err := s.Pool.QueryRow(ctx, q).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNoRuns()
	}
	return id, err
}
