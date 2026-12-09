package graph

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/99designs/gqlgen/graphql/handler"
	"github.com/99designs/gqlgen/graphql/handler/extension"
	"github.com/99designs/gqlgen/graphql/handler/transport"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/rs/cors"
	"github.com/vektah/gqlparser/v2/ast"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/config"
	"capstone/bi-api/internal/graph/generated"
	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

const genericMessage = "terjadi kesalahan"

const (
	// MaxRequestBytes membatasi ukuran body HTTP /query (query dashboard nyata < 2 KB).
	MaxRequestBytes = 64 << 10
	// ExpensiveFieldCost: bobot kompleksitas kpis, salesTrend, countrySummary, topProducts, dan
	// rfmSegments (masing-masing memindai fakta/mart).
	ExpensiveFieldCost = 50
	// OpsFieldCost: bobot pipelineRuns dan dataQuality (baca ringan, tetapi tidak gratis); puluhan
	// alias tidak muat dalam MaxComplexity.
	OpsFieldCost = 10
	// ProductComparisonCost: productComparison memindai fakta untuk dua jendela (A dan B).
	ProductComparisonCost = 2 * ExpensiveFieldCost
	// Batas filter countries (diteruskan dari store; ditolak BAD_USER_INPUT).
	MaxCountries  = store.MaxCountries
	MaxCountryLen = store.MaxCountryLen
)

// Options mengumpulkan batas keamanan server.
type Options struct {
	MaxDepth       int           // kedalaman seleksi maksimum
	MaxComplexity  int           // kompleksitas maksimum (1 per field)
	RequestTimeout time.Duration // batas waktu per request HTTP
	AllowedOrigins []string      // CORS: hanya origin dev web
}

// DefaultOptions: query nyata paling dalam sekitar 4 tingkat. Aritmetika kompleksitas: lima query
// mahal Overview = 5 x ExpensiveFieldCost 50 + 43 field seleksi = 293; pipelineRuns (10 + 8) dan
// dataQuality (10 + 5) menambah 33, jadi dokumen berisi ketujuh query web = 326. MaxComplexity 400
// memberi sisa 74 poin, sementara alias 150 x field mahal (7500) dan 40 x field ops (440+) tetap
// ditolak. Introspeksi standar GraphiQL sekitar 13 tingkat, jadi batas 15 cukup longgar untuk perkakas
// tetapi menolak query bersarang berlebihan.
func DefaultOptions(cfg config.Config) Options {
	return Options{
		MaxDepth:       15,
		MaxComplexity:  400,
		RequestTimeout: 10 * time.Second,
		AllowedOrigins: []string{
			fmt.Sprintf("http://localhost:%d", cfg.WebPort),
			fmt.Sprintf("http://127.0.0.1:%d", cfg.WebPort),
		},
	}
}

