package tools

import (
	"time"

	"capstone/bi-api/internal/mcp/apiclient"
)

const maxCountries = 50

// FilterArgs adalah argumen filter bersama untuk banyak tool.
type FilterArgs struct {
	From      string   `json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD"`
	To        string   `json:"to,omitempty" jsonschema:"tanggal akhir YYYY-MM-DD"`
	Countries []string `json:"countries,omitempty" jsonschema:"maks 50 nama negara"`
}

// gql menghasilkan objek input SalesFilter; hanya kunci yang terisi.
func (f FilterArgs) gql() map[string]any {
	m := map[string]any{}
	if f.From != "" {
		m["from"] = f.From
	}
	if f.To != "" {
		m["to"] = f.To
	}
	if len(f.Countries) > 0 {
		m["countries"] = f.Countries
	}
	return m
}

// validate menolak masukan di luar batas. From > To dibiarkan untuk ditolak API.
func (f FilterArgs) validate() error {
	if len(f.Countries) > maxCountries {
		return &apiclient.ToolError{Msg: "Masukan tidak valid: countries maksimal 50 nama."}
	}
	for name, v := range map[string]string{"from": f.From, "to": f.To} {
		if v == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", v); err != nil {
			return &apiclient.ToolError{Msg: "Masukan tidak valid: " + name + " harus berformat YYYY-MM-DD."}
		}
	}
	return nil
}
