package tools

import (
	"context"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"capstone/bi-api/internal/mcp/mcptest"
)

// p6bSession mendaftarkan ketiga tool P6b ke server uji (belum dikabelkan di Register).
func p6bSession(t *testing.T, answers map[string]string) (*mcp.ClientSession, *mcptest.FakeServer) {
	t.Helper()
	c, f := mcptest.FakeClient(t, answers)
	s := mcp.NewServer(&mcp.Implementation{Name: "test", Version: "0"}, nil)
	registerAcquisitionTools(s, c)
	registerRetentionTools(s, c)
	registerRejectsTools(s, c)
	st, ct := mcp.NewInMemoryTransports()
	ctx := context.Background()
	if _, err := s.Connect(ctx, st, nil); err != nil {
		t.Fatal(err)
	}
	cs, err := mcp.NewClient(&mcp.Implementation{Name: "c", Version: "0"}, nil).Connect(ctx, ct, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs, f
}

const acqAnswer = `{"newCustomers":[
{"periodStart":"2011-01-01","country":"Germany","newCustomers":3,"returningCustomers":5},
{"periodStart":"2011-04-01","country":"Germany","newCustomers":0,"returningCustomers":7},
{"periodStart":"2011-04-01","country":"France","newCustomers":4,"returningCustomers":2}],"kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`

func TestNewCustomersTotalsAndVars(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"NewCustomers": acqAnswer})
	res, txt := countryCall(t, cs, "get_new_customers", map[string]any{"from": "2011-01-01", "to": "2011-06-30", "country": " Germany ", "grain": " Quarter "})
	if res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("NewCustomers")
	flt := v["filter"].(map[string]any)
	if v["grain"] != "QUARTER" || flt["from"] != "2011-01-01" || flt["to"] != "2011-06-30" || len(flt) != 3 {
		t.Fatalf("vars = %v", v)
	}
	if c := flt["countries"].([]any); len(c) != 1 || c[0] != "Germany" {
		t.Fatalf("countries = %v", c)
	}
	d := countryDecode(t, txt)["data"].(map[string]any)
	tot := d["totals"].(map[string]any)
	if tot["newCustomers"] != float64(7) || len(tot) != 1 {
		t.Fatalf("totals = %v (returning tidak boleh dijumlahkan)", tot)
	}
	if d["grain"] != "quarter" || len(d["rows"].([]any)) != 3 {
		t.Fatalf("data = %v", d)
	}
}

func TestNewCustomersDefaultsOmitFilter(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"NewCustomers": acqAnswer})
	if res, txt := countryCall(t, cs, "get_new_customers", nil); res.IsError {
		t.Fatal(txt)
	}
	v := f.LastVars("NewCustomers")
	if _, has := v["filter"]; has || v["grain"] != "MONTH" {
		t.Fatalf("vars = %v", v)
	}
}

func TestNewCustomersValidationBeforeAPI(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"NewCustomers": acqAnswer})
	for name, args := range map[string]map[string]any{
		"grain":    {"grain": "week"},
		"from":     {"from": "2011-13-01"},
		"to":       {"to": "besok"},
		"negara>1": {"country": "X", "grain": "year"},
	} {
		res, txt := countryCall(t, cs, "get_new_customers", args)
		if !res.IsError || !strings.Contains(txt, "Masukan tidak valid") {
			t.Errorf("%s: %v %q", name, res.IsError, txt)
		}
	}
	if n := f.Calls("NewCustomers"); n != 0 {
		t.Fatalf("API terpanggil %d kali", n)
	}
}

func TestNewCustomersEmptyIsNoDataNotZero(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"NewCustomers": `{"newCustomers":[],"kpis":{"isPartial":true,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}}`})
	res, txt := countryCall(t, cs, "get_new_customers", map[string]any{"country": "Atlantis"})
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	d := env["data"].(map[string]any)
	if d["totals"] != nil || len(d["rows"].([]any)) != 0 {
		t.Fatalf("data = %v", d)
	}
	if env["provenance"].(map[string]any)["note"] != acqEmptyNote || strings.Contains(acqEmptyNote, "bukan nol") {
		t.Fatalf("note kosong: %s", txt)
	}
}

func TestNewCustomersDescriptionCaveats(t *testing.T) {
	cs, _ := p6bSession(t, nil)
	lt, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, tl := range lt.Tools {
		if tl.Name != "get_new_customers" {
			continue
		}
		for _, w := range []string{"negara transaksi pertama", "periode adalah kalender", "baris yang hilang berarti 0", "newCustomers=0", "TIDAK boleh dijumlahkan", "2009-12-01", "Unspecified", "Pelanggan aktif tidak sama", "teridentifikasi"} {
			if !strings.Contains(tl.Description, w) {
				t.Errorf("deskripsi tanpa %q", w)
			}
		}
		return
	}
	t.Fatal("tool tidak terdaftar")
}

