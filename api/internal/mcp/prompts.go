package mcp

import (
	"context"
	"fmt"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// serverUserMessage membungkus teks sebagai satu pesan pengguna.
func serverUserMessage(desc, text string) *mcp.GetPromptResult {
	return &mcp.GetPromptResult{
		Description: desc,
		Messages:    []*mcp.PromptMessage{{Role: "user", Content: &mcp.TextContent{Text: text}}},
	}
}

const serverProvenance = "Sebutkan asal data pada jawaban: rentang tanggal, apakah periodenya parsial, dan mata uang GBP (£). " +
	"Bila sebuah tool tidak mengembalikan data, katakan bahwa Anda tidak tahu; jangan menebak atau mengarang angka. " +
	"Baca juga resource glossary://caveats untuk batasan data."

func serverRegisterPrompts(s *mcp.Server) {
	s.AddPrompt(&mcp.Prompt{
		Name:        "review_country",
		Title:       "Tinjau satu negara",
		Description: "Tinjauan ringkas performa satu negara: profil, tren, produk teratas, dan cakupan data.",
		Arguments:   []*mcp.PromptArgument{{Name: "country", Description: "Nama negara dalam bahasa Inggris, mis. Germany", Required: true}},
	}, func(_ context.Context, req *mcp.GetPromptRequest) (*mcp.GetPromptResult, error) {
		country := strings.TrimSpace(req.Params.Arguments["country"])
		if country == "" {
			return nil, fmt.Errorf("argumen country wajib diisi")
		}
		return serverUserMessage("Tinjauan negara "+country, fmt.Sprintf(
			"Tinjau performa penjualan negara %q. Panggil get_country_profile untuk negara itu, lalu get_data_coverage "+
				"untuk memastikan rentang data dan periode parsial. Ringkas KPI, tren, dan produk teratas, serta tandai bila "+
				"negara itu tipis (kurang dari 10 pelanggan). %s", country, serverProvenance)), nil
	})

	s.AddPrompt(&mcp.Prompt{
		Name:        "explain_latest_dq_run",
		Title:       "Jelaskan run kualitas data terbaru",
		Description: "Jelaskan hasil run pipeline terbaru dan cek kualitas datanya.",
	}, func(_ context.Context, _ *mcp.GetPromptRequest) (*mcp.GetPromptResult, error) {
		return serverUserMessage("Run kualitas data terbaru", "Jelaskan run pipeline terbaru. Panggil get_pipeline_runs untuk "+
			"melihat run terakhir, lalu get_data_quality untuk hasil cek kualitas dan rekonsiliasinya. Jelaskan cek yang gagal "+
			"dan dampaknya dengan bahasa sederhana. "+serverProvenance), nil
	})
}
