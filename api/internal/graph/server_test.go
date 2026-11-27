package graph_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/config"
	"capstone/bi-api/internal/graph"
	"capstone/bi-api/internal/graph/generated"
	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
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
	for _, g := range []string{"FISCAL_QUARTER", "FISCAL_YEAR"} {
		_, resp := post(t, noDBServer(), `{ salesTrend(grain: `+g+`) { period } }`, nil)
		if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "NOT_IMPLEMENTED" {
			t.Fatalf("%s: want NOT_IMPLEMENTED, got %+v", g, resp.Errors)
		}
	}
}

// salesTrend lewat server: compareLastYear default false -> lastYearRevenue/yoyPct null di semua titik;
// dengan compareLastYear true sebagian titik terisi. Jumlah revenue = SUM fakta langsung.
func TestSalesTrendViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)
	type pt struct {
		Period, PeriodStart, PeriodEnd, Revenue string
		Orders, Units, Customers                int
		LastYearRevenue                         *string
		YoyPct                                  *float64
		IsPartial                               bool
	}
	run := func(q string) []pt {
		t.Helper()
		rec, resp := post(t, h, q, nil)
		if len(resp.Errors) != 0 {
			t.Fatalf("errors: %s", rec.Body.String())
		}
		var data struct{ SalesTrend []pt }
		if err := json.Unmarshal(resp.Data, &data); err != nil || len(data.SalesTrend) == 0 {
			t.Fatalf("data: %s (%v)", resp.Data, err)
		}
		return data.SalesTrend
	}
	const fields = `{ period periodStart periodEnd revenue orders units customers lastYearRevenue yoyPct isPartial }`
	pts := run(`{ salesTrend(grain: MONTH) ` + fields + ` }`)
	var want int64
	if err := pool.QueryRow(context.Background(), `SELECT (SUM(revenue)*100)::bigint FROM marts.fact_sales`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	var cents int64
	for _, p := range pts {
		if p.LastYearRevenue != nil || p.YoyPct != nil {
			t.Fatalf("default compareLastYear=false, tetapi %s punya LY", p.Period)
		}
		var a, b int64
		if _, err := fmt.Sscanf(p.Revenue, "%d.%d", &a, &b); err != nil {
			t.Fatalf("revenue %q", p.Revenue)
		}
		cents += a*100 + b
	}
	if cents != want || pts[0].Period != "2009-12" || pts[0].PeriodStart != "2009-12-01" || pts[0].IsPartial || !pts[len(pts)-1].IsPartial {
		t.Fatalf("cents %d want %d, titik pertama %+v", cents, want, pts[0])
	}
	filled := 0
	for _, p := range run(`{ salesTrend(grain: WEEK_RETAIL, compareLastYear: true) ` + fields + ` }`) {
		if p.LastYearRevenue != nil && p.YoyPct != nil {
			filled++
		}
	}
	if filled == 0 {
		t.Fatal("compareLastYear true: tidak ada titik dengan LY")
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
	_, err := q.pool.Exec(ctx, "SELECT pg_sleep(5) /* "+sleepMarker+" */")
	return nil, err
}

const sleepMarker = "bi_timeout_probe"

func TestErrorMessageIsGeneric(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), generated.NewExecutableSchema(generated.Config{Resolvers: failingRoot{&graph.Resolver{Pool: pool}, pool}}), nil)
	var logs bytes.Buffer
	log.SetOutput(&logs)
	defer log.SetOutput(os.Stderr)
	rec, resp := post(t, h, `{ kpis { revenue } }`, nil)
	// Log server untuk PgError hanya memuat SQLSTATE, bukan pesan Pg (yang menyebut nama kolom/relasi).
	if !strings.Contains(logs.String(), "sqlstate=42703") || strings.Contains(logs.String(), "msg=") || strings.Contains(logs.String(), "customer_secret_col") {
		t.Fatalf("log harus hanya SQLSTATE, dapat: %q", logs.String())
	}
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

// Error DB nyata lewat resolver pipelineRuns: pool sudah ditutup (error non-Pg). Klien hanya menerima
// pesan generik; log hanya memuat tipe error. Cabang PgError diuji TestErrorMessageIsGeneric.
// (Ctx yang dibatalkan tidak dipakai: gqlgen/HTTP menghentikan respons sebelum error dikirim.)
func TestErrorGenericFromRealPipelineRunsPath(t *testing.T) {
	pool, _ := testdb.Pool(t)
	pool.Close()
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)
	var logs bytes.Buffer
	log.SetOutput(&logs)
	defer log.SetOutput(os.Stderr)
	rec, resp := post(t, h, `{ pipelineRuns(last: 3) { runId } }`, nil)
	if len(resp.Errors) != 1 || resp.Errors[0].Message != "terjadi kesalahan" || resp.Errors[0].Extensions["code"] != "INTERNAL" {
		t.Fatalf("respons: %s", rec.Body.String())
	}
	for _, leak := range []string{"pipeline_run_log", "ops.", "SELECT", "closed pool"} {
		if strings.Contains(rec.Body.String(), leak) {
			t.Fatalf("respons membocorkan %q: %s", leak, rec.Body.String())
		}
	}
	if !strings.Contains(logs.String(), "type=") || strings.Contains(logs.String(), "msg=") || strings.Contains(logs.String(), "closed pool") {
		t.Fatalf("log harus hanya tipe, dapat: %q", logs.String())
	}
}

func TestPipelineRunsAndDataQualityViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)
	_, resp := post(t, h, `{ pipelineRuns(last: 2) { runId task status startedAt finishedAt raw processed rejected } }`, nil)
	if len(resp.Errors) != 0 {
		t.Fatalf("errors: %+v", resp.Errors)
	}
	var data struct {
		PipelineRuns []struct {
			RunID, Task, Status, StartedAt string
		}
	}
	if err := json.Unmarshal(resp.Data, &data); err != nil || len(data.PipelineRuns) != 2 || data.PipelineRuns[0].StartedAt == "" {
		t.Fatalf("data: %s (%v)", resp.Data, err)
	}
	rec, resp := post(t, h, `query($r: ID) { dataQuality(runId: $r) { checkName } }`, map[string]any{"r": "tidak-ada"})
	if len(resp.Errors) != 0 || string(resp.Data) != `{"dataQuality":[]}` {
		t.Fatalf("want {\"dataQuality\":[]}, got %s", rec.Body.String())
	}
}

func TestKpisViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)
	var want string
	if err := pool.QueryRow(context.Background(), `SELECT SUM(revenue)::text FROM marts.fact_sales`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	rec, resp := post(t, h, `{ kpis { revenue orders units customers avgOrderValue dataFrom dataTo isPartial } }`, nil)
	if len(resp.Errors) != 0 || !strings.Contains(rec.Body.String(), `"revenue":"`+want+`"`) || !strings.Contains(rec.Body.String(), `"isPartial":true`) {
		t.Fatalf("respons: %s (want revenue %s)", rec.Body.String(), want)
	}
	_, resp = post(t, h, `{ kpis(filter:{from:"2011-02-01", to:"2011-01-01"}){ revenue } }`, nil)
	if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
		t.Fatalf("from>to: %+v", resp.Errors)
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
	if el := time.Since(start); el > 2*time.Second {
		t.Fatalf("request memakan %v; pg_sleep(5) tidak dibatalkan oleh timeout", el)
	}
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503; body %s", rec.Code, rec.Body.String())
	}
	var resp gqlResp
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil || len(resp.Errors) != 1 {
		t.Fatalf("body bukan error GraphQL tunggal: %v %s", err, rec.Body.String())
	}
	if resp.Errors[0].Message != "terjadi kesalahan" || resp.Errors[0].Extensions["code"] != "TIMEOUT" {
		t.Fatalf("error = %+v, want pesan generik dengan code TIMEOUT", resp.Errors[0])
	}
	if strings.Contains(rec.Body.String(), "pg_sleep") {
		t.Fatalf("respons membocorkan SQL: %s", rec.Body.String())
	}
	// Pembatalan konteks harus sampai ke DB: backend pg_sleep hilang dalam waktu singkat.
	deadline := time.Now().Add(2 * time.Second)
	for {
		var n int
		err := pool.QueryRow(context.Background(),
			"SELECT count(*) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND state = 'active' AND query LIKE '%"+sleepMarker+"%'").Scan(&n)
		if err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("query pg_sleep masih aktif di DB (%d) setelah timeout; ctx tidak dibatalkan", n)
		}
		time.Sleep(50 * time.Millisecond)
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
	// Tanggal valid lolos ke resolver (NOT_IMPLEMENTED untuk grain fiskal), bukan BAD_USER_INPUT.
	_, resp = post(t, h, `{ salesTrend(filter:{from:"2011-12-09"}, grain: FISCAL_YEAR){ period } }`, nil)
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
		"DELETE FROM ops.pipeline_run_log",
		"DROP TABLE ops.pipeline_run_log",
		"TRUNCATE ops.pipeline_run_log",
		"CREATE TABLE ops.x_bi_probe (a int)",
	}
	// 1) Pool apa adanya (default_transaction_read_only=on): setiap tulis ditolak.
	for _, s := range stmts {
		_, err := pool.Exec(ctx, s)
		assertDenied(t, "pool read-only: "+s, err, "42501", "25006")
	}
	// 2) Role itu sendiri tidak punya hak tulis: di transaksi READ WRITE (yang harus berhasil dibuka,
	// melewati default read-only pool), setiap tulis harus gagal 42501 (permission denied/must be owner).
	for _, s := range stmts {
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, "SET TRANSACTION READ WRITE"); err != nil {
			_ = tx.Rollback(ctx)
			t.Fatalf("SET TRANSACTION READ WRITE harus berhasil agar tes hak role bermakna: %v", err)
		}
		_, err = tx.Exec(ctx, s)
		assertDenied(t, "READ WRITE: "+s, err, "42501")
		_ = tx.Rollback(ctx)
	}
	// Baca tetap boleh.
	var n int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM marts.fact_sales").Scan(&n); err != nil || n == 0 {
		t.Fatalf("SELECT harus berhasil: n=%d err=%v", n, err)
	}
}

func assertDenied(t *testing.T, what string, err error, codes ...string) {
	t.Helper()
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) {
		t.Errorf("%s: harapkan error Postgres, dapat %v", what, err)
		return
	}
	for _, c := range codes {
		if pgErr.Code == c {
			return
		}
	}
	t.Errorf("%s: SQLSTATE %s (%s), harapkan salah satu dari %v", what, pgErr.Code, pgErr.Message, codes)
}

type staticStatus struct{ st store.RunState }

func (s staticStatus) RunState(context.Context) (store.RunState, error) { return s.st, nil }

// Query kedua yang identik dalam TTL harus dilayani dari cache (tanpa menyentuh DB); filter berbeda tidak.
func TestKpisCachedViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	cache := store.NewCache(staticStatus{store.RunState{LatestSuccess: "test-run"}})
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool, Cache: cache}), nil)
	const q = `query($f: SalesFilter){ kpis(filter:$f) { revenue orders } }`
	stats := func() (int64, int64) { h, m, _ := cache.Stats(); return h, m }

	rec1, resp := post(t, h, q, nil)
	if len(resp.Errors) != 0 {
		t.Fatalf("%+v", resp.Errors)
	}
	if hits, misses := stats(); hits != 0 || misses != 1 {
		t.Fatalf("query pertama: hits=%d misses=%d", hits, misses)
	}
	rec2, _ := post(t, h, q, nil)
	if hits, misses := stats(); hits != 1 || misses != 1 {
		t.Fatalf("query kedua harus hit tanpa DB: hits=%d misses=%d", hits, misses)
	}
	if rec1.Body.String() != rec2.Body.String() {
		t.Fatalf("respons hit berbeda: %s vs %s", rec1.Body.String(), rec2.Body.String())
	}
	if _, resp := post(t, h, q, map[string]any{"f": map[string]any{"countries": []string{"France"}}}); len(resp.Errors) != 0 {
		t.Fatalf("%+v", resp.Errors)
	}
	if hits, misses := stats(); hits != 1 || misses != 2 {
		t.Fatalf("filter berbeda harus miss: hits=%d misses=%d", hits, misses)
	}
}