const retAnswer = `{"countryRetention":[
{"country":"United Kingdom","customers":50,"repeatCustomers":30,"repeatRatePct":60,"ordersPerCustomer":4.5,"segments":[{"segment":"Champions","customers":20,"revenue":"1000.50"},{"segment":"Lost","customers":30,"revenue":"10.00"}]},
{"country":"Japan","customers":3,"repeatCustomers":1,"repeatRatePct":33.3,"ordersPerCustomer":2,"segments":[]},
{"country":"Brazil","customers":1,"repeatCustomers":0,"repeatRatePct":0,"ordersPerCustomer":1,"segments":[]}]}`

func TestCountryRetentionAllAndThin(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"CountryRetention": retAnswer})
	res, txt := countryCall(t, cs, "get_country_retention", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	if len(env["data"].(map[string]any)["rows"].([]any)) != 3 {
		t.Fatal(txt)
	}
	thin := env["provenance"].(map[string]any)["thinCountries"].([]any)
	if len(thin) != 2 || thin[0] != "Brazil" || thin[1] != "Japan" {
		t.Fatalf("thin = %v", thin)
	}
	if f.Calls("CountryRetention") != 1 {
		t.Fatal("harus satu panggilan")
	}
	if !strings.Contains(txt, `"revenue":"1000.50"`) {
		t.Fatalf("revenue harus string desimal: %s", txt)
	}
}

func TestCountryRetentionFilterCaseInsensitive(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"CountryRetention": retAnswer})
	res, txt := countryCall(t, cs, "get_country_retention", map[string]any{"country": "  united KINGDOM "})
	if res.IsError {
		t.Fatal(txt)
	}
	rows := countryDecode(t, txt)["data"].(map[string]any)["rows"].([]any)
	if len(rows) != 1 || rows[0].(map[string]any)["country"] != "United Kingdom" {
		t.Fatalf("rows = %v", rows)
	}
}

func TestCountryRetentionUnknownCountry(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"CountryRetention": retAnswer})
	res, txt := countryCall(t, cs, "get_country_retention", map[string]any{"country": "Atlantis"})
	if !res.IsError || txt != "Masukan tidak valid: negara tidak ditemukan: Atlantis" {
		t.Fatalf("%v %q", res.IsError, txt)
	}
	// Masukan panjang dipotong 60 karakter saat digaungkan.
	long := strings.Repeat("é", 200)
	res, txt = countryCall(t, cs, "get_country_retention", map[string]any{"country": long})
	if !res.IsError || txt != "Masukan tidak valid: negara tidak ditemukan: "+strings.Repeat("é", 60)+"..." {
		t.Fatalf("%v %q", res.IsError, txt)
	}
}

func TestCountryRetentionEmptyIsNoData(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"CountryRetention": `{"countryRetention":[]}`})
	res, txt := countryCall(t, cs, "get_country_retention", nil)
	if res.IsError || !strings.Contains(txt, "Tidak ada data retensi") {
		t.Fatalf("%v %s", res.IsError, txt)
	}
}

const rejOK = `{"rejectReasons":{"runId":"r1","bronze":100,"silver":70,"quarantine":30,"detailRecorded":true,"reasons":[
{"reason":"duplicate","rows":20,"sharePct":66.67,"quantity":"20.00","revenue":"-5.50"},
{"reason":"missing_price","rows":10,"sharePct":33.33,"quantity":null,"revenue":null}]}}`

func TestRejectsPassThroughAndVars(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"RejectReasons": rejOK})
	res, txt := countryCall(t, cs, "get_rejects_by_reason", map[string]any{"run_id": "  r1 "})
	if res.IsError {
		t.Fatal(txt)
	}
	if v := f.LastVars("RejectReasons"); v["runId"] != "r1" || len(v) != 1 {
		t.Fatalf("vars = %v", v)
	}
	env := countryDecode(t, txt)
	d := env["data"].(map[string]any)
	if d["quarantine"] != float64(30) || d["detailRecorded"] != true || len(d["reasons"].([]any)) != 2 {
		t.Fatalf("data = %v", d)
	}
	if _, has := env["provenance"].(map[string]any)["note"]; has {
		t.Fatalf("tidak perlu note: %s", txt)
	}
	if !strings.Contains(txt, `"revenue":"-5.50"`) {
		t.Fatalf("desimal: %s", txt)
	}
}

