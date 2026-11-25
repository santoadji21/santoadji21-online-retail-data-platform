package mcp

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// fakeServer meniru API GraphQL: jawaban dipilih menurut operationName dan permintaan
// terakhir per operasi dicatat. Jawaban berawalan "ERR:" diikuti JSON array errors.
type fakeServer struct {
	URL  string
	srv  *httptest.Server
	mu   sync.Mutex
	vars map[string]map[string]any
	n    map[string]int
}

func (f *fakeServer) Close() { f.srv.Close() }

// lastVars mengembalikan variabel permintaan terakhir untuk op (nil bila belum ada).
func (f *fakeServer) lastVars(op string) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.vars[op]
}

// calls mengembalikan jumlah permintaan untuk op.
func (f *fakeServer) calls(op string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.n[op]
}

func fakeAPI(t *testing.T, answers map[string]string) *fakeServer {
	t.Helper()
	f := &fakeServer{vars: map[string]map[string]any{}, n: map[string]int{}}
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

func fakeClient(t *testing.T, answers map[string]string) (*Client, *fakeServer) {
	t.Helper()
	f := fakeAPI(t, answers)
	return NewClient(f.URL, nil), f
}