// Field mahal (kpis, salesTrend, countrySummary, topProducts, rfmSegments: ExpensiveFieldCost) dan
// field ops (pipelineRuns, dataQuality: OpsFieldCost) berbobot berat: alias berulang dengan seleksi
// minimal tetap ditolak.
func TestAliasedExpensiveFieldsRejected(t *testing.T) {
	cases := []struct {
		field string
		n     int
	}{
		{"kpis { revenue }", 150},
		{"salesTrend(grain: MONTH) { period }", 150},
		{"countrySummary { country }", 150},
		{"topProducts { stockCode }", 150},
		{"rfmSegments { asOf }", 150},
		{"yearForecast { year }", 150},
		{"growthBridge { yearTo }", 150},
		{"segmentTransitions(from: \"2010-01-30\", to: \"2011-12-09\") { fromLabel }", 150},
		{"basketPairs { totalOrders }", 150},
		{"productCompanions(stockCode: \"85123A\") { name }", 150},
		{"rfmSnapshots { retailYear }", 60},
		// bobot ops 10 + seleksi 1: 40 alias = 440 > 400
		{"pipelineRuns(last: 1) { runId }", 40},
		{"dataQuality { runId }", 40},
		{"newCustomers { country }", 150},
		{"countryRetention { country }", 150},
		{"rejectReasons { runId }", 40},
	}
	for _, c := range cases {
		var sb strings.Builder
		sb.WriteString("{")
		for i := 0; i < c.n; i++ {
			fmt.Fprintf(&sb, " a%d: %s", i, c.field)
		}
		sb.WriteString(" }")
		_, resp := post(t, noDBServer(), sb.String(), nil)
		if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
			t.Fatalf("%s x%d: want COMPLEXITY_LIMIT_EXCEEDED, got %+v", c.field, c.n, resp.Errors)
		}
	}
}

// Satu dokumen berisi semua tujuh selection web/src/graphql (seleksi lengkap, sama dengan klien nyata)
// tetap di bawah batas. Hitungan: lima query mahal 5 x 50 = 250 + 43 field = 293; pipelineRuns
// (10 + 8) + dataQuality (10 + 5) = 33; total 326 dari batas 400 (sisa 74).
func TestDashboardDocumentWithinComplexity(t *testing.T) {
	q := `query Dash($runId: ID) {
	  kpis { revenue orders units customers avgOrderValue dataFrom dataTo isPartial
	    yoy { revenuePct ordersPct customersPct avgOrderValuePct } }
	  salesTrend(grain: MONTH, compareLastYear: true) {
	    period periodStart periodEnd revenue orders units customers lastYearRevenue yoyPct isPartial }
	  countrySummary { country revenue orders customers sharePct yoyPct }
	  topProducts(first: 8, excludeServiceCodes: true) { stockCode description units revenue sharePct }
	  rfmSegments { asOf totalCustomers totalRevenue
	    segments { segment customers revenue revenueSharePct revenuePerCustomer } }
	  pipelineRuns(last: 10) { runId task status startedAt finishedAt raw processed rejected }
	  dataQuality(runId: $runId) { runId checkName status expected actual }
	}`
	_, resp := post(t, noDBServer(), q, nil)
	for _, e := range resp.Errors {
		switch e.Extensions["code"] {
		case "COMPLEXITY_LIMIT_EXCEEDED", "DEPTH_LIMIT_EXCEEDED", "GRAPHQL_PARSE_FAILED", "GRAPHQL_VALIDATION_FAILED":
			t.Fatalf("dokumen dashboard ditolak batas: %+v", e)
		}
	}
}

// Body request lebih besar dari batas ditolak 413 tanpa dieksekusi; body normal tetap diterima.
func TestRequestBodyTooLarge(t *testing.T) {
	big := "{ pipelineRuns { runId } } #" + strings.Repeat("x", graph.MaxRequestBytes)
	rec, _ := post(t, noDBServer(), big, nil)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want 413", rec.Code)
	}
	// Tanpa Content-Length (chunked): tetap dibatasi pembacaannya.
	body, _ := json.Marshal(map[string]any{"query": big})
	req := httptest.NewRequest(http.MethodPost, "/query", struct{ io.Reader }{bytes.NewReader(body)})
	req.ContentLength = -1
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	noDBServer().ServeHTTP(rec, req)
	if rec.Code == http.StatusOK && !strings.Contains(rec.Body.String(), `"errors"`) {
		t.Fatalf("body chunked besar harus ditolak: %d %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), `"pipelineRuns"`) {
		t.Fatal("query dari body besar tidak boleh dieksekusi")
	}
}

// countries terlalu banyak atau entri terlalu panjang -> BAD_USER_INPUT sebelum menyentuh DB.
func TestCountriesLimits(t *testing.T) {
	many := make([]string, graph.MaxCountries+1)
	for i := range many {
		many[i] = fmt.Sprintf("C%d", i)
	}
	long := []string{strings.Repeat("a", graph.MaxCountryLen+1)}
	for name, countries := range map[string][]string{"terlalu banyak": many, "terlalu panjang": long} {
		for _, q := range []string{
			`query($f: SalesFilter) { kpis(filter: $f) { revenue } }`,
			`query($f: SalesFilter) { salesTrend(filter: $f, grain: MONTH) { period } }`,
		} {
			_, resp := post(t, noDBServer(), q, map[string]any{"f": map[string]any{"countries": countries}})
			if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
				t.Fatalf("%s: want BAD_USER_INPUT, got %+v", name, resp.Errors)
			}
		}
	}
}

