// Package mcptest berisi API GraphQL palsu untuk tes konektor MCP. Paket ini mengimpor testing
// dan hanya dimaksudkan untuk berkas _test.
package mcptest

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"capstone/bi-api/internal/mcp/apiclient"
)

// FakeServer meniru API GraphQL: jawaban dipilih menurut operationName dan permintaan
// terakhir per operasi dicatat. Jawaban berawalan "ERR:" diikuti JSON array errors.
type FakeServer struct {
	URL  string
	srv  *httptest.Server
	mu   sync.Mutex
	vars map[string]map[string]any
	n    map[string]int
}

func (f *FakeServer) Close() { f.srv.Close() }

// LastVars mengembalikan variabel permintaan terakhir untuk op (nil bila belum ada).
func (f *FakeServer) LastVars(op string) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.vars[op]
}

// Calls mengembalikan jumlah permintaan untuk op.
func (f *FakeServer) Calls(op string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.n[op]
}

// FakeAPI menjalankan server palsu; answers memetakan operationName ke JSON data atau "ERR:[...]".
func FakeAPI(t *testing.T, answers map[string]string) *FakeServer {
	t.Helper()
	f := &FakeServer{vars: map[string]map[string]any{}, n: map[string]int{}}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		var req struct {
			OperationName string         `json:"operationName"`
			Variables     map[string]any `json:"variables"`
		}
		_ = json.Unmarshal(b, &req)
		f.mu.Lock()
		f.vars[req.OperationName] = req.Variables
		f.n[req.OperationName]++
		f.mu.Unlock()
		ans, ok := answers[req.OperationName]
		if !ok {
			http.Error(w, "operasi tak terdaftar", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if rest, isErr := strings.CutPrefix(ans, "ERR:"); isErr {
			_, _ = w.Write([]byte(`{"errors":` + rest + `}`))
			return
		}
		_, _ = w.Write([]byte(`{"data":` + ans + `}`))
	}))
	f.URL = f.srv.URL
	t.Cleanup(f.srv.Close)
	return f
}

// FakeClient membuat apiclient.Client yang menunjuk ke FakeAPI.
func FakeClient(t *testing.T, answers map[string]string) (*apiclient.Client, *FakeServer) {
	t.Helper()
	f := FakeAPI(t, answers)
	return apiclient.NewClient(f.URL, nil), f
}