// NewSchema merakit executable schema dari resolver.
func NewSchema(r *Resolver) graphql.ExecutableSchema {
	cfg := generated.Config{Resolvers: r}
	cfg.Complexity.Query.Kpis = func(child int, _ *model.SalesFilter) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.SalesTrend = func(child int, _ *model.SalesFilter, _ model.TimeGrain, _ *bool) int {
		return ExpensiveFieldCost + child
	}
	cfg.Complexity.Query.CountrySummary = func(child int, _ *model.SalesFilter) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.TopProducts = func(child int, _ *model.SalesFilter, _ *int, _ *bool, _ *model.ProductSort) int {
		return ExpensiveFieldCost + child
	}
	// Dua jendela (A dan B), masing-masing memindai fakta: dua kali bobot field mahal.
	cfg.Complexity.Query.ProductComparison = func(child int, _ model.SalesFilter, _ model.SalesFilter, _ *int, _ *model.ComparisonSort, _ *bool) int {
		return ProductComparisonCost + child
	}
	cfg.Complexity.Query.RfmSegments = func(child int) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.YearForecast = func(child int) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.GrowthBridge = func(child int) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.SegmentTransitions = func(child int, _ time.Time, _ time.Time) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.BasketPairs = func(child int, _ *model.SalesFilter, _ *model.BasketSort, _ *int, _ *int) int {
		return ExpensiveFieldCost + child
	}
	cfg.Complexity.Query.ProductCompanions = func(child int, _ string, _ *model.SalesFilter, _ *int) int {
		return ExpensiveFieldCost + child
	}
	cfg.Complexity.Query.RfmSnapshots = func(child int) int { return OpsFieldCost + child }
	cfg.Complexity.Query.PipelineRuns = func(child int, _ *int) int { return OpsFieldCost + child }
	cfg.Complexity.Query.DataQuality = func(child int, _ *string) int { return OpsFieldCost + child }
	// newCustomers dan countryRetention membaca mart: bobot field mahal. rejectReasons membaca ops: bobot ops.
	cfg.Complexity.Query.NewCustomers = func(child int, _ *model.SalesFilter, _ *model.AcquisitionGrain) int {
		return ExpensiveFieldCost + child
	}
	cfg.Complexity.Query.CountryRetention = func(child int) int { return ExpensiveFieldCost + child }
	cfg.Complexity.Query.RejectReasons = func(child int, _ *string) int { return OpsFieldCost + child }
	// churnOverview dan customerClusters membaca tabel keluaran model yang kecil: bobot ops.
	cfg.Complexity.Query.ChurnOverview = func(child int) int { return OpsFieldCost + child }
	cfg.Complexity.Query.CustomerClusters = func(child int) int { return OpsFieldCost + child }
	return generated.NewExecutableSchema(cfg)
}

// productDetailFields: field ProductStat yang hanya diisi query topProducts lengkap. Field ProductStat
// baru yang hanya diisi query lengkap WAJIB ditambahkan di sini, kalau tidak jalur ringkas mengisinya nol.
var productDetailFields = map[string]bool{
	"orders": true, "customers": true, "maxOrderUnits": true, "maxOrderUnitsSharePct": true, "bulkDriven": true,
}

// productDetailRequested: true bila seleksi field saat ini (termasuk fragment) memuat salah satu
// productDetailFields. Dipanggil dari resolver topProducts.
func productDetailRequested(ctx context.Context) bool {
	if graphql.GetFieldContext(ctx) == nil {
		return true // di luar eksekusi GraphQL: aman memakai query lengkap
	}
	for _, f := range graphql.CollectAllFields(ctx) {
		if productDetailFields[f] {
			return true
		}
	}
	return false
}

// NewServer membuat handler HTTP: /query (POST, GraphQL), /healthz.
// health boleh nil (selalu sehat).
func NewServer(opts Options, es graphql.ExecutableSchema, health func(context.Context) error) http.Handler {
	gql := handler.New(es)
	gql.AddTransport(transport.POST{})
	gql.AddTransport(transport.Options{})
	gql.Use(extension.Introspection{})
	gql.Use(extension.FixedComplexityLimit(opts.MaxComplexity))
	gql.Use(depthLimit{max: opts.MaxDepth})
	gql.SetErrorPresenter(presentError)
	gql.SetRecoverFunc(func(ctx context.Context, p any) error {
		log.Printf("graphql panic: %T", p) // hanya tipe, tidak ada nilai
		return errors.New("panic")
	})

	mux := http.NewServeMux()
	timed := http.TimeoutHandler(gql, opts.RequestTimeout,
		`{"errors":[{"message":"`+genericMessage+`","extensions":{"code":"TIMEOUT"}}]}`)
	mux.HandleFunc("/query", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.ContentLength > MaxRequestBytes {
			w.WriteHeader(http.StatusRequestEntityTooLarge)
			_, _ = w.Write([]byte(`{"errors":[{"message":"request terlalu besar","extensions":{"code":"REQUEST_TOO_LARGE"}}]}`))
			return
		}
		// Body tanpa Content-Length (chunked) tetap dibatasi saat dibaca.
		r.Body = http.MaxBytesReader(w, r.Body, MaxRequestBytes)
		timed.ServeHTTP(w, r)
	})
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		if health != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			defer cancel()
			if err := health(ctx); err != nil {
				http.Error(w, "unhealthy", http.StatusServiceUnavailable)
				return
			}
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})

	return cors.New(cors.Options{
		AllowedOrigins: opts.AllowedOrigins,
		AllowedMethods: []string{http.MethodPost, http.MethodGet, http.MethodOptions},
		AllowedHeaders: []string{"Content-Type"},
		MaxAge:         600,
	}).Handler(mux)
}