const insightDoc = `query Insight($from: Date!, $to: Date!) {
  yearForecast { year basisYear weeksObserved growthRatio sigma actualToDate projectedTotal low high
    points { retailWeek weekStart actual projected low high } }
  growthBridge { yearFrom yearTo throughWeek revenueFrom revenueTo effects { key amount pct } }
  rfmSnapshots { snapshotDate retailYear retailQuarter }
  segmentTransitions(from: $from, to: $to) { fromLabel toLabel segments flows { from to customers } }
}`

// Dokumen halaman Insight penuh muat dalam batas kompleksitas (3 x 50 + 10 + 38 field kurang dari 400).
func TestInsightDocumentWithinComplexity(t *testing.T) {
	_, resp := post(t, noDBServer(), insightDoc, map[string]any{"from": "2010-01-30", "to": "2011-12-09"})
	for _, e := range resp.Errors {
		switch e.Extensions["code"] {
		case "COMPLEXITY_LIMIT_EXCEEDED", "DEPTH_LIMIT_EXCEEDED", "GRAPHQL_PARSE_FAILED", "GRAPHQL_VALIDATION_FAILED":
			t.Fatalf("dokumen insight ditolak batas: %+v", e)
		}
	}
}

// Keempat query insight lewat server + cache nyata terhadap data asli; potret tanpa tanggal valid = BAD_USER_INPUT.
func TestInsightViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool, Cache: store.NewCache(store.PgRunStatus{Pool: pool})}), nil)
	st := &store.Store{Pool: pool}
	snaps, err := st.RfmSnapshots(context.Background())
	if err != nil || len(snaps) < 2 {
		t.Fatalf("potret %v %v", snaps, err)
	}
	from, to := snaps[0].SnapshotDate.Format("2006-01-02"), snaps[len(snaps)-1].SnapshotDate.Format("2006-01-02")
	for i := 0; i < 2; i++ { // kedua kali (kedua dari cache) hasil sama
		_, resp := post(t, h, insightDoc, map[string]any{"from": from, "to": to})
		if len(resp.Errors) > 0 {
			t.Fatalf("galat: %+v", resp.Errors)
		}
		var d struct {
			YearForecast *struct {
				Year, WeeksObserved int
				ActualToDate        string
				Points              []struct {
					RetailWeek int
					Actual     *string
				}
			}
			GrowthBridge *struct {
				RevenueFrom, RevenueTo string
				Effects                []struct{ Key, Amount string }
			}
			RfmSnapshots       []struct{ SnapshotDate string }
			SegmentTransitions struct {
				Segments []string
				Flows    []struct {
					From, To  string
					Customers int
				}
			}
		}
		if err := json.Unmarshal(resp.Data, &d); err != nil {
			t.Fatal(err)
		}
		if d.YearForecast == nil || len(d.YearForecast.Points) < 52 || d.YearForecast.WeeksObserved < 8 {
			t.Fatalf("yearForecast %+v", d.YearForecast)
		}
		if d.GrowthBridge == nil || len(d.GrowthBridge.Effects) != 4 {
			t.Fatalf("growthBridge %+v", d.GrowthBridge)
		}
		if len(d.RfmSnapshots) != len(snaps) || d.RfmSnapshots[0].SnapshotDate != from {
			t.Fatalf("rfmSnapshots %+v", d.RfmSnapshots)
		}
		if len(d.SegmentTransitions.Segments) != 7 || len(d.SegmentTransitions.Flows) == 0 {
			t.Fatalf("segmentTransitions %+v", d.SegmentTransitions)
		}
	}
	// tanggal bukan potret -> BAD_USER_INPUT (pesan aman dikirim ke klien)
	_, resp := post(t, h, `{ segmentTransitions(from: "2010-01-31", to: "2011-12-09") { fromLabel } }`, nil)
	if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
		t.Fatalf("want BAD_USER_INPUT, got %+v", resp.Errors)
	}
	// format tanggal salah ditolak scalar
	_, resp = post(t, h, `{ segmentTransitions(from: "x", to: "2011-12-09") { fromLabel } }`, nil)
	if len(resp.Errors) == 0 {
		t.Fatal("tanggal tidak valid harus ditolak")
	}
}

const basketDoc = `query Basket($f: SalesFilter) {
  basketPairs(filter: $f, sort: LIFT, minPairOrders: 30, limit: 20) {
    appliedFrom appliedTo totalOrders
    pairs { productA nameA productB nameB pairOrders supportPct confidenceAB confidenceBA lift }
  }
  productCompanions(stockCode: "85123A", filter: $f, limit: 5) { stockCode name pairOrders confidence lift }
}`

// Kartu Keranjang + drill-down bersama Insight/Analytics lama tetap muat dalam batas (2 x 50 + 30 field kurang dari 400).
func TestBasketDocumentWithinComplexity(t *testing.T) {
	_, resp := post(t, noDBServer(), basketDoc, map[string]any{"f": map[string]any{"from": "2011-01-01"}})
	for _, e := range resp.Errors {
		switch e.Extensions["code"] {
		case "COMPLEXITY_LIMIT_EXCEEDED", "DEPTH_LIMIT_EXCEEDED", "GRAPHQL_PARSE_FAILED", "GRAPHQL_VALIDATION_FAILED":
			t.Fatalf("dokumen keranjang ditolak batas: %+v", e)
		}
	}
}

