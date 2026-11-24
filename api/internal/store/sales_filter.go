package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/vektah/gqlparser/v2/gqlerror"

	"capstone/bi-api/internal/graph/model"
)

// ResolvedFilter adalah SalesFilter yang sudah diterjemahkan jadi rentang tanggal tertutup dan daftar negara.
// Bila Empty true, irisan filter kosong (mis. tahun tidak dikenal atau di luar from/to): hasilnya harus kosong, bukan error.
type ResolvedFilter struct {
	From, To         time.Time // rentang efektif (tertutup); bila tidak diberi = rentang data
	Countries        []string  // nil = semua negara
	Filtered         bool      // false hanya bila tidak ada filter sama sekali
	Empty            bool
	DataFrom, DataTo time.Time // MIN/MAX(date_key) fakta
	yearBounds       bool      // fiscalYear/retailYear diberikan
	yearFrom, yearTo time.Time // batas tahun penuh (hanya bila yearBounds)
	explicitCutsYear bool
}

func badInput(msg string) error {
	return &gqlerror.Error{Message: msg, Extensions: map[string]any{"code": "BAD_USER_INPUT"}}
}

// DataRange mengembalikan MIN/MAX(date_key) dari marts.fact_sales.
func (s *Store) DataRange(ctx context.Context) (from, to time.Time, err error) {
	err = s.Pool.QueryRow(ctx, `SELECT MIN(date_key), MAX(date_key) FROM marts.fact_sales`).Scan(&from, &to)
	return
}

func (s *Store) yearBounds(ctx context.Context, q string, year int) (from, to *time.Time, err error) {
	err = s.Pool.QueryRow(ctx, q, year).Scan(&from, &to)
	if errors.Is(err, pgx.ErrNoRows) {
		err = nil
	}
	return
}

// ResolveFilter menerjemahkan filter. from > to -> BAD_USER_INPUT. fiscalYear/retailYear diiriskan
// (bukan menimpa) dengan from/to; batas tahun diambil dari dim_date.fiscal_year_start/end dan
// dim_retail_calendar.retail_year_start/end.
func (s *Store) ResolveFilter(ctx context.Context, f *model.SalesFilter) (ResolvedFilter, error) {
	var r ResolvedFilter
	if f != nil && f.From != nil && f.To != nil && f.From.After(*f.To) {
		return r, badInput("from tidak boleh setelah to")
	}
	var err error
	if r.DataFrom, r.DataTo, err = s.DataRange(ctx); err != nil {
		return r, err
	}
	r.From, r.To = r.DataFrom, r.DataTo
	if f == nil {
		return r, nil
	}
	if len(f.Countries) > 0 {
		r.Countries = append([]string(nil), f.Countries...)
		r.Filtered = true
	}
	if f.From != nil {
		r.From, r.Filtered = *f.From, true
	}
	if f.To != nil {
		r.To, r.Filtered = *f.To, true
	}
	cut := f.From != nil || f.To != nil
	intersect := func(yf, yt *time.Time) {
		r.Filtered, r.yearBounds = true, true
		if yf == nil || yt == nil {
			r.Empty = true
			return
		}
		if r.yearFrom.IsZero() || yf.After(r.yearFrom) { // dua tahun sekaligus: irisan keduanya
			r.yearFrom = *yf
		}
		if r.yearTo.IsZero() || yt.Before(r.yearTo) {
			r.yearTo = *yt
		}
		if yf.After(r.From) || f.From == nil {
			r.From = *yf
		}
		if yt.Before(r.To) || f.To == nil {
			r.To = *yt
		}
	}
	if f.FiscalYear != nil {
		yf, yt, err := s.yearBounds(ctx, `SELECT MIN(fiscal_year_start), MAX(fiscal_year_end) FROM marts.dim_date WHERE fiscal_year = $1`, *f.FiscalYear)
		if err != nil {
			return r, err
		}
		intersect(yf, yt)
	}
	if f.RetailYear != nil && !r.Empty {
		yf, yt, err := s.yearBounds(ctx, `SELECT MIN(retail_year_start), MAX(retail_year_end) FROM marts.dim_retail_calendar WHERE retail_year = $1`, *f.RetailYear)
		if err != nil {
			return r, err
		}
		intersect(yf, yt)
	}
	if r.From.After(r.To) {
		r.Empty = true
	}
	r.explicitCutsYear = r.yearBounds && cut
	return r, nil
}

// IsPartial: aturan satu-satunya untuk bendera parsial.
//   - benar bila rentang efektif tidak seluruhnya di dalam [DataFrom, DataTo];
//   - tanpa filter tahun: benar bila From bukan tanggal 1 atau To bukan hari terakhir bulan
//     (rentang penuh data -> true karena data berakhir 9 Des; satu bulan penuh di tengah -> false);
//   - dengan filter tahun (batas tahun fiskal/retail tidak berimpit bulan kalender): benar bila
//     from/to eksplisit memotong tahun itu, selain itu salah selama tahun penuh ada di dalam data.
func (r ResolvedFilter) IsPartial() bool {
	if r.From.Before(r.DataFrom) || r.To.After(r.DataTo) {
		return true
	}
	if r.yearBounds {
		return r.explicitCutsYear && (!r.From.Equal(r.yearFrom) || !r.To.Equal(r.yearTo)) ||
			r.yearFrom.Before(r.DataFrom) || r.yearTo.After(r.DataTo)
	}
	return r.From.Day() != 1 || r.To.AddDate(0, 0, 1).Day() != 1
}