// Kode error yang pesannya aman dikirim ke klien (dibuat oleh kode ini atau gqlgen, bukan DB).
var clientSafeCodes = map[string]bool{
	"NOT_IMPLEMENTED":           true,
	"BAD_USER_INPUT":            true,
	"COMPLEXITY_LIMIT_EXCEEDED": true,
	"DEPTH_LIMIT_EXCEEDED":      true,
	"GRAPHQL_PARSE_FAILED":      true,
	"GRAPHQL_VALIDATION_FAILED": true,
}

// presentError mengganti semua error tak dikenal dengan pesan generik; detail hanya ke log
// (hanya SQLSTATE untuk error Postgres; tanpa pesan/Detail/argumen/baris).
func presentError(ctx context.Context, err error) *gqlerror.Error {
	ge := graphql.DefaultErrorPresenter(ctx, err)
	if code, _ := ge.Extensions["code"].(string); clientSafeCodes[code] {
		return ge
	}
	var pgErr *pgconn.PgError
	switch {
	case errors.As(err, &pgErr):
		log.Printf("graphql error path=%v pg sqlstate=%s", ge.Path, pgErr.Code) // hanya SQLSTATE: pesan Pg bisa memuat nama/nilai data
	default:
		log.Printf("graphql error path=%v type=%T", ge.Path, err) // hanya tipe: pesan non-Pg bisa memuat data
	}
	return &gqlerror.Error{
		Message:    genericMessage,
		Path:       ge.Path,
		Extensions: map[string]any{"code": "INTERNAL"},
	}
}

// depthLimit menolak operasi yang seleksinya lebih dalam dari max (mengikuti fragment).
type depthLimit struct{ max int }

var _ interface {
	graphql.HandlerExtension
	graphql.OperationContextMutator
} = depthLimit{}

func (depthLimit) ExtensionName() string                   { return "DepthLimit" }
func (depthLimit) Validate(graphql.ExecutableSchema) error { return nil }

func (d depthLimit) MutateOperationContext(_ context.Context, rc *graphql.OperationContext) *gqlerror.Error {
	if rc.Operation == nil {
		return nil
	}
	if depth(rc.Operation.SelectionSet, rc.Doc, map[string]bool{}) > d.max {
		return &gqlerror.Error{
			Message:    fmt.Sprintf("query terlalu dalam (maksimum %d tingkat)", d.max),
			Extensions: map[string]any{"code": "DEPTH_LIMIT_EXCEEDED"},
		}
	}
	return nil
}

func depth(set ast.SelectionSet, doc *ast.QueryDocument, visiting map[string]bool) int {
	max := 0
	for _, sel := range set {
		n := 0
		switch s := sel.(type) {
		case *ast.Field:
			n = 1 + depth(s.SelectionSet, doc, visiting)
		case *ast.InlineFragment:
			n = depth(s.SelectionSet, doc, visiting)
		case *ast.FragmentSpread:
			if visiting[s.Name] {
				continue
			}
			if f := doc.Fragments.ForName(s.Name); f != nil {
				visiting[s.Name] = true
				n = depth(f.SelectionSet, doc, visiting)
				delete(visiting, s.Name)
			}
		}
		if n > max {
			max = n
		}
	}
	return max
}
