package tools

// Provenance menjelaskan asal dan batas data pada tiap hasil tool.
type Provenance struct {
	From           string   `json:"from,omitempty"`
	To             string   `json:"to,omitempty"`
	Currency       string   `json:"currency"`
	PartialPeriods bool     `json:"partialPeriods"`
	ThinCountries  []string `json:"thinCountries,omitempty"`
	Source         string   `json:"source"`
	// Note menjelaskan hasil kosong yang tetap sukses (mis. data belum cukup).
	Note string `json:"note,omitempty"`
}

// Envelope membungkus data tool bersama provenance-nya.
type Envelope struct {
	Data       any        `json:"data"`
	Provenance Provenance `json:"provenance"`
}
