package store

import (
	"math"
	"testing"
	"time"
)

var wk0 = time.Date(2010, 1, 31, 0, 0, 0, 0, time.UTC)

// series membangun deret mingguan 1..n (sen) dari fungsi f(week).
func series(n int, f func(w int) int64, partialFrom int) []WeekInput {
	out := make([]WeekInput, 0, n)
	for w := 1; w <= n; w++ {
		out = append(out, WeekInput{Week: w, Start: wk0.AddDate(0, 0, 7*(w-1)), Cents: f(w), Partial: partialFrom > 0 && w >= partialFrom})
	}
	return out
}

func TestForecastRecoversKnownGrowth(t *testing.T) {
	// basis 52 minggu; tahun berjalan = basis x 1.25 persis untuk 30 minggu (tanpa bunyi): g = 1.25, sigma = 0.
	basis := series(52, func(w int) int64 { return int64(100000 + 1000*w) }, 0)
	cur := series(30, func(w int) int64 { return int64(float64(100000+1000*w) * 1.25) }, 0)
	f := Forecast(2011, 2010, wk0, basis, cur)
	if f == nil {
		t.Fatal("nil")
	}
	if math.Abs(f.Growth-1.25) > 1e-9 || f.Sigma > 1e-9 {
		t.Fatalf("g=%v sigma=%v", f.Growth, f.Sigma)
	}
	if f.WeeksObserved != 30 || f.Year != 2011 || f.BasisYear != 2010 {
		t.Fatalf("meta %+v", f)
	}
	var wantActual, wantRem float64
	for w := 1; w <= 30; w++ {
		wantActual += float64(cur[w-1].Cents)
	}
	for w := 31; w <= 52; w++ {
		wantRem += float64(100000+1000*w) * 1.25
	}
	if f.ActualToDateCents != int64(wantActual) {
		t.Fatalf("actual %d want %v", f.ActualToDateCents, wantActual)
	}
	if d := math.Abs(float64(f.ProjectedTotalCents) - (wantActual + wantRem)); d > 30 { // pembulatan per minggu
		t.Fatalf("total %d want %v", f.ProjectedTotalCents, wantActual+wantRem)
	}
	// sigma 0: pita menyempit ke proyeksi.
	if f.LowCents != f.ProjectedTotalCents || f.HighCents != f.ProjectedTotalCents {
		t.Fatalf("pita %d..%d vs %d", f.LowCents, f.HighCents, f.ProjectedTotalCents)
	}
	if len(f.Points) != 52 {
		t.Fatalf("points %d", len(f.Points))
	}
	p := f.Points[0]
	if p.Actual == nil || p.Projected != nil {
		t.Fatalf("minggu 1: %+v", p)
	}
	p = f.Points[40]
	if p.Actual != nil || p.Projected == nil || p.Low == nil || p.High == nil {
		t.Fatalf("minggu 41: %+v", p)
	}
}

func TestForecastBandUsesSigmaOfLogRatios(t *testing.T) {
	basis := series(52, func(int) int64 { return 100000 }, 0)
	// rasio bergantian 1.0 / 1.5: ln = 0, ln1.5; sigma sampel dihitung manual.
	cur := series(10, func(w int) int64 {
		if w%2 == 0 {
			return 150000
		}
		return 100000
	}, 0)
	f := Forecast(2011, 2010, wk0, basis, cur)
	l := math.Log(1.5)
	mean := l / 2
	want := math.Sqrt((5*mean*mean + 5*(l-mean)*(l-mean)) / 9)
	if math.Abs(f.Sigma-want) > 1e-12 {
		t.Fatalf("sigma %v want %v", f.Sigma, want)
	}
	rem := float64(f.ProjectedTotalCents - f.ActualToDateCents)
	wantHi := f.ActualToDateCents + int64(math.Round(rem*math.Exp(1.2816*want)))
	if math.Abs(float64(f.HighCents-wantHi)) > 1 {
		t.Fatalf("high %d want %d", f.HighCents, wantHi)
	}
	if !(f.LowCents < f.ProjectedTotalCents && f.ProjectedTotalCents < f.HighCents) {
		t.Fatalf("urutan %d %d %d", f.LowCents, f.ProjectedTotalCents, f.HighCents)
	}
}

func TestForecastSigmaSkipsZeroWeeks(t *testing.T) {
	basis := series(52, func(w int) int64 {
		if w == 5 {
			return 0
		}
		return 100000
	}, 0)
	cur := series(12, func(w int) int64 {
		if w == 7 {
			return 0
		}
		return 120000
	}, 0)
	f := Forecast(2011, 2010, wk0, basis, cur)
	if f == nil || f.Sigma > 1e-12 {
		t.Fatalf("minggu nol harus dilewati: %+v", f)
	}
}

func TestForecastPartialWeekUsesMax(t *testing.T) {
	basis := series(52, func(int) int64 { return 100000 }, 0)
	// k = 10, minggu 11 parsial. Proyeksi minggu 11 = 100000*g = 100000 (g = 1).
	cur := series(11, func(w int) int64 {
		if w == 11 {
			return 250000
		}
		return 100000
	}, 11)
	f := Forecast(2011, 2010, wk0, basis, cur)
	if f.WeeksObserved != 10 {
		t.Fatalf("k = %d", f.WeeksObserved)
	}
	p := f.Points[10]
	if p.Actual == nil || *p.Actual != 250000 || p.Projected == nil || *p.Projected != 250000 {
		t.Fatalf("parsial teramati > proyeksi harus memakai teramati: %+v", p)
	}
	// parsial teramati < proyeksi -> proyeksi
	cur[10].Cents = 40000
	f = Forecast(2011, 2010, wk0, basis, cur)
	if p := f.Points[10]; p.Projected == nil || *p.Projected != 100000 {
		t.Fatalf("parsial teramati < proyeksi: %+v", p)
	}
}

