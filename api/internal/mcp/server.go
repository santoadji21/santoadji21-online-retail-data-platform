package mcp

import (
	"context"
	_ "embed"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
	"capstone/bi-api/internal/mcp/tools"
)

// serverGlossary adalah catatan batasan data yang disajikan sebagai resource.
//
//go:embed glossary.md
var serverGlossary string

const serverGlossaryURI = "glossary://caveats"

// NewServer merakit server MCP: 25 tool read-only (termasuk search dan fetch untuk konektor ChatGPT),
// resource glosarium, dan dua prompt.
func NewServer(c *apiclient.Client) *mcp.Server {
	s := mcp.NewServer(&mcp.Implementation{Name: "retail-bi", Version: "0.1.0"}, nil)
	// Daftar tool disederhanakan untuk klien seperti ChatGPT (lihat toolscompat.go).
	s.AddReceivingMiddleware(toolsListCompat)
	tools.Register(s, c)

	s.AddResource(&mcp.Resource{
		URI:         serverGlossaryURI,
		Name:        "caveats",
		Title:       "Catatan data dan batasan",
		Description: "Mata uang, rentang data, periode parsial, batasan prakiraan dan RFM. Baca sebelum menjawab.",
		MIMEType:    "text/markdown",
	}, func(_ context.Context, _ *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{
			URI: serverGlossaryURI, MIMEType: "text/markdown", Text: serverGlossary,
		}}}, nil
	})

	serverRegisterPrompts(s)
	return s
}
