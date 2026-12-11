package tools

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Register mendaftarkan semua tool read-only (ringkasan, negara, analitik, search/fetch) ke server MCP.
func Register(s *mcp.Server, c *apiclient.Client) {
	registerSummaryTools(s, c)
	registerCountryTools(s, c)
	registerAnalyticsTools(s, c)
	registerPeriodsTools(s, c)
	registerAcquisitionTools(s, c)
	registerRetentionTools(s, c)
	registerRejectsTools(s, c)
	registerMLTools(s, c)
	registerSearchTools(s, c)
}
