package tools

import (
	"context"
	"strings"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/apiclient"
)

// Dokumen GraphQL mencerminkan operasi newCustomers di API (marts.customer_acquisition_monthly).
const acqQuery = `query NewCustomers($filter: SalesFilter, $grain: AcquisitionGrain) {
  newCustomers(filter: $filter, grain: $grain) {
    periodStart country newCustomers returningCustomers
  }
  kpis(filter: $filter) { isPartial dataFrom dataTo }
}`

const acqDefaultGrain = "month"

const acqNotes = " Catatan: negara = negara transaksi pertama pelanggan (pelanggan lintas negara dihitung sekali); periode adalah kalender (bulan atau kuartal), bukan kalender retail. " +
	"Tidak ada baris untuk (periode, negara) tanpa pelanggan baru maupun lama, jadi baris yang hilang berarti 0; kuartal yang hanya punya pelanggan lama tetap punya baris dengan newCustomers=0. " +
	"returningCustomers adalah pelanggan berbeda di periode itu dan TIDAK boleh dijumlahkan antar baris atau antar grain (angka kuartal bukan jumlah tiga bulannya), karena itu totals hanya memuat newCustomers. " +
	"Periode 2009-12 mencakup pelanggan yang pertama kali terlihat pada hari pertama data (2009-12-01), sehingga sebagian mungkin sudah menjadi pelanggan sebelum data. " +
	"\"Unspecified\" adalah negara semu dari sumber. Pelanggan aktif tidak sama dengan pelanggan baru. Hanya pelanggan teridentifikasi (ber-Customer ID) yang dihitung. " +
	"Data 2009-12-01 s/d 2011-12-09, jadi periode terakhir (2011-12) parsial (lihat provenance.partialPeriods). " +
	"from atau to di tengah bulan/kuartal menyertakan seluruh periode yang memuatnya (provenance.from/to hanya mengulang filter atau batas data). " +
	"Tanpa filter negara, grain=month mengembalikan sekitar 540 baris; untuk pertanyaan luas pakai grain=quarter atau isi country."

type acqArgs struct {
	From    string `json:"from,omitempty" jsonschema:"tanggal awal YYYY-MM-DD"`
	To      string `json:"to,omitempty" jsonschema:"tanggal akhir YYYY-MM-DD"`
	Country string `json:"country,omitempty" jsonschema:"satu nama negara (negara transaksi pertama pelanggan); kosong = semua negara"`
	Grain   string `json:"grain,omitempty" jsonschema:"month atau quarter (bawaan month)"`
}

type acqRow struct {
	PeriodStart        string `json:"periodStart"`
	Country            string `json:"country"`
	NewCustomers       int    `json:"newCustomers"`
	ReturningCustomers int    `json:"returningCustomers"`
}

type acqPayload struct {
	NewCustomers []acqRow         `json:"newCustomers"`
	Kpis         *countryKpisHead `json:"kpis"`
}

const acqEmptyNote = "Tidak ada baris: 0 pelanggan baru/returning pada periode dalam data, atau negara/periode di luar data (cek nama negara dengan list_countries)."

// acqAnyPartialPeriod: API mengembalikan periode UTUH (period_start <= to), sedangkan kpis.isPartial
// hanya menilai jendela filter per bulan. Periode [periodStart, +1 bulan/kuartal) yang mulai sebelum
// dataFrom atau berakhir sesudah dataTo terpotong oleh batas data, jadi parsial. Tanggal yang tidak
// bisa dibaca dianggap parsial (lebih aman daripada diam-diam false).
func acqAnyPartialPeriod(rows []acqRow, grain string, head countryKpisHead) bool {
	const layout = "2006-01-02"
	dataFrom, err1 := time.Parse(layout, head.DataFrom)
	dataTo, err2 := time.Parse(layout, head.DataTo)
	if err1 != nil || err2 != nil {
		return len(rows) > 0
	}
	months := 1
	if grain == "QUARTER" {
		months = 3
	}
	for _, r := range rows {
		ps, err := time.Parse(layout, r.PeriodStart)
		if err != nil {
			return true
		}
		lastDay := ps.AddDate(0, months, -1)
		if ps.Before(dataFrom) || lastDay.After(dataTo) {
			return true
		}
	}
	return false
}

// acqValidate memeriksa seluruh masukan sebelum API dipanggil; mengembalikan filter dan grain (enum API).
func acqValidate(in acqArgs) (FilterArgs, string, error) {
	f := FilterArgs{From: in.From, To: in.To}
	if c := strings.TrimSpace(in.Country); c != "" {
		f.Countries = []string{c}
	}
	if err := f.validate(); err != nil {
		return f, "", err
	}
	grain := strings.ToLower(strings.TrimSpace(in.Grain))
	if grain == "" {
		grain = acqDefaultGrain
	}
	if grain != "month" && grain != "quarter" {
		return f, "", &apiclient.ToolError{Msg: "Masukan tidak valid: grain harus month atau quarter."}
	}
	return f, strings.ToUpper(grain), nil
}

// registerAcquisitionTools mendaftarkan tool pelanggan baru.
func registerAcquisitionTools(s *mcp.Server, c *apiclient.Client) {
	mcp.AddTool(s, &mcp.Tool{
		Name: "get_new_customers",
		Description: "Pelanggan baru dan pelanggan lama (returning) per periode kalender dan per negara. Argumen: from, to (YYYY-MM-DD, opsional), " +
			"country (satu negara, opsional), grain month (bawaan) atau quarter. data.rows berisi {periodStart, country, newCustomers, returningCustomers}; data.totals.newCustomers menjumlahkan pelanggan baru di seluruh baris. " +
			"Contoh: \"Berapa pelanggan baru per kuartal di 2011?\", \"Pelanggan baru Germany per bulan.\"" + acqNotes,
		Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(ctx context.Context, _ *mcp.CallToolRequest, in acqArgs) (*mcp.CallToolResult, Envelope, error) {
		f, grain, err := acqValidate(in)
		if err != nil {
			return ErrResult(err)
		}
		vars := map[string]any{"grain": grain}
		if g := f.gql(); len(g) > 0 {
			vars["filter"] = g
		}
		var out acqPayload
		if err := c.Do(ctx, "NewCustomers", acqQuery, vars, &out); err != nil {
			return ErrResult(err)
		}
		// kpis hilang atau null menjadi galat generik agar partialPeriods tidak diam-diam false.
		if out.Kpis == nil {
			return ErrResult(&apiclient.ToolError{Msg: msgGeneric})
		}
		prov := countryProv(f, *out.Kpis, "newCustomers", nil)
		prov.PartialPeriods = out.Kpis.IsPartial || acqAnyPartialPeriod(out.NewCustomers, grain, *out.Kpis)
		if len(out.NewCustomers) == 0 {
			prov.Note = acqEmptyNote
			return OkResult(map[string]any{"grain": strings.ToLower(grain), "rows": []acqRow{}, "totals": nil}, prov)
		}
		total := 0
		for _, r := range out.NewCustomers {
			total += r.NewCustomers
		}
		return OkResult(map[string]any{
			"grain":  strings.ToLower(grain),
			"rows":   out.NewCustomers,
			"totals": map[string]any{"newCustomers": total},
		}, prov)
	})
}
