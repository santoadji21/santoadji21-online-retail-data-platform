package tools

import (
	"context"
	"fmt"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan operasi rejectReasons di API (ops.reject_reasons + ops.pipeline_run_log).
const rejectsQuery = `query RejectReasons($runId: ID) {
  rejectReasons(runId: $runId) {
    runId raw processed rejected detailRecorded
    reasons { reason rows sharePct quantity revenue }
  }
}`

const rejectsNotRecorded = "Rincian penolakan belum direkam untuk run ini (jalankan ulang tahap clean)"

const rejectsNotes = " Catatan: tiap baris ditolak hanya punya satu alasan, jadi rows antar alasan bisa dijumlahkan. rejected sudah mencakup duplikat yang dibuang, dan raw = processed + rejected " +
	"(contoh pada data saat ini: 1.067.371 = 776.579 + 290.792; bukan jaminan). quantity berupa string angka utuh tanpa skala (mis. \"951648\"); revenue berupa string desimal 2 angka (GBP; bisa negatif untuk invoice batal). " +
	"Rincian hanya ada bila run merekamnya: detailRecorded=false berarti run lama atau run tanpa penolakan, keduanya tidak dapat dibedakan, dan reasons kosong bukan berarti nol penolakan. Hanya agregat, tanpa data baris."

type rejectsArgs struct {
	RunID string `json:"run_id,omitempty" jsonschema:"id run pipeline; kosong = run terbaru yang punya rincian"`
}

type rejectsReason struct {
	Reason   string  `json:"reason"`
	Rows     int     `json:"rows"`
	SharePct float64 `json:"sharePct"`
	Quantity *string `json:"quantity"`
	Revenue  *string `json:"revenue"`
}

type rejectsSummary struct {
	RunID          string          `json:"runId"`
	Raw            *int            `json:"raw"`
	Processed      *int            `json:"processed"`
	Rejected       *int            `json:"rejected"`
	Reasons        []rejectsReason `json:"reasons"`
	DetailRecorded bool            `json:"detailRecorded"`
}

type rejectsPayload struct {
	RejectReasons *rejectsSummary `json:"rejectReasons"`
}

// rejectsNote menyusun catatan provenance; kosong bila tidak ada yang perlu dikatakan.
func rejectsNote(s rejectsSummary) string {
	var notes []string
	if !s.DetailRecorded {
		notes = append(notes, rejectsNotRecorded)
	} else if s.Rejected != nil {
		sum := 0
		for _, r := range s.Reasons {
			sum += r.Rows
		}
		if sum != *s.Rejected {
			notes = append(notes, fmt.Sprintf("Peringatan: jumlah rows per alasan (%d) tidak sama dengan rejected (%d); jangan menganggap rincian lengkap.", sum, *s.Rejected))
		}
	}
	if s.Raw != nil && s.Processed != nil && s.Rejected != nil && *s.Raw != *s.Processed+*s.Rejected {
		notes = append(notes, fmt.Sprintf("Peringatan: raw (%d) tidak sama dengan processed + rejected (%d).", *s.Raw, *s.Processed+*s.Rejected))
	}
	return strings.Join(notes, " ")
}

// registerRejectsTools mendaftarkan tool alasan penolakan baris.
func registerRejectsTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_rejects_by_reason",
		Description: "Rincian baris yang ditolak tahap clean per alasan untuk satu run pipeline: raw, processed, rejected, dan per alasan jumlah baris, porsi, kuantitas, serta revenue. " +
			"Argumen run_id opsional (kosong = run terbaru yang punya rincian). " +
			"Contoh: \"Kenapa 290 ribu baris ditolak?\", \"Alasan penolakan terbesar run terakhir.\"" + rejectsNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in rejectsArgs) (*mcp.CallToolResult, Envelope, error) {
		vars := map[string]any{}
		if id := strings.TrimSpace(in.RunID); id != "" {
			vars["runId"] = id
		}
		var out rejectsPayload
		if err := c.Do(ctx, "RejectReasons", rejectsQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		if out.RejectReasons == nil {
			return ErrResult(&apiclient.ToolError{Msg: msgGeneric})
		}
		sum := *out.RejectReasons
		if sum.Reasons == nil {
			sum.Reasons = []rejectsReason{}
		}
		return OkResult(sum, Provenance{Currency: "GBP", Source: "rejectReasons", Note: rejectsNote(sum)})
	})
}