// Argumen di luar batas ditolak BAD_USER_INPUT sebelum menyentuh DB.
func TestBasketBadInputs(t *testing.T) {
	for _, q := range []string{
		`{ basketPairs(limit: 0) { totalOrders } }`,
		`{ basketPairs(limit: 101) { totalOrders } }`,
		`{ basketPairs(minPairOrders: 0) { totalOrders } }`,
		`{ basketPairs(filter: {from: "2011-02-01", to: "2011-01-01"}) { totalOrders } }`,
		`{ productCompanions(stockCode: "X", limit: 0) { name } }`,
		`{ productCompanions(stockCode: "X", limit: 101) { name } }`,
	} {
		_, resp := post(t, noDBServer(), q, nil)
		if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("%s: want BAD_USER_INPUT, got %+v", q, resp.Errors)
		}
	}
	_, resp := post(t, noDBServer(), `{ basketPairs(sort: NOPE) { totalOrders } }`, nil)
	if len(resp.Errors) == 0 {
		t.Fatal("enum tidak dikenal harus ditolak")
	}
}

// Kedua query keranjang lewat server + cache nyata (dua kali, kedua dari cache) terhadap data asli.
func TestBasketViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	cache := store.NewCache(store.PgRunStatus{Pool: pool})
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool, Cache: cache}), nil)
	vars := map[string]any{"f": map[string]any{"from": "2011-03-01", "to": "2011-05-31", "countries": []string{"Germany"}}}
	var first string
	for i := 0; i < 2; i++ {
		_, resp := post(t, h, basketDoc, vars)
		if len(resp.Errors) > 0 {
			t.Fatalf("galat: %+v", resp.Errors)
		}
		var d struct {
			BasketPairs struct {
				AppliedFrom, AppliedTo string
				TotalOrders            int
				Pairs                  []struct {
					ProductA, NameA, ProductB, NameB string
					PairOrders                       int
					Lift, ConfidenceAB, ConfidenceBA float64
				}
			}
			ProductCompanions []struct{ StockCode string }
		}
		if err := json.Unmarshal(resp.Data, &d); err != nil {
			t.Fatal(err)
		}
		if d.BasketPairs.AppliedFrom != "2011-02-27" || d.BasketPairs.AppliedTo != "2011-06-04" || d.BasketPairs.TotalOrders <= 0 ||
			len(d.BasketPairs.Pairs) == 0 || d.BasketPairs.Pairs[0].NameA == "" || d.BasketPairs.Pairs[0].Lift <= 0 {
			t.Fatalf("basketPairs %+v", d.BasketPairs)
		}
		if first == "" {
			first = string(resp.Data)
		} else if first != string(resp.Data) {
			t.Fatal("hasil cache berbeda")
		}
	}
	// tiruan: filter negara tidak mengubah kunci hasil (negara diabaikan)
	vars2 := map[string]any{"f": map[string]any{"from": "2011-03-01", "to": "2011-05-31"}}
	_, resp := post(t, h, basketDoc, vars2)
	if len(resp.Errors) > 0 || string(resp.Data) != first {
		t.Fatalf("negara harus diabaikan: %+v", resp.Errors)
	}
	// kode tak dikenal -> [] bukan galat
	_, resp = post(t, h, `{ productCompanions(stockCode: "NOPE-1") { stockCode } }`, nil)
	if len(resp.Errors) > 0 || !strings.Contains(string(resp.Data), `"productCompanions":[]`) {
		t.Fatalf("%s %+v", resp.Data, resp.Errors)
	}
}

const compareField = `productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {from: "2011-01-01", to: "2011-12-31"}) { stockCode }`

// productComparison berbobot 2 x ExpensiveFieldCost (dua jendela): 20 alias ditolak, dan batasnya
// dipatok persis: 3 alias x (100 + 1) = 303 lolos, 4 alias = 404 > 400 ditolak.
func TestProductComparisonComplexity(t *testing.T) {
	if graph.ProductComparisonCost != 2*graph.ExpensiveFieldCost {
		t.Fatalf("ProductComparisonCost = %d", graph.ProductComparisonCost)
	}
	aliases := func(n int) string {
		var sb strings.Builder
		sb.WriteString("{")
		for i := 0; i < n; i++ {
			fmt.Fprintf(&sb, " a%d: %s", i, compareField)
		}
		sb.WriteString(" }")
		return sb.String()
	}
	for _, n := range []int{4, 20} {
		_, resp := post(t, noDBServer(), aliases(n), nil)
		if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
			t.Fatalf("x%d: want COMPLEXITY_LIMIT_EXCEEDED, got %+v", n, resp.Errors)
		}
	}
	_, resp := post(t, noDBServer(), aliases(3), nil)
	for _, e := range resp.Errors {
		if e.Extensions["code"] == "COMPLEXITY_LIMIT_EXCEEDED" {
			t.Fatalf("x3 (303) harus lolos batas: %+v", e)
		}
	}
	// topProducts dengan sort tetap 50 + seleksi: 7 alias x 51 = 357 lolos, 8 x 51 = 408 ditolak.
	tp := func(n int) string {
		var sb strings.Builder
		sb.WriteString("{")
		for i := 0; i < n; i++ {
			fmt.Fprintf(&sb, " a%d: topProducts(sort: ORDERS) { stockCode }", i)
		}
		sb.WriteString(" }")
		return sb.String()
	}
	_, resp = post(t, noDBServer(), tp(8), nil)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
		t.Fatalf("topProducts x8: want COMPLEXITY_LIMIT_EXCEEDED, got %+v", resp.Errors)
	}
	_, resp = post(t, noDBServer(), tp(7), nil)
	for _, e := range resp.Errors {
		if e.Extensions["code"] == "COMPLEXITY_LIMIT_EXCEEDED" {
			t.Fatalf("topProducts x7 (357) harus lolos batas: %+v", e)
		}
	}
}

