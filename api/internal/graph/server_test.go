package graph_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/config"
	"capstone/bi-api/internal/graph"
	"capstone/bi-api/internal/graph/generated"
	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/testdb"
)

type gqlResp struct {
	Data   json.RawMessage `json:"data"`
	Errors []struct {
		Message    string         `json:"message"`
		Extensions map[string]any `json:"extensions"`
	} `json:"errors"`
}

func testOpts() graph.Options {
	return graph.DefaultOptions(config.Config{WebPort: 25173})
}

func post(t *testing.T, h http.Handler, query string, vars map[string]any) (*httptest.ResponseRecorder, gqlResp) {
	t.Helper()
	body, _ := json.Marshal(map[string]any{"query": query, "variables": vars})
	req := httptest.NewRequest(http.MethodPost, "/query", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var resp gqlResp
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	return rec, resp
}

// Resolver tanpa pool: dipakai tes yang tidak boleh menyentuh DB.
func noDBServer() http.Handler {
	return graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{}), nil)
}

func TestGraphQLHasNoMutation(t *testing.T) {
	_, resp := post(t, noDBServer(), `{ __schema { mutationType { name } subscriptionType { name } types { name } } }`, nil)
	if len(resp.Errors) > 0 {
		t.Fatalf("introspeksi gagal: %+v", resp.Errors)
	}
	var d struct {
		Schema struct {
			MutationType     *struct{ Name string }
			SubscriptionType *struct{ Name string }
			Types            []struct{ Name string }
		} `json:"__schema"`
	}
	if err := json.Unmarshal(resp.Data, &d); err != nil {
		t.Fatal(err)
	}
	if d.Schema.MutationType != nil {
		t.Fatalf("skema tidak boleh punya Mutation, ada %q", d.Schema.MutationType.Name)
	}
	if d.Schema.SubscriptionType != nil {
		t.Fatal("skema tidak boleh punya Subscription")
	}
	for _, ty := range d.Schema.Types {
		if ty.Name == "Mutation" {
			t.Fatal("tipe Mutation ditemukan")
		}
	}
	// Mutation yang dikirim klien harus ditolak.
	_, resp = post(t, noDBServer(), `mutation { x }`, nil)
	if len(resp.Errors) == 0 {
		t.Fatal("mutation harus ditolak")
	}
}

func TestQueryTooDeepRejected(t *testing.T) {
	q := "{ __schema { types { " + strings.Repeat("ofType { ", 20) + "name" + strings.Repeat(" }", 20) + " } } }"
	rec, resp := post(t, noDBServer(), q, nil)
	if len(resp.Errors) == 0 {
		t.Fatalf("query terlalu dalam harus ditolak (status %d)", rec.Code)
	}
	if code := resp.Errors[0].Extensions["code"]; code != "DEPTH_LIMIT_EXCEEDED" {
		t.Fatalf("code = %v, want DEPTH_LIMIT_EXCEEDED", code)
	}
}

func TestQueryTooComplexRejected(t *testing.T) {
	var sb strings.Builder
	sb.WriteString("{")
	for i := 0; i < 200; i++ {
		fmt.Fprintf(&sb, " a%d: pipelineRuns { runId task status }", i)
	}
	sb.WriteString(" }")
	// Resolver tanpa pool: bila query dieksekusi akan panik/NOT_IMPLEMENTED, bukan COMPLEXITY.
	_, resp := post(t, noDBServer(), sb.String(), nil)
	if len(resp.Errors) == 0 {
		t.Fatal("query terlalu kompleks harus ditolak")
	}
	if code := resp.Errors[0].Extensions["code"]; code != "COMPLEXITY_LIMIT_EXCEEDED" {
		t.Fatalf("code = %v, want COMPLEXITY_LIMIT_EXCEEDED", code)
	}
}

func TestNotImplementedForNow(t *testing.T) {
	_, resp := post(t, noDBServer(), `{ pipelineRuns { runId } }`, nil)
	if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "NOT_IMPLEMENTED" {
		t.Fatalf("want NOT_IMPLEMENTED, got %+v", resp.Errors)
	}
}

// Resolver yang memaksa error DB sungguhan (kolom tidak ada) untuk menguji presenter.
type failingRoot struct {
	*graph.Resolver
	pool *pgxpool.Pool
}

func (r failingRoot) Query() generated.QueryResolver { return failingQuery{r.Resolver.Query(), r.pool} }

type failingQuery struct {
	generated.QueryResolver
	pool *pgxpool.Pool
}

func (q failingQuery) Kpis(ctx context.Context, _ *model.SalesFilter) (*model.Kpis, error) {
	var x int
	err := q.pool.QueryRow(ctx, "SELECT customer_secret_col FROM marts.fact_sales WHERE customer_key = $1", 12345).Scan(&x)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		return nil, fmt.Errorf("tes: harapkan PgError, dapat %v", err)
	}
	return nil, err
}

func (q failingQuery) SalesTrend(ctx context.Context, _ *model.SalesFilter, _ model.TimeGrain, _ *bool) ([]*model.TrendPoint, error) {
	_, err := q.pool.Exec(ctx, "SELECT pg_sleep(5)")
	return nil, err
}

