package apiclient

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"time"
)

const (
	maxResponseBytes = 1 << 20 // batas baca respons API: 1 MiB
	msgGeneric       = "Terjadi kesalahan pada API."
	msgUnreachable   = "API BI tidak terjangkau."
)

// Client memanggil API GraphQL BI. Semua galatnya bertipe *ToolError.
type Client struct {
	url string
	hc  *http.Client
}

// NewClient membuat klien; hc nil memakai http.Client dengan timeout 10 detik.
func NewClient(apiURL string, hc *http.Client) *Client {
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	return &Client{url: apiURL, hc: hc}
}

type gqlError struct {
	Message    string `json:"message"`
	Extensions struct {
		Code string `json:"code"`
	} `json:"extensions"`
}

// Do menjalankan satu operasi bernama dan men-decode field data ke out.
// Pesan galat tidak pernah memuat URL atau isi mentah respons.
func (c *Client) Do(ctx context.Context, op, query string, vars map[string]any, out any) error {
	if vars == nil {
		vars = map[string]any{} // kirim {} bukan null
	}
	body, err := json.Marshal(map[string]any{"operationName": op, "query": query, "variables": vars})
	if err != nil {
		return &ToolError{Msg: msgGeneric}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url, bytes.NewReader(body))
	if err != nil {
		return &ToolError{Msg: msgUnreachable}
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.hc.Do(req)
	if err != nil {
		return &ToolError{Msg: msgUnreachable}
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes+1))
	if err != nil {
		return &ToolError{Msg: msgUnreachable}
	}
	if len(raw) > maxResponseBytes {
		return &ToolError{Msg: msgGeneric}
	}
	var parsed struct {
		Data   json.RawMessage `json:"data"`
		Errors []gqlError      `json:"errors"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return &ToolError{Msg: msgGeneric}
	}
	if len(parsed.Errors) > 0 {
		for _, e := range parsed.Errors {
			if e.Extensions.Code == "BAD_USER_INPUT" {
				return &ToolError{Msg: "Masukan tidak valid: " + e.Message}
			}
		}
		return &ToolError{Msg: msgGeneric}
	}
	if resp.StatusCode != http.StatusOK {
		return &ToolError{Msg: msgGeneric}
	}
	if out != nil {
		// data kosong/null tanpa errors bukan hasil sah: jangan dibaca sebagai nol.
		if d := bytes.TrimSpace(parsed.Data); len(d) == 0 || string(d) == "null" {
			return &ToolError{Msg: msgGeneric}
		}
		if err := json.Unmarshal(parsed.Data, out); err != nil {
			return &ToolError{Msg: msgGeneric}
		}
	}
	return nil
}
