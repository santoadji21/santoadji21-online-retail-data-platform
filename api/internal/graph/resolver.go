package graph

// THIS CODE WILL BE UPDATED WITH SCHEMA CHANGES. PREVIOUS IMPLEMENTATION FOR SCHEMA CHANGES WILL BE KEPT IN THE COMMENT SECTION. IMPLEMENTATION FOR UNCHANGED SCHEMA WILL BE KEPT.

import (
	"capstone/bi-api/internal/graph/generated"
	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Resolver memegang dependensi bersama. Pool memakai role bi_readonly.
type Resolver struct {
	Pool *pgxpool.Pool
}

// Kpis is the resolver for the kpis field.
func (r *queryResolver) Kpis(ctx context.Context, filter *model.SalesFilter) (*model.Kpis, error) {
	return (&store.Store{Pool: r.Pool}).Kpis(ctx, filter)
}

// SalesTrend is the resolver for the salesTrend field.
func (r *queryResolver) SalesTrend(ctx context.Context, filter *model.SalesFilter, grain model.TimeGrain, compareLastYear *bool) ([]*model.TrendPoint, error) {
	cmp := compareLastYear != nil && *compareLastYear
	return (&store.Store{Pool: r.Pool}).SalesTrend(ctx, filter, grain, cmp)
}

// PipelineRuns is the resolver for the pipelineRuns field.
func (r *queryResolver) PipelineRuns(ctx context.Context, last *int) ([]*model.PipelineRun, error) {
	return (&store.Store{Pool: r.Pool}).PipelineRuns(ctx, last)
}

// DataQuality is the resolver for the dataQuality field.
func (r *queryResolver) DataQuality(ctx context.Context, runID *string) ([]*model.DqResult, error) {
	return (&store.Store{Pool: r.Pool}).DataQuality(ctx, runID)
}

// Query returns generated.QueryResolver implementation.
func (r *Resolver) Query() generated.QueryResolver { return &queryResolver{r} }

type queryResolver struct{ *Resolver }
