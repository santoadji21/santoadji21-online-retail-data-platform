package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

// protocolTestServer: handler HTTP asli (NewHTTPHandler, mode demo tunnel: tanpa auth + path rahasia) di depan
// server MCP lengkap dengan API GraphQL palsu.
func protocolTestServer(t *testing.T) (*httptest.Server, string) {
	t.Helper()
	c, _ := mcptest.FakeClient(t, map[string]string{"Kpis": `{"kpis":{"revenue":"17068582.72","orders":1,"units":1,"customers":1,"avgOrderValue":"1","dataFrom":"2009-12-01","dataTo":"2011-12-09","isPartial":true,"yoy":null}}`})
	path := "/mcp/0123456789abcdef0123456789abcdef"
	h, err := NewHTTPHandler(Config{Host: "127.0.0.1", AuthMode: AuthNone, Path: path, AllowedOrigins: []string{"https://chatgpt.com"}}, NewServer(c))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv, srv.URL + path
}

// Klien go-sdk terbaru menegosiasikan protokol 2026-07-28, sama seperti ChatGPT. Server stateful menolaknya;
// server stateless (kita) harus bisa daftar tool dan memanggilnya.
func TestLatestProtocolClientListsAndCallsTools(t *testing.T) {
	_, url := protocolTestServer(t)
	ctx := context.Background()
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "openai-mcp", Version: "1.0.0"}, nil).
		Connect(ctx, &mcp.StreamableClientTransport{Endpoint: url}, nil)
	if err != nil {
		t.Fatalf("connect (protokol terbaru) gagal: %v", err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	tools, err := cs.ListTools(ctx, nil)
	if err != nil || len(tools.Tools) != 25 {
		t.Fatalf("tools/list: %v, %d tool", err, len(tools.Tools))
	}
	res, err := cs.CallTool(ctx, &mcp.CallToolParams{Name: "get_kpis", Arguments: map[string]any{}})
	if err != nil || res.IsError {
		t.Fatalf("get_kpis: %v %+v", err, res)
	}
	if txt := res.Content[0].(*mcp.TextContent).Text; !strings.Contains(txt, "17068582.72") {
		t.Fatalf("get_kpis: %s", txt)
	}
}

// Klien lama (2025-06-18, mis. Claude Code): initialize lalu tools/list tanpa Mcp-Session-Id tetap jalan.
func TestLegacyProtocolClientWorksWithoutSession(t *testing.T) {
	_, url := protocolTestServer(t)
	post := func(body string) (int, string, http.Header) {
		req, _ := http.NewRequest(http.MethodPost, url, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		req.Header.Set("Origin", "https://chatgpt.com")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b), resp.Header
	}
	code, body, hdr := post(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"legacy","version":"0"}}}`)
	if code != http.StatusOK || !strings.Contains(body, `"protocolVersion":"2025-06-18"`) {
		t.Fatalf("initialize: %d %s", code, body)
	}
	if hdr.Get("Mcp-Session-Id") != "" {
		t.Fatal("server stateless tidak boleh memberi Mcp-Session-Id")
	}
	code, body, _ = post(`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`)
	if code != http.StatusOK {
		t.Fatalf("tools/list: %d %s", code, body)
	}
	i := strings.Index(body, "{")
	var msg struct {
		Result struct {
			Tools []struct{ Name string } `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(body[i:])), &msg); err != nil || len(msg.Result.Tools) != 25 {
		t.Fatalf("tools/list legacy: %v %s", err, body)
	}
}