// Argumen productComparison di luar batas ditolak BAD_USER_INPUT sebelum menyentuh DB (server tanpa pool).
func TestProductComparisonBadInputs(t *testing.T) {
	for _, q := range []string{
		`{ productComparison(a: {from: "2011-02-01", to: "2011-01-01"}, b: {from: "2011-01-01", to: "2011-12-31"}) { stockCode } }`,
		`{ productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {from: "2011-12-31", to: "2011-01-01"}) { stockCode } }`,
		`{ productComparison(a: {from: "2010-01-01"}, b: {from: "2011-01-01", to: "2011-12-31"}) { stockCode } }`,
		`{ productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {to: "2011-12-31"}) { stockCode } }`,
		`{ productComparison(a: {}, b: {}) { stockCode } }`,
		`{ productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {from: "2011-01-01", to: "2011-12-31"}, first: 0) { stockCode } }`,
		`{ productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {from: "2011-01-01", to: "2011-12-31"}, first: 101) { stockCode } }`,
		`{ topProducts(first: 0, sort: CUSTOMERS) { stockCode } }`,
	} {
		_, resp := post(t, noDBServer(), q, nil)
		if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("%s: want BAD_USER_INPUT, got %+v", q, resp.Errors)
		}
	}
	for _, q := range []string{
		`{ productComparison(a: {from: "2010-01-01", to: "2010-12-31"}, b: {from: "2011-01-01", to: "2011-12-31"}, sort: NOPE) { stockCode } }`,
		`{ productComparison(b: {from: "2011-01-01", to: "2011-12-31"}) { stockCode } }`,
		`{ topProducts(sort: NOPE) { stockCode } }`,
	} {
		_, resp := post(t, noDBServer(), q, nil)
		if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "GRAPHQL_VALIDATION_FAILED" {
			t.Fatalf("%s: want GRAPHQL_VALIDATION_FAILED, got %+v", q, resp.Errors)
		}
	}
}

const productDoc = `query P($a: SalesFilter!, $b: SalesFilter!) {
  topProducts(filter: $b, first: 5, sort: ORDERS) { stockCode units revenue orders customers maxOrderUnits maxOrderUnitsSharePct bulkDriven sharePct }
  productComparison(a: $a, b: $b, first: 5, sort: DIFF) {
    stockCode description revenueA revenueB diff pctChange unitsA unitsB rankA rankB rankChange }
}`

// Lewat server + cache nyata (dua kali; kedua dari cache) pada data asli: hasil sama dengan store langsung.
func TestProductQueriesViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	cache := store.NewCache(store.PgRunStatus{Pool: pool})
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool, Cache: cache}), nil)
	uk := []string{"United Kingdom"}
	vars := map[string]any{
		"a": map[string]any{"from": "2010-01-01", "to": "2010-12-31", "countries": uk},
		"b": map[string]any{"from": "2011-01-01", "to": "2011-12-31", "countries": uk},
	}
	st := &store.Store{Pool: pool}
	ctx := context.Background()
	wantCmp, err := st.ProductComparison(ctx,
		model.SalesFilter{From: date(t, "2010-01-01"), To: date(t, "2010-12-31"), Countries: uk},
		model.SalesFilter{From: date(t, "2011-01-01"), To: date(t, "2011-12-31"), Countries: uk}, 5, model.ComparisonSortDiff, true)
	if err != nil {
		t.Fatal(err)
	}
	wantTop, err := st.TopProducts(ctx, &model.SalesFilter{From: date(t, "2011-01-01"), To: date(t, "2011-12-31"), Countries: uk}, 5, true, model.ProductSortOrders, true)
	if err != nil {
		t.Fatal(err)
	}
	var first string
	for i := 0; i < 2; i++ {
		_, resp := post(t, h, productDoc, vars)
		if len(resp.Errors) > 0 {
			t.Fatalf("galat: %+v", resp.Errors)
		}
		var d struct {
			TopProducts       []*model.ProductStat
			ProductComparison []*model.ProductDelta
		}
		if err := json.Unmarshal(resp.Data, &d); err != nil {
			t.Fatal(err)
		}
		if len(d.ProductComparison) != 5 || len(d.TopProducts) != 5 {
			t.Fatalf("len %d %d", len(d.ProductComparison), len(d.TopProducts))
		}
		for j := range wantCmp {
			g, w := d.ProductComparison[j], wantCmp[j]
			if g.StockCode != w.StockCode || g.Diff != w.Diff || g.RevenueA != w.RevenueA || g.RevenueB != w.RevenueB {
				t.Fatalf("perbandingan %d: %+v want %+v", j, *g, *w)
			}
			if j < len(wantTop) && (d.TopProducts[j].StockCode != wantTop[j].StockCode || d.TopProducts[j].Orders != wantTop[j].Orders) {
				t.Fatalf("top %d: %+v want %+v", j, *d.TopProducts[j], *wantTop[j])
			}
		}
		if first == "" {
			first = string(resp.Data)
		} else if first != string(resp.Data) {
			t.Fatal("hasil cache berbeda")
		}
	}
}

func date(t *testing.T, s string) *time.Time {
	t.Helper()
	v, err := time.Parse("2006-01-02", s)
	if err != nil {
		t.Fatal(err)
	}
	return &v
}