func TestForecastNilCases(t *testing.T) {
	basis := series(52, func(int) int64 { return 100000 }, 0)
	if Forecast(2011, 2010, wk0, basis, series(7, func(int) int64 { return 1 }, 0)) != nil {
		t.Fatal("<8 minggu harus nil")
	}
	if Forecast(2011, 2010, wk0, nil, series(20, func(int) int64 { return 1 }, 0)) != nil {
		t.Fatal("basis kosong harus nil")
	}
	zero := series(52, func(int) int64 { return 0 }, 0)
	if Forecast(2011, 2010, wk0, zero, series(20, func(int) int64 { return 1 }, 0)) != nil {
		t.Fatal("basis nol harus nil")
	}
	// tahun berjalan tidak mulai di minggu 1 (lubang): nil
	gap := series(20, func(int) int64 { return 1 }, 0)[3:]
	if Forecast(2011, 2010, wk0, basis, gap) != nil {
		t.Fatal("minggu 1..k tidak lengkap harus nil")
	}
	// tujuh minggu penuh + satu parsial = 7 teramati -> nil
	if Forecast(2011, 2010, wk0, basis, series(8, func(int) int64 { return 1 }, 8)) != nil {
		t.Fatal("7 minggu penuh harus nil")
	}
}

func TestLogMean(t *testing.T) {
	for _, a := range []float64{1, 100, 12345.67} {
		if got := logMean(a, a); got != a {
			t.Fatalf("L(a,a) = %v want %v", got, a)
		}
	}
	if got, want := logMean(2, 1), 1/math.Ln2; math.Abs(got-want) > 1e-12 {
		t.Fatalf("L(2,1) = %v want %v", got, want)
	}
	if a, b := logMean(5, 3), logMean(3, 5); math.Abs(a-b) > 1e-12 {
		t.Fatal("L harus simetris")
	}
}

func sumEffects(e []BridgeEffectOut) (s int64) {
	for _, x := range e {
		s += x.AmountCents
	}
	return
}

func TestBridgeSumsExactlyToDelta(t *testing.T) {
	cases := []struct{ from, to BridgeInput }{
		{BridgeInput{1000000, 100, 250, 3000}, BridgeInput{1700033, 130, 300, 3500}},
		{BridgeInput{987654321, 4321, 9876, 123456}, BridgeInput{1234567891, 4000, 11111, 130000}},
		{BridgeInput{1000000, 100, 250, 3000}, BridgeInput{800001, 90, 200, 2900}},   // turun
		{BridgeInput{1000000, 100, 250, 3000}, BridgeInput{1000000, 100, 250, 3000}}, // sama: L(a,a)=a
	}
	for i, c := range cases {
		e := Bridge(c.from, c.to)
		if len(e) != 4 {
			t.Fatalf("%d: %d efek", i, len(e))
		}
		keys := []string{"customers", "frequency", "unitsPerOrder", "pricePerUnit"}
		for j, k := range keys {
			if e[j].Key != k {
				t.Fatalf("%d: kunci %d = %s", i, j, e[j].Key)
			}
		}
		if got, want := sumEffects(e), c.to.RevenueCents-c.from.RevenueCents; got != want {
			t.Fatalf("%d: jumlah efek %d want %d", i, got, want)
		}
	}
}

func TestBridgeEqualYearsAllZero(t *testing.T) {
	in := BridgeInput{1000000, 100, 250, 3000}
	for _, e := range Bridge(in, in) {
		if e.AmountCents != 0 || e.Pct != 0 {
			t.Fatalf("tahun sama harus nol: %+v", e)
		}
	}
}

func TestBridgeSingleFactorChange(t *testing.T) {
	// hanya pelanggan naik 20% (orders & units skalakan proporsional, P tetap): efek customers = seluruh delta.
	from := BridgeInput{1000000, 100, 200, 400}
	to := BridgeInput{1200000, 120, 240, 480}
	e := Bridge(from, to)
	if e[0].AmountCents != 200000 || e[1].AmountCents != 0 || e[2].AmountCents != 0 || e[3].AmountCents != 0 {
		t.Fatalf("%+v", e)
	}
	if math.Abs(e[0].Pct-20) > 1e-9 {
		t.Fatalf("pct %v", e[0].Pct)
	}
}

func TestBridgeNilCases(t *testing.T) {
	ok := BridgeInput{1000, 10, 20, 40}
	for _, c := range []struct{ from, to BridgeInput }{
		{BridgeInput{0, 10, 20, 40}, ok},
		{ok, BridgeInput{0, 10, 20, 40}},
		{BridgeInput{1000, 0, 20, 40}, ok},
		{ok, BridgeInput{1000, 10, 0, 40}},
		{ok, BridgeInput{1000, 10, 20, 0}},
	} {
		if Bridge(c.from, c.to) != nil {
			t.Fatalf("harus nil: %+v", c)
		}
	}
}

func TestFormatCents(t *testing.T) {
	for in, want := range map[int64]string{0: "0.00", 5: "0.05", 100: "1.00", 123456: "1234.56", -5: "-0.05", -123456: "-1234.56"} {
		if got := formatCents(in); got != want {
			t.Fatalf("%d -> %s want %s", in, got, want)
		}
	}
}
