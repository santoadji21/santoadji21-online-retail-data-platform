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
    runId bronze silver quarantine detailRecorded
    reasons { reason rows sharePct quantity revenue }
  }
}`

const rejectsNotRecorded = "Rincian penolakan belum direkam untuk run ini (jalankan ulang tahap clean)"

const rejectsNotes = " Catatan: tiap baris ditolak hanya punya satu alasan, jadi rows antar alasan bisa dijumlahkan. quarantine (zona baris ditolak) sudah mencakup duplikat yang dibuang, dan bronze = silver + quarantine " +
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
	Bronze         *int            `json:"bronze"`
	Silver         *int            `json:"silver"`
	Quarantine     *int            `json:"quarantine"`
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
	} else if s.Quarantine != nil {
		sum := 0
		for _, r := range s.Reasons {
			sum += r.Rows
		}
		if sum != *s.Quarantine {
			notes = append(notes, fmt.Sprintf("Peringatan: jumlah rows per alasan (%d) tidak sama dengan quarantine (%d); jangan menganggap rincian lengkap.", sum, *s.Quarantine))
		}
	}
	if s.Bronze != nil && s.Silver != nil && s.Quarantine != nil && *s.Bronze != *s.Silver+*s.Quarantine {
		notes = append(notes, fmt.Sprintf("Peringatan: bronze (%d) tidak sama dengan silver + quarantine (%d).", *s.Bronze, *s.Silver+*s.Quarantine))
	}
	return strings.Join(notes, " ")
}

// registerRejectsTools mendaftarkan tool alasan penolakan baris.
func registerRejectsTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_rejects_by_reason",
		Description: "Rincian baris yang ditolak tahap clean per alasan untuk satu run pipeline: bronze, silver, quarantine, dan per alasan jumlah baris, porsi, kuantitas, serta revenue. " +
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
