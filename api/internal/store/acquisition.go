package store

import (
	"context"

	"capstone/bi-api/internal/graph/model"
)

// acqGrainUnit memetakan enum AcquisitionGrain ke nilai kolom grain mart (juga unit date_trunc).
// Daftar tetap: nilai enum tidak pernah masuk SQL mentah.
var acqGrainUnit = map[model.AcquisitionGrain]string{
	model.AcquisitionGrainMonth:   "month",
	model.AcquisitionGrainQuarter: "quarter",
}

// ValidateAcquisition memeriksa input newCustomers yang tidak butuh DB: batas negara (sama dengan
// query lain), from > to, dan grain yang dikenal. Semua galat BAD_USER_INPUT.
func ValidateAcquisition(f *model.SalesFilter, grain model.AcquisitionGrain) error {
	if err := ValidateFilter(f); err != nil {
		return err
	}
	if f != nil && f.From != nil && f.To != nil && f.From.After(*f.To) {
		return badInput("from tidak boleh setelah to")
	}
	if _, ok := acqGrainUnit[grain]; !ok {
		return badInput("grain harus MONTH atau QUARTER")
	}
	return nil
}

// NewCustomers membaca marts.customer_acquisition_monthly untuk grain yang diminta.
//
// Semantik (lihat juga deskripsi skema):
//   - filter.from/to (diiriskan dengan fiscalYear/retailYear lewat ResolveFilter) memilih periode yang
//     period_start-nya >= date_trunc(grain, from) dan <= to, jadi periode yang memuat from ikut terpilih;
//   - filter.countries menyaring kolom country mart (negara transaksi pertama pelanggan);
//   - mart tidak punya baris untuk (periode, negara) tanpa pelanggan baru maupun returning: ketiadaan
//     baris berarti 0, dan tidak ada baris nol yang dikarang di sini;
//   - "Unspecified" adalah nilai negara sumber dan dikembalikan apa adanya;
//   - returning_customers adalah COUNT DISTINCT per periode: tidak boleh dijumlahkan antar baris atau
//     antar grain (angka kuartal bukan jumlah tiga bulannya);
//   - data mulai 2009-12-01, jadi 89 pelanggan dengan pesanan pertama di hari itu dihitung baru di
//     2009-12 walau mungkin sudah membeli sebelumnya.
//
// Urutan: period_start naik lalu country A-Z (collation "C", deterministik). Jendela kosong -> [].
func (s *Store) NewCustomers(ctx context.Context, f *model.SalesFilter, grain model.AcquisitionGrain) ([]*model.AcquisitionPoint, error) {
	if err := ValidateAcquisition(f, grain); err != nil {
		return nil, err
	}
	r, err := s.ResolveFilter(ctx, f)
	if err != nil {
		return nil, err
	}
	out := []*model.AcquisitionPoint{}
	if r.Empty {
		return out, nil
	}
	const q = `
SELECT period_start, country, new_customers, returning_customers
FROM marts.customer_acquisition_monthly
WHERE grain = $1
  AND period_start >= date_trunc($1, $2::date)::date
  AND period_start <= $3::date
  AND ($4::text[] IS NULL OR country = ANY($4::text[]))
ORDER BY period_start, country COLLATE "C"`
	rows, err := s.Pool.Query(ctx, q, acqGrainUnit[grain], r.From, r.To, r.Countries)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p model.AcquisitionPoint
		if err := rows.Scan(&p.PeriodStart, &p.Country, &p.NewCustomers, &p.ReturningCustomers); err != nil {
			return nil, err
		}
		out = append(out, &p)
	}
	return out, rows.Err()
}