func TestRejectsEmptyRunIDMeansLatest(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"RejectReasons": rejOK})
	countryCall(t, cs, "get_rejects_by_reason", map[string]any{"run_id": "   "})
	if v := f.LastVars("RejectReasons"); len(v) != 0 {
		t.Fatalf("vars = %v", v)
	}
}

func TestRejectsDetailNotRecorded(t *testing.T) {
	ans := `{"rejectReasons":{"runId":"old","bronze":null,"silver":null,"quarantine":null,"detailRecorded":false,"reasons":[]}}`
	cs, _ := p6bSession(t, map[string]string{"RejectReasons": ans})
	res, txt := countryCall(t, cs, "get_rejects_by_reason", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	env := countryDecode(t, txt)
	if env["provenance"].(map[string]any)["note"] != "Rincian penolakan belum direkam untuk run ini (jalankan ulang tahap clean)" {
		t.Fatalf("note: %s", txt)
	}
	d := env["data"].(map[string]any)
	if d["detailRecorded"] != false || len(d["reasons"].([]any)) != 0 || d["quarantine"] != nil {
		t.Fatalf("data = %v", d)
	}
}

func TestRejectsSumMismatchWarns(t *testing.T) {
	ans := `{"rejectReasons":{"runId":"r","bronze":100,"silver":70,"quarantine":30,"detailRecorded":true,"reasons":[{"reason":"duplicate","rows":25,"sharePct":100,"quantity":"1.00","revenue":"1.00"}]}}`
	cs, _ := p6bSession(t, map[string]string{"RejectReasons": ans})
	res, txt := countryCall(t, cs, "get_rejects_by_reason", nil)
	if res.IsError {
		t.Fatal(txt)
	}
	note := countryDecode(t, txt)["provenance"].(map[string]any)["note"].(string)
	if !strings.Contains(note, "(25)") || !strings.Contains(note, "(30)") {
		t.Fatalf("note = %q", note)
	}
}

func TestRejectsMedallionEquationWarns(t *testing.T) {
	ans := `{"rejectReasons":{"runId":"r","bronze":100,"silver":60,"quarantine":30,"detailRecorded":true,"reasons":[{"reason":"duplicate","rows":30,"sharePct":100,"quantity":"1.00","revenue":"1.00"}]}}`
	cs, _ := p6bSession(t, map[string]string{"RejectReasons": ans})
	_, txt := countryCall(t, cs, "get_rejects_by_reason", nil)
	if !strings.Contains(txt, "bronze (100) tidak sama dengan silver + quarantine (90)") {
		t.Fatal(txt)
	}
}

func TestRejectsNullPayloadIsGenericError(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"RejectReasons": `{"rejectReasons":null}`})
	res, txt := countryCall(t, cs, "get_rejects_by_reason", nil)
	if !res.IsError || txt != msgGeneric {
		t.Fatalf("%v %q", res.IsError, txt)
	}
}

func TestNewCustomersProvenancePartialFromKpis(t *testing.T) {
	// Tanpa filter: batas data dari kpis, parsial true.
	cs, _ := p6bSession(t, map[string]string{"NewCustomers": acqAnswer})
	_, txt := countryCall(t, cs, "get_new_customers", nil)
	pr := countryDecode(t, txt)["provenance"].(map[string]any)
	if pr["from"] != "2009-12-01" || pr["to"] != "2011-12-09" || pr["partialPeriods"] != true {
		t.Fatalf("prov = %v", pr)
	}
	// Jendela penuh di 2010: kpis melaporkan tidak parsial.
	ans := `{"newCustomers":[{"periodStart":"2010-01-01","country":"Germany","newCustomers":1,"returningCustomers":0}],"kpis":{"isPartial":false,"dataFrom":"2010-01-01","dataTo":"2010-12-31"}}`
	cs, f := p6bSession(t, map[string]string{"NewCustomers": ans})
	_, txt = countryCall(t, cs, "get_new_customers", map[string]any{"from": "2010-01-01", "to": "2010-12-31"})
	pr = countryDecode(t, txt)["provenance"].(map[string]any)
	if pr["partialPeriods"] != false || pr["from"] != "2010-01-01" || pr["to"] != "2010-12-31" {
		t.Fatalf("prov = %v", pr)
	}
	if flt := f.LastVars("NewCustomers")["filter"].(map[string]any); len(flt) != 2 {
		t.Fatalf("filter = %v", flt)
	}
}

func TestNewCustomersMissingKpisIsGenericError(t *testing.T) {
	for _, ans := range []string{`{"newCustomers":[{"periodStart":"2010-01-01","country":"G","newCustomers":1,"returningCustomers":0}]}`, `{"newCustomers":[],"kpis":null}`} {
		cs, _ := p6bSession(t, map[string]string{"NewCustomers": ans})
		res, txt := countryCall(t, cs, "get_new_customers", nil)
		if !res.IsError || txt != msgGeneric {
			t.Fatalf("%v %q", res.IsError, txt)
		}
	}
}