// Metrik tambahan yang diminta lewat fragment tetap memakai query lengkap (bukan nol dari query ringkas),
// dan seleksi tanpa metrik tambahan tetap benar (urutan sama).
func TestTopProductsDetailViaFragment(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool, Cache: store.NewCache(store.PgRunStatus{Pool: pool})}), nil)
	vars := map[string]any{"f": map[string]any{"from": "2011-11-01", "to": "2011-11-30"}}
	_, plain := post(t, h, `query($f: SalesFilter) { topProducts(filter: $f, first: 3) { stockCode revenue } }`, vars)
	_, frag := post(t, h, `query($f: SalesFilter) { topProducts(filter: $f, first: 3) { stockCode revenue ...D } }
fragment D on ProductStat { orders customers maxOrderUnits bulkDriven }`, vars)
	if len(plain.Errors) > 0 || len(frag.Errors) > 0 {
		t.Fatalf("%+v %+v", plain.Errors, frag.Errors)
	}
	var p, f struct{ TopProducts []*model.ProductStat }
	if err := json.Unmarshal(plain.Data, &p); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(frag.Data, &f); err != nil {
		t.Fatal(err)
	}
	if len(p.TopProducts) != 3 || len(f.TopProducts) != 3 {
		t.Fatalf("len %d %d", len(p.TopProducts), len(f.TopProducts))
	}
	for i := range f.TopProducts {
		g := f.TopProducts[i]
		if g.StockCode != p.TopProducts[i].StockCode || g.Revenue != p.TopProducts[i].Revenue {
			t.Fatalf("baris %d berbeda: %+v vs %+v", i, *g, *p.TopProducts[i])
		}
		if g.Orders <= 0 || g.Customers <= 0 || g.MaxOrderUnits <= 0 {
			t.Fatalf("fragment tidak memicu query lengkap: %+v", *g)
		}
	}
}

// Bobot query P5 dan batas alias (MaxComplexity 400): newCustomers/countryRetention = 50 + seleksi,
// rejectReasons = 10 + seleksi. Batas dipatok persis: 7 x 51 = 357 lolos, 8 x 51 = 408 ditolak;
// countryRetention dengan segmen 7 x 53 = 371 lolos, 8 x 53 = 424 ditolak; rejectReasons
// 36 x 11 = 396 lolos, 37 x 11 = 407 ditolak.
func TestCustomerAndRejectQueriesComplexity(t *testing.T) {
	aliases := func(field string, n int) string {
		var sb strings.Builder
		sb.WriteString("{")
		for i := 0; i < n; i++ {
			fmt.Fprintf(&sb, " a%d: %s", i, field)
		}
		sb.WriteString(" }")
		return sb.String()
	}
	cases := []struct {
		field      string
		pass, fail int
	}{
		{"newCustomers { country }", 7, 8},
		{"newCustomers(grain: QUARTER) { country }", 7, 8},
		{"countryRetention { country segments { segment } }", 7, 8},
		{"rejectReasons { runId }", 36, 37},
	}
	for _, c := range cases {
		_, resp := post(t, noDBServer(), aliases(c.field, c.fail), nil)
		if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
			t.Fatalf("%s x%d: want COMPLEXITY_LIMIT_EXCEEDED, got %+v", c.field, c.fail, resp.Errors)
		}
		_, resp = post(t, noDBServer(), aliases(c.field, c.pass), nil)
		for _, e := range resp.Errors {
			if e.Extensions["code"] == "COMPLEXITY_LIMIT_EXCEEDED" {
				t.Fatalf("%s x%d harus lolos batas: %+v", c.field, c.pass, e)
			}
		}
	}
}

// Input newCustomers yang salah ditolak BAD_USER_INPUT sebelum menyentuh DB (server tanpa pool).
func TestNewCustomersBadInputs(t *testing.T) {
	many := make([]string, graph.MaxCountries+1)
	for i := range many {
		many[i] = fmt.Sprintf("%q", "x")
	}
	for _, q := range []string{
		`{ newCustomers(filter: {from: "2011-02-01", to: "2011-01-01"}) { country } }`,
		`{ newCustomers(filter: {countries: [` + strings.Join(many, ",") + `]}, grain: QUARTER) { country } }`,
		`{ newCustomers(filter: {countries: ["` + strings.Repeat("x", graph.MaxCountryLen+1) + `"]}) { country } }`,
	} {
		_, resp := post(t, noDBServer(), q, nil)
		if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" {
			t.Fatalf("%.80s: want BAD_USER_INPUT, got %+v", q, resp.Errors)
		}
	}
	_, resp := post(t, noDBServer(), `{ newCustomers(grain: WEEK) { country } }`, nil)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "GRAPHQL_VALIDATION_FAILED" {
		t.Fatalf("grain WEEK: want GRAPHQL_VALIDATION_FAILED, got %+v", resp.Errors)
	}
}

const customerDoc = `query C($f: SalesFilter, $r: ID) {
  newCustomers(filter: $f, grain: QUARTER) { periodStart country newCustomers returningCustomers }
  countryRetention { country customers repeatCustomers repeatRatePct ordersPerCustomer segments { segment customers revenue } }
  rejectReasons(runId: $r) { runId raw processed rejected detailRecorded reasons { reason rows sharePct quantity revenue } }
}`

// Lewat server pada data asli: dokumen tiga query lolos batas; angka sama dengan store langsung;
// run tak dikenal -> BAD_USER_INPUT dengan data null.
func TestCustomerQueriesViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)
	vars := map[string]any{
		"f": map[string]any{"from": "2010-10-01", "to": "2010-12-31", "countries": []string{"United Kingdom"}},
	}
	_, resp := post(t, h, customerDoc, vars)
	if len(resp.Errors) > 0 {
		t.Fatalf("galat: %+v", resp.Errors)
	}
	var d struct {
		NewCustomers []struct {
			PeriodStart, Country             string
			NewCustomers, ReturningCustomers int
		}
		CountryRetention []*model.CountryRetention
		RejectReasons    *model.RejectSummary
	}
	if err := json.Unmarshal(resp.Data, &d); err != nil {
		t.Fatal(err)
	}
	if len(d.NewCustomers) != 1 || d.NewCustomers[0].PeriodStart != "2010-10-01" || d.NewCustomers[0].Country != "United Kingdom" || d.NewCustomers[0].ReturningCustomers != 1752 {
		t.Fatalf("newCustomers: %s", resp.Data)
	}
	sum := 0
	for _, c := range d.CountryRetention {
		sum += c.Customers
	}
	if sum != 5852 || d.RejectReasons == nil || d.RejectReasons.RunID == "" {
		t.Fatalf("countryRetention sum %d, rejectReasons %+v", sum, d.RejectReasons)
	}
	_, resp = post(t, h, `query($r: ID) { rejectReasons(runId: $r) { runId } }`, map[string]any{"r": "bi-test-tidak-ada"})
	if len(resp.Errors) != 1 || resp.Errors[0].Extensions["code"] != "BAD_USER_INPUT" || string(resp.Data) != "null" {
		t.Fatalf("run tak dikenal: %+v data %s", resp.Errors, resp.Data)
	}
}