// Klien gaya ChatGPT (openai-mcp, protokol 2026-07-28, SEP-2575): tanpa initialize dan tanpa sesi; tiap panggilan
// membawa header MCP-Protocol-Version, Mcp-Method (dan Mcp-Name untuk tools/call), serta _meta protokol. Tidak ada fallback ke versi lama. Server stateful menjawab
// server/discover hanya dengan versi lama, lalu ChatGPT berhenti ("couldn't complete MCP setup"), dan menolak
// tools/list 2026-07-28. Tes ini gagal bila Stateless dimatikan.
func TestChatGPTStyle20260728ClientWithoutFallback(t *testing.T) {
	_, url := protocolTestServer(t)
	meta := `"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28",` +
		`"io.modelcontextprotocol/clientInfo":{"name":"openai-mcp","version":"1.0.0"},` +
		`"io.modelcontextprotocol/clientCapabilities":{}}`
	call := func(id int, method, params string) (int, string) {
		body := `{"jsonrpc":"2.0","id":` + string(rune('0'+id)) + `,"method":"` + method + `","params":{` + params + `}}`
		req, _ := http.NewRequest(http.MethodPost, url, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		req.Header.Set("MCP-Protocol-Version", "2026-07-28")
		req.Header.Set("Mcp-Method", method) // header wajib SEP-2575, harus sama dengan body
		if method == "tools/call" {
			req.Header.Set("Mcp-Name", "get_kpis")
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b)
	}
	code, body := call(1, "server/discover", meta)
	if code != http.StatusOK || !strings.Contains(body, `"2026-07-28"`) {
		t.Fatalf("server/discover harus menawarkan 2026-07-28: %d %s", code, body)
	}
	code, body = call(2, "tools/list", meta)
	if code != http.StatusOK || !strings.Contains(body, `"name":"search"`) || !strings.Contains(body, `"name":"get_kpis"`) {
		t.Fatalf("tools/list 2026-07-28: %d %.300s", code, body)
	}
	code, body = call(3, "tools/call", `"name":"get_kpis","arguments":{},`+meta)
	if code != http.StatusOK || !strings.Contains(body, "17068582.72") {
		t.Fatalf("tools/call 2026-07-28: %d %.300s", code, body)
	}
}

// Daftar tool yang dilihat ChatGPT: tanpa outputSchema, tanpa subskema boolean, tanpa tipe gabungan dengan null;
// tiap inputSchema tetap objek dengan properties. Registri asli tidak berubah (validasi server memakai skema asli).
func TestToolsListIsSimplifiedForChatGPT(t *testing.T) {
	_, url := protocolTestServer(t)
	ctx := context.Background()
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "openai-mcp", Version: "1.0.0"}, nil).
		Connect(ctx, &mcp.StreamableClientTransport{Endpoint: url}, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	res, err := cs.ListTools(ctx, nil)
	if err != nil || len(res.Tools) != 25 {
		t.Fatalf("tools/list: %v", err)
	}
	var walk func(path string, v any)
	walk = func(path string, v any) {
		switch x := v.(type) {
		case bool:
			t.Errorf("%s: subskema boolean", path)
		case map[string]any:
			if typ, ok := x["type"].([]any); ok {
				t.Errorf("%s: tipe gabungan %v", path, typ)
			}
			for k, c := range x {
				if k == "properties" {
					for n, p := range c.(map[string]any) {
						walk(path+"."+n, p)
					}
				} else if k == "items" || k == "additionalProperties" {
					if _, isBool := c.(bool); isBool && k == "additionalProperties" {
						continue // additionalProperties:false adalah aturan, bukan subskema
					}
					walk(path+"."+k, c)
				}
			}
		}
	}
	for _, tl := range res.Tools {
		if tl.OutputSchema != nil {
			t.Errorf("%s: outputSchema masih dikirim", tl.Name)
		}
		b, _ := json.Marshal(tl.InputSchema)
		var in map[string]any
		if err := json.Unmarshal(b, &in); err != nil || in["type"] != "object" {
			t.Fatalf("%s: inputSchema bukan objek: %s", tl.Name, b)
		}
		walk(tl.Name, in)
	}
	// Hasil panggilan tetap membawa structuredContent walau outputSchema tidak diiklankan.
	call, err := cs.CallTool(ctx, &mcp.CallToolParams{Name: "get_kpis", Arguments: map[string]any{}})
	if err != nil || call.IsError || call.StructuredContent == nil {
		t.Fatalf("get_kpis: %v %+v", err, call)
	}
}
