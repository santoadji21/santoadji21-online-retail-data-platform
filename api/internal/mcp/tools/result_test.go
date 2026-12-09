package tools

import (
	"errors"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

func textOf(t *testing.T, r *mcp.CallToolResult) string {
	t.Helper()
	if len(r.Content) != 1 {
		t.Fatalf("konten = %d, ingin 1", len(r.Content))
	}
	tc, ok := r.Content[0].(*mcp.TextContent)
	if !ok {
		t.Fatalf("bukan TextContent: %T", r.Content[0])
	}
	return tc.Text
}

func TestOkResultCarriesProvenance(t *testing.T) {
	prov := Provenance{Currency: "GBP", Source: "kpis", PartialPeriods: true}
	res, env, err := OkResult(map[string]any{"revenue": "1.00"}, prov)
	if err != nil || res.IsError {
		t.Fatalf("err=%v isError=%v", err, res.IsError)
	}
	if env.Provenance.Source != "kpis" || env.Provenance.Currency != "GBP" || !env.Provenance.PartialPeriods {
		t.Fatalf("provenance = %+v", env.Provenance)
	}
	txt := textOf(t, res)
	if !strings.Contains(txt, `"source":"kpis"`) || !strings.Contains(txt, `"revenue":"1.00"`) {
		t.Fatalf("teks = %s", txt)
	}
}

func TestErrResultToolError(t *testing.T) {
	res, env, err := ErrResult(&apiclient.ToolError{Msg: "Negara tidak ditemukan: Narnia"})
	if err != nil || !res.IsError || textOf(t, res) != "Negara tidak ditemukan: Narnia" {
		t.Fatalf("hasil salah: %+v err=%v", res, err)
	}
	if env.Data != nil || env.Provenance.Source != "" {
		t.Fatal("envelope harus nol")
	}
}

func TestErrResultPlainErrorGeneric(t *testing.T) {
	res, _, err := ErrResult(errors.New("pq: password=rahasia"))
	if err != nil || !res.IsError {
		t.Fatal("harus IsError tanpa galat protokol")
	}
	txt := textOf(t, res)
	if txt != "Terjadi kesalahan pada API." || strings.Contains(txt, "rahasia") {
		t.Fatalf("teks = %q", txt)
	}
}