// Dua query model ML lewat server pada data fixture: nilai tepat; tanpa run -> null (data kosong, tanpa galat).
func TestChurnAndClusterQueriesViaGraphQL(t *testing.T) {
	pool, _ := testdb.Pool(t)
	admin := testdb.AdminPool(t)
	ctx := context.Background()
	const doc = `{
  churnOverview { runId algorithm asOf horizonDays auc scoredCustomers bands { band customers avgProbability } }
  customerClusters { runId k silhouette asOf clusters { cluster label customers avgRevenue revenueSharePct } }
}`
	h := graph.NewServer(testOpts(), graph.NewSchema(&graph.Resolver{Pool: pool}), nil)

	var real int
	if err := admin.QueryRow(ctx, "SELECT count(*) FROM ops.model_runs WHERE run_id NOT LIKE 'bi-test-%'").Scan(&real); err != nil {
		t.Fatal(err)
	}
	if real == 0 {
		_, resp := post(t, h, doc, nil)
		if len(resp.Errors) > 0 || string(resp.Data) != `{"churnOverview":null,"customerClusters":null}` {
			t.Fatalf("tanpa run: %+v data %s", resp.Errors, resp.Data)
		}
	}

	churnID := fmt.Sprintf("bi-test-gql-churn-%d", time.Now().UnixNano())
	cluID := fmt.Sprintf("bi-test-gql-clu-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		for _, q := range []string{
			"DELETE FROM marts.customer_churn_score WHERE model_run_id LIKE 'bi-test-gql-%'",
			"DELETE FROM marts.customer_cluster_summary WHERE model_run_id LIKE 'bi-test-gql-%'",
			"DELETE FROM ops.model_runs WHERE run_id LIKE 'bi-test-gql-%'",
		} {
			if _, err := admin.Exec(context.Background(), q); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	for _, q := range []string{
		fmt.Sprintf(`INSERT INTO ops.model_runs VALUES ('%s','churn', now() + interval '9 seconds','logistic_regression','{}',
 '{"as_of":"2011-12-09","horizon_days":90,"train_until":"2011-06-30","test_from":"2011-07-01","train_rows":10,"test_rows":5,"base_rate":0.3,"auc":0.8,"precision":0.6,"recall":0.5,"threshold":0.5,"scored_customers":2}')`, churnID),
		fmt.Sprintf(`INSERT INTO marts.customer_churn_score VALUES (%d,'2011-12-09',0.25,'LOW','%s'),(%d,'2011-12-09',0.75,'HIGH','%s')`,
			900000000+time.Now().UnixNano()%100000000, churnID, 900000000+(time.Now().UnixNano()+1)%100000000, churnID),
		fmt.Sprintf(`INSERT INTO ops.model_runs VALUES ('%s','cluster', now() + interval '9 seconds','kmeans','{}','{"k":1,"silhouette":0.6,"as_of":"2011-12-09"}')`, cluID),
		fmt.Sprintf(`INSERT INTO marts.customer_cluster_summary VALUES ('%s',0,'loyal',7,100,12.5,3.25,1500.5,100)`, cluID),
	} {
		if _, err := admin.Exec(ctx, q); err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	_, resp := post(t, h, doc, nil)
	if len(resp.Errors) > 0 {
		t.Fatalf("galat: %+v", resp.Errors)
	}
	var d struct {
		ChurnOverview *struct {
			RunID, Algorithm, AsOf       string
			HorizonDays, ScoredCustomers int
			Auc                          float64
			Bands                        []*model.ChurnBand
		}
		CustomerClusters *struct {
			RunID, AsOf string
			K           int
			Silhouette  float64
			Clusters    []*model.CustomerCluster
		}
	}
	if err := json.Unmarshal(resp.Data, &d); err != nil {
		t.Fatal(err)
	}
	co, cc := d.ChurnOverview, d.CustomerClusters
	if co == nil || co.RunID != churnID || co.Auc != 0.8 || co.HorizonDays != 90 || co.ScoredCustomers != 2 || len(co.Bands) != 3 ||
		co.Bands[0].Band != model.RiskBandLow || co.Bands[0].Customers != 1 || co.Bands[1].Customers != 0 || co.Bands[2].Customers != 1 || co.Bands[2].AvgProbability != 0.75 {
		t.Fatalf("churnOverview: %s", resp.Data)
	}
	if cc == nil || cc.RunID != cluID || cc.K != 1 || cc.Silhouette != 0.6 || len(cc.Clusters) != 1 || cc.Clusters[0].AvgRevenue != "1500.50" || cc.Clusters[0].Label != "loyal" {
		t.Fatalf("customerClusters: %s", resp.Data)
	}
	// Bobot query: dokumen satu kali lolos; 40 alias ditolak (10 + seleksi per alias).
	var sb strings.Builder
	sb.WriteString("{")
	for i := 0; i < 40; i++ {
		fmt.Fprintf(&sb, " a%d: churnOverview { runId }", i)
	}
	sb.WriteString(" }")
	_, resp = post(t, noDBServer(), sb.String(), nil)
	if len(resp.Errors) == 0 || resp.Errors[0].Extensions["code"] != "COMPLEXITY_LIMIT_EXCEEDED" {
		t.Fatalf("40 alias churnOverview harus ditolak: %+v", resp.Errors)
	}
}
