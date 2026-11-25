package apiclient_test

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"capstone/bi-api/internal/mcp/apiclient"
	"capstone/bi-api/internal/mcp/mcptest"
)

func wantToolErr(t *testing.T, err error, msg string) {
	t.Helper()
	var te *apiclient.ToolError
	if !errors.As(err, &te) {
		t.Fatalf("galat bukan *apiclient.ToolError: %v", err)
	}
	if te.Msg != msg {
		t.Fatalf("pesan = %q, ingin %q", te.Msg, msg)
	}
}

func TestDoSuccess(t *testing.T) {
	c, f := mcptest.FakeClient(t, map[string]string{"Kpis": `{"kpis":{"revenue":"17068582.72"}}`})
	var out struct {
		Kpis struct {
			Revenue string `json:"revenue"`
		} `json:"kpis"`
	}
	if err := c.Do(context.Background(), "Kpis", "query Kpis{x}", map[string]any{"a": 1}, &out); err != nil {
		t.Fatal(err)
	}
	if out.Kpis.Revenue != "17068582.72" {
		t.Fatalf("revenue = %q", out.Kpis.Revenue)
	}
	if f.LastVars("Kpis")["a"] != float64(1) || f.Calls("Kpis") != 1 {
		t.Fatal("variabel/hitungan tidak tercatat")
	}
}

func TestDoBadUserInputMapped(t *testing.T) {
	c, _ := mcptest.FakeClient(t, map[string]string{"Kpis": `ERR:[{"message":"from setelah to","extensions":{"code":"BAD_USER_INPUT"}}]`})
	wantToolErr(t, c.Do(context.Background(), "Kpis", "q", nil, nil), "Masukan tidak valid: from setelah to")
}

func TestDoOtherCodeGeneric(t *testing.T) {
	c, _ := mcptest.FakeClient(t, map[string]string{"Kpis": `ERR:[{"message":"pq: rahasia","extensions":{"code":"INTERNAL"}}]`})
	err := c.Do(context.Background(), "Kpis", "q", nil, nil)
	wantToolErr(t, err, "Terjadi kesalahan pada API.")
	if strings.Contains(err.Error(), "rahasia") {
		t.Fatal("pesan asli bocor")
	}
}

func TestDoUnreachable(t *testing.T) {
	c, f := mcptest.FakeClient(t, nil)
	f.Close()
	err := c.Do(context.Background(), "Kpis", "q", nil, nil)
	wantToolErr(t, err, "API BI tidak terjangkau.")
	if strings.Contains(err.Error(), "127.0.0.1") {
		t.Fatal("URL bocor")
	}
}

func TestDoContextCancelled(t *testing.T) {
	slow := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
		case <-time.After(5 * time.Second):
		}
	}))
	defer slow.Close()
	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(50*time.Millisecond, cancel)
	start := time.Now()
	err := apiclient.NewClient(slow.URL, nil).Do(ctx, "Kpis", "q", nil, nil)
	var te *apiclient.ToolError
	if !errors.As(err, &te) {
		t.Fatalf("bukan *apiclient.ToolError: %v", err)
	}
	if time.Since(start) > time.Second {
		t.Fatal("pembatalan tidak dihormati")
	}
}

func TestDoCapsResponse(t *testing.T) {
	big := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"data":{"x":"` + strings.Repeat("a", 2<<20) + `"}}`))
	}))
	defer big.Close()
	var out map[string]any
	wantToolErr(t, apiclient.NewClient(big.URL, nil).Do(context.Background(), "Kpis", "q", nil, &out), "Terjadi kesalahan pada API.")
}

func rawServer(t *testing.T, body string, gotBody *string) *apiclient.Client {
	t.Helper()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if gotBody != nil {
			b, _ := io.ReadAll(r.Body)
			*gotBody = string(b)
		}
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(s.Close)
	return apiclient.NewClient(s.URL, nil)
}

func TestDoNullDataIsError(t *testing.T) {
	var out map[string]any
	wantToolErr(t, rawServer(t, `{"data":null}`, nil).Do(context.Background(), "Kpis", "q", nil, &out), "Terjadi kesalahan pada API.")
}

func TestDoMissingDataIsError(t *testing.T) {
	var out map[string]any
	wantToolErr(t, rawServer(t, `{}`, nil).Do(context.Background(), "Kpis", "q", nil, &out), "Terjadi kesalahan pada API.")
}

func TestDoNullFieldInsideDataIsOK(t *testing.T) {
	c, _ := mcptest.FakeClient(t, map[string]string{"YearForecast": `{"yearForecast":null}`})
	var out struct {
		YearForecast *struct{} `json:"yearForecast"`
	}
	if err := c.Do(context.Background(), "YearForecast", "q", nil, &out); err != nil || out.YearForecast != nil {
		t.Fatalf("err=%v out=%+v", err, out)
	}
	c2, _ := mcptest.FakeClient(t, map[string]string{"X": `{}`})
	var m map[string]any
	if err := c2.Do(context.Background(), "X", "q", nil, &m); err != nil {
		t.Fatal(err)
	}
}

func TestDoBadUserInputNotFirst(t *testing.T) {
	c, _ := mcptest.FakeClient(t, map[string]string{"Kpis": `ERR:[{"message":"x","extensions":{"code":"INTERNAL"}},{"message":"from setelah to","extensions":{"code":"BAD_USER_INPUT"}}]`})
	wantToolErr(t, c.Do(context.Background(), "Kpis", "q", nil, nil), "Masukan tidak valid: from setelah to")
}

func TestDoNilVarsSentAsEmptyObject(t *testing.T) {
	var got string
	c := rawServer(t, `{"data":{}}`, &got)
	var out map[string]any
	if err := c.Do(context.Background(), "Kpis", "q", nil, &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, `"variables":{}`) {
		t.Fatalf("body = %s", got)
	}
}