func TestNewCustomersUnspecifiedAndSingleDateKeys(t *testing.T) {
	cs, f := p6bSession(t, map[string]string{"NewCustomers": acqAnswer})
	countryCall(t, cs, "get_new_customers", map[string]any{"country": "Unspecified"})
	flt := f.LastVars("NewCustomers")["filter"].(map[string]any)
	if c := flt["countries"].([]any); len(flt) != 1 || len(c) != 1 || c[0] != "Unspecified" {
		t.Fatalf("filter = %v", flt)
	}
	countryCall(t, cs, "get_new_customers", map[string]any{"from": "2011-03-15"})
	if flt := f.LastVars("NewCustomers")["filter"].(map[string]any); len(flt) != 1 || flt["from"] != "2011-03-15" {
		t.Fatalf("filter = %v", flt)
	}
	countryCall(t, cs, "get_new_customers", map[string]any{"to": "2011-03-15"})
	if flt := f.LastVars("NewCustomers")["filter"].(map[string]any); len(flt) != 1 || flt["to"] != "2011-03-15" {
		t.Fatalf("filter = %v", flt)
	}
}

func TestNewCustomersDescriptionVolumeAndSnap(t *testing.T) {
	cs, _ := p6bSession(t, nil)
	lt, _ := cs.ListTools(context.Background(), nil)
	for _, tl := range lt.Tools {
		if tl.Name == "get_new_customers" {
			for _, w := range []string{"sekitar 540 baris", "grain=quarter", "seluruh periode yang memuatnya"} {
				if !strings.Contains(tl.Description, w) {
					t.Errorf("deskripsi tanpa %q", w)
				}
			}
		}
		if tl.Name == "get_country_retention" && !strings.Contains(tl.Description, "Unspecified") {
			t.Error("retensi tanpa Unspecified")
		}
	}
}

func TestCountryRetentionPartialAndCensoredNote(t *testing.T) {
	cs, _ := p6bSession(t, map[string]string{"CountryRetention": retAnswer})
	_, txt := countryCall(t, cs, "get_country_retention", nil)
	pr := countryDecode(t, txt)["provenance"].(map[string]any)
	if pr["partialPeriods"] != true || pr["note"] != "Data berakhir 2011-12-09: repeat rate pelanggan yang baru bergabung terkesan rendah (data tersensor di kanan)." {
		t.Fatalf("prov = %v", pr)
	}
}

// Periode yang dikembalikan API utuh, jadi bendera parsial juga menilai batas tiap periode terhadap data.
func TestNewCustomersPartialPeriodFromRows(t *testing.T) {
	const bounds = `"kpis":{"isPartial":false,"dataFrom":"2009-12-01","dataTo":"2011-12-09"}`
	for name, tc := range map[string]struct {
		grain, rows string
		want        bool
	}{
		"kuartal Q4 2011 terpotong 9 Des": {"quarter", `{"periodStart":"2011-07-01","country":"G","newCustomers":1,"returningCustomers":0},{"periodStart":"2011-10-01","country":"G","newCustomers":1,"returningCustomers":0}`, true},
		"bulan di dalam 2010":             {"month", `{"periodStart":"2010-03-01","country":"G","newCustomers":1,"returningCustomers":0},{"periodStart":"2010-11-01","country":"G","newCustomers":1,"returningCustomers":0}`, false},
		"bulan 2009-12 mulai di dataFrom": {"month", `{"periodStart":"2009-12-01","country":"G","newCustomers":1,"returningCustomers":0}`, false},
		"kuartal Q4 2009 mulai 2009-10":   {"quarter", `{"periodStart":"2009-10-01","country":"G","newCustomers":1,"returningCustomers":0}`, true},
		"bulan 2011-12 terpotong":         {"month", `{"periodStart":"2011-12-01","country":"G","newCustomers":1,"returningCustomers":0}`, true},
	} {
		cs, _ := p6bSession(t, map[string]string{"NewCustomers": `{"newCustomers":[` + tc.rows + `],` + bounds + `}`})
		res, txt := countryCall(t, cs, "get_new_customers", map[string]any{"from": "2011-01-01", "to": "2011-11-30", "grain": tc.grain})
		if res.IsError {
			t.Fatalf("%s: %s", name, txt)
		}
		if pr := countryDecode(t, txt)["provenance"].(map[string]any); pr["partialPeriods"] != tc.want {
			t.Errorf("%s: partialPeriods = %v, ingin %v", name, pr["partialPeriods"], tc.want)
		}
	}
}
