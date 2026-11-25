package mcp

import (
	"context"
	_ "embed"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// serverGlossary adalah catatan batasan data yang disajikan sebagai resource.
//
//go:embed glossary.md
var serverGlossary string

const serverGlossaryURI = "glossary://caveats"

// NewServer merakit server MCP: 17 tool read-only, resource glosarium, dan dua prompt.
func NewServer(c *Client) *mcp.Server {
	s := mcp.NewServer(&mcp.Implementation{Name: "retail-bi", Version: "0.1.0"}, nil)
	registerSummaryTools(s, c)
	registerCountryTools(s, c)
	registerAnalyticsTools(s, c)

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