func TestErrorMessageIsGeneric(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), generated.NewExecutableSchema(generated.Config{Resolvers: failingRoot{&graph.Resolver{Pool: pool}, pool}}), nil)
	rec, resp := post(t, h, `{ kpis { revenue } }`, nil)
	if len(resp.Errors) != 1 {
		t.Fatalf("want 1 error, got %d: %s", len(resp.Errors), rec.Body.String())
	}
	if got := resp.Errors[0].Message; got != "terjadi kesalahan" {
		t.Fatalf("message = %q", got)
	}
	raw := rec.Body.String()
	for _, leak := range []string{"customer_secret_col", "fact_sales", "column", "SELECT", "42703", "12345"} {
		if strings.Contains(raw, leak) {
			t.Fatalf("respons membocorkan %q: %s", leak, raw)
		}
	}
}

func TestCORSOnlyDevOrigin(t *testing.T) {
	h := noDBServer()
	try := func(origin string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodOptions, "/query", nil)
		req.Header.Set("Origin", origin)
		req.Header.Set("Access-Control-Request-Method", "POST")
		req.Header.Set("Access-Control-Request-Headers", "content-type")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	for _, ok := range []string{"http://localhost:25173", "http://127.0.0.1:25173"} {
		if got := try(ok).Header().Get("Access-Control-Allow-Origin"); got != ok {
			t.Errorf("origin %s: Allow-Origin = %q", ok, got)
		}
	}
	for _, bad := range []string{"http://evil.example", "http://localhost:3000", "https://localhost:25173"} {
		if got := try(bad).Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("origin %s tidak boleh diizinkan, dapat %q", bad, got)
		}
	}
	// Permintaan POST biasa dari origin asing juga tidak mendapat header CORS.
	req := httptest.NewRequest(http.MethodPost, "/query", strings.NewReader(`{"query":"{__typename}"}`))
	req.Header.Set("Origin", "http://evil.example")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("POST dari origin asing tidak boleh mendapat Allow-Origin")
	}
}

func TestRequestTimeout(t *testing.T) {
	pool, _ := testdb.Pool(t)
	opts := testOpts()
	opts.RequestTimeout = 300 * time.Millisecond
	h := graph.NewServer(opts, generated.NewExecutableSchema(generated.Config{Resolvers: failingRoot{&graph.Resolver{Pool: pool}, pool}}), nil)
	start := time.Now()
	rec, _ := post(t, h, `{ salesTrend(grain: DAY) { period } }`, nil)
	if el := time.Since(start); el > 3*time.Second {
		t.Fatalf("request memakan %v; timeout tidak bekerja", el)
	}
	if rec.Code != http.StatusServiceUnavailable && !strings.Contains(rec.Body.String(), "terjadi kesalahan") {
		t.Fatalf("status %d body %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "pg_sleep") {
		t.Fatalf("respons membocorkan SQL: %s", rec.Body.String())
	}
}

func TestDateScalarRejectsInvalid(t *testing.T) {
	h := noDBServer()
	// Lewat variabel.
	_, resp := post(t, h, `query($f: SalesFilter){ kpis(filter:$f){ revenue } }`, map[string]any{"f": map[string]any{"from": "2011-13-40"}})
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
		t.Fatalf("variabel: want BAD_USER_INPUT, got %+v", resp.Errors)
	}
	// Lewat literal.
	_, resp = post(t, h, `{ kpis(filter:{from:"2011-13-40"}){ revenue } }`, nil)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
		t.Fatalf("literal: want BAD_USER_INPUT, got %+v", resp.Errors)
	}
	// Tanggal valid lolos ke resolver (NOT_IMPLEMENTED), bukan BAD_USER_INPUT.
	_, resp = post(t, h, `{ kpis(filter:{from:"2011-12-09"}){ revenue } }`, nil)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "NOT_IMPLEMENTED" {
		t.Fatalf("valid: want NOT_IMPLEMENTED, got %+v", resp.Errors)
	}
}

func TestHealthz(t *testing.T) {
	h := noDBServer()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("healthz = %d", rec.Code)
	}
}

func TestReadOnlyRole(t *testing.T) {
	pool, _ := testdb.Pool(t)
	ctx := context.Background()
	stmts := []string{
		"INSERT INTO marts.fact_sales DEFAULT VALUES",
		"UPDATE marts.fact_sales SET revenue = 0",
		"DELETE FROM marts.fact_sales",
		"DROP TABLE marts.fact_sales",
		"TRUNCATE marts.fact_sales",
		"CREATE TABLE marts.x_bi_probe (a int)",
		"INSERT INTO ops.pipeline_run_log DEFAULT VALUES",
		"UPDATE ops.pipeline_run_log SET status = 'x'",
		"DROP TABLE ops.pipeline_run_log",
	}
	for _, s := range stmts {
		_, err := pool.Exec(ctx, s)
		assertDenied(t, s, err)
	}
	// Mencoba membuka transaksi read-write tetap tidak memberi hak tulis.
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, "SET TRANSACTION READ WRITE"); err == nil {
		_, err = tx.Exec(ctx, "INSERT INTO marts.fact_sales DEFAULT VALUES")
		assertDenied(t, "INSERT setelah READ WRITE", err)
	}
	// Baca tetap boleh.
	var n int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM marts.fact_sales").Scan(&n); err != nil || n == 0 {
		t.Fatalf("SELECT harus berhasil: n=%d err=%v", n, err)
	}
}

func assertDenied(t *testing.T, what string, err error) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Errorf("%s: harapkan error Postgres, dapat %v", what, err)
		return
	}
	switch pgErr.Code {
	case "42501", "25006": // insufficient_privilege, read_only_sql_transaction
	default:
		t.Errorf("%s: SQLSTATE %s (%s), harapkan 42501 atau 25006", what, pgErr.Code, pgErr.Message)
	}
}
