package graph

// Berkas ini ditulis tangan dan tidak pernah ditimpa oleh `gqlgen generate`
// (resolver.filename di gqlgen.yml hanya dibuat bila belum ada). Implementasi resolver
// ada di schema.resolvers.go, yang diperbarui gqlgen dengan menyalin isi metode yang ada.

import (
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/store"
)

// Resolver memegang dependensi bersama. Pool memakai role bi_readonly.
type Resolver struct {
	Pool  *pgxpool.Pool
	Cache *store.Cache // opsional (nil = tanpa cache); untuk kpis, salesTrend, countrySummary, topProducts, rfmSegments
}
