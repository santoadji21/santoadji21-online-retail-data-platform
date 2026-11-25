package tools

import (
	"context"
	"sort"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan operasi countryRetention di API (statis, seluruh data, tanpa filter).
const retentionQuery = `query CountryRetention {
  countryRetention {
    country customers repeatCustomers repeatRatePct ordersPerCustomer
    segments { segment customers revenue }
  }
}`

const retentionNotes = " Catatan: data statis atas seluruh periode (tanpa filter tanggal); negara = negara transaksi pertama pelanggan; " +
	"repeat = pelanggan dengan 2 pesanan atau lebih; segmen adalah segmen RFM global pelanggan negara itu; revenue segmen dalam GBP (£). " +
	"Negara dengan kurang dari 10 pelanggan ditandai data tipis (provenance.thinCountries). \"Unspecified\" adalah negara semu dari sumber dan dihitung seperti negara lain. " +
	"Data berakhir 2011-12-09 (tersensor di kanan), jadi repeat rate pelanggan yang baru bergabung terkesan rendah. Hanya pelanggan teridentifikasi."

type retentionArgs struct {
	Country string `json:"country,omitempty" jsonschema:"satu nama negara (tidak peka huruf besar); kosong = semua negara"`
}

type retentionSegment struct {
	Segment   string `json:"segment"`
	Customers int    `json:"customers"`
	Revenue   string `json:"revenue"`
}

type retentionRow struct {
	Country           string             `json:"country"`
	Customers         int                `json:"customers"`
	RepeatCustomers   int                `json:"repeatCustomers"`
	RepeatRatePct     float64            `json:"repeatRatePct"`
	OrdersPerCustomer float64            `json:"ordersPerCustomer"`
	Segments          []retentionSegment `json:"segments"`
}

type retentionPayload struct {
	CountryRetention []retentionRow `json:"countryRetention"`
}

// truncateRunes memotong masukan yang digaungkan ke pesan galat (maksimal n karakter, aman UTF-8).
func truncateRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "..."
}

// registerRetentionTools mendaftarkan tool retensi negara.
func registerRetentionTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_country_retention",
		Description: "Retensi pelanggan per negara: jumlah pelanggan, pelanggan repeat, repeatRatePct, pesanan per pelanggan, dan sebaran segmen RFM. " +
			"Argumen country opsional menyaring ke satu negara; negara yang tidak ada menghasilkan galat. " +
			"Contoh: \"Negara mana yang pelanggannya paling sering kembali?\", \"Retensi Germany.\"" + retentionNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in retentionArgs) (*mcp.CallToolResult, Envelope, error) {
		want := strings.TrimSpace(in.Country)
		var out retentionPayload
		if err := c.Do(ctx, "CountryRetention", retentionQuery, nil, &out); err != nil {
			return ErrResult(err)
		}
		rows := out.CountryRetention
		if want != "" {
			var kept []retentionRow
			for _, r := range rows {
				if strings.EqualFold(strings.TrimSpace(r.Country), want) {
					kept = append(kept, r)
				}
			}
			if len(kept) == 0 {
				return ErrResult(&apiclient.ToolError{Msg: "Masukan tidak valid: negara tidak ditemukan: " + truncateRunes(want, 60)})
			}
			rows = kept
		}
		prov := Provenance{Currency: "GBP", PartialPeriods: true, Source: "countryRetention",
			Note: "Data berakhir 2011-12-09: repeat rate pelanggan yang baru bergabung terkesan rendah (data tersensor di kanan)."}
		if len(rows) == 0 {
			prov.Note = "Tidak ada data retensi negara (bukan nol)."
			prov.PartialPeriods = false
			return OkResult(map[string]any{"rows": []retentionRow{}}, prov)
		}
		for _, r := range rows {
			if r.Customers < ThinCustomers {
				prov.ThinCountries = append(prov.ThinCountries, r.Country)
			}
		}
		sort.Strings(prov.ThinCountries)
		return OkResult(map[string]any{"rows": rows}, prov)
	})
}
