package mcp

import (
	"encoding/json"
	"errors"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// okResult membungkus data dan provenance. Teks JSON ikut disertakan agar klien tanpa
// structured output tetap melihat datanya; Envelope menjadi output bertipe.
func okResult(data any, prov Provenance) (*mcp.CallToolResult, Envelope, error) {
	env := Envelope{Data: data, Provenance: prov}
	b, err := json.Marshal(env)
	if err != nil {
		return errResult(&ToolError{Msg: "Terjadi kesalahan pada API."})
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(b)}}}, env, nil
}

// errResult memetakan galat ke hasil IsError. Hanya *ToolError yang pesannya ditampilkan.
func errResult(err error) (*mcp.CallToolResult, Envelope, error) {
	msg := "Terjadi kesalahan pada API."
	var te *ToolError
	if errors.As(err, &te) {
		msg = te.Msg
	}
	return &mcp.CallToolResult{
		IsError: true,
		Content: []mcp.Content{&mcp.TextContent{Text: msg}},
	}, Envelope{}, nil
}
