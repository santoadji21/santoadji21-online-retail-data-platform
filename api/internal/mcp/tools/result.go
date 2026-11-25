package tools

import (
	"encoding/json"
	"errors"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// msgGeneric adalah pesan galat generik yang aman untuk agen (sama dengan milik apiclient).
const msgGeneric = "Terjadi kesalahan pada API."

// OkResult membungkus data dan provenance. Teks JSON ikut disertakan agar klien tanpa
// structured output tetap melihat datanya; Envelope menjadi output bertipe.
func OkResult(data any, prov Provenance) (*mcp.CallToolResult, Envelope, error) {
	env := Envelope{Data: data, Provenance: prov}
	b, err := json.Marshal(env)
	if err != nil {
		return ErrResult(&apiclient.ToolError{Msg: "Terjadi kesalahan pada API."})
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(b)}}}, env, nil
}

// ErrResult memetakan galat ke hasil IsError. Hanya *apiclient.ToolError yang pesannya ditampilkan.
func ErrResult(err error) (*mcp.CallToolResult, Envelope, error) {
	msg := "Terjadi kesalahan pada API."
	var te *apiclient.ToolError
	if errors.As(err, &te) {
		msg = te.Msg
	}
	return &mcp.CallToolResult{
		IsError: true,
		Content: []mcp.Content{&mcp.TextContent{Text: msg}},
	}, Envelope{}, nil
}
