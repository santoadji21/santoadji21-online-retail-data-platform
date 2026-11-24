package store

import (
	"fmt"
	"math"
	"time"
)

// Fungsi murni (tanpa DB) untuk insight Prakiraan dan Jembatan. Jumlah uang dijumlah di SQL numeric dan
// masuk ke sini sebagai sen (int64); float64 dipakai hanya di dalam rumus statistik.

const (
	// zP90 adalah persentil ke-90 distribusi normal baku; pita 10/90 = exp(+-zP90*sigma).
	zP90 = 1.2816
	// minForecastWeeks: minggu penuh teramati minimum agar prakiraan ditampilkan.
	minForecastWeeks = 8
)

// WeekInput adalah satu minggu retail: revenue dalam sen, Partial bila minggu melewati batas data.
type WeekInput struct {
	Week    int
	Start   time.Time
	Cents   int64
	Partial bool
}

// ForecastPointOut adalah satu minggu keluaran; nilai nil berarti tidak berlaku (sen).
type ForecastPointOut struct {
	Week                         int
	Start                        time.Time
	Actual, Projected, Low, High *int64
}

// ForecastResult adalah keluaran Forecast (semua uang dalam sen).
type ForecastResult struct {
	Year, BasisYear, WeeksObserved int
	Growth, Sigma                  float64
	ActualToDateCents              int64
	ProjectedTotalCents            int64
	LowCents, HighCents            int64
	Points                         []ForecastPointOut
}

func ptr(v int64) *int64 { return &v }

func roundCents(f float64) int64 { return int64(math.Round(f)) }

// Forecast memproyeksikan sisa tahun retail. k = minggu penuh terakhir tahun berjalan (minggu 1..k harus
// lengkap); g = sum(T[1..k]) / sum(basis[1..k]); minggu w > k = basis[w] * g, dan minggu parsial k+1 memakai
// max(teramati, proyeksi). sigma = simpangan baku sampel ln(T[w]/basis[w]) untuk w <= k (minggu dengan
// revenue 0 di salah satu tahun dilewati); pita = total sisa * exp(+-1.2816*sigma). Mengembalikan nil bila
// minggu penuh teramati < 8, basis kosong atau nol, atau minggu 1..k tidak lengkap. Pita mengasumsikan galat
// berkorelasi penuh antar minggu, jadi konservatif.
func Forecast(year, basisYear int, yearStart time.Time, basis, current []WeekInput) *ForecastResult {
	cur := map[int]WeekInput{}
	k := 0
	for _, w := range current {
		cur[w.Week] = w
		if !w.Partial && w.Week > k {
			k = w.Week
		}
	}
	if k < minForecastWeeks {
		return nil
	}
	bas := map[int]int64{}
	n := 0
	for _, w := range basis {
		bas[w.Week] = w.Cents
		if w.Week > n {
			n = w.Week
		}
	}
	if n < k {
		return nil
	}
	var sumT, sumB int64
	var logs []float64
	for w := 1; w <= k; w++ {
		c, ok := cur[w]
		b, okb := bas[w]
		if !ok || !okb {
			return nil
		}
		sumT += c.Cents
		sumB += b
		if c.Cents > 0 && b > 0 {
			logs = append(logs, math.Log(float64(c.Cents)/float64(b)))
		}
	}
	if sumB <= 0 {
		return nil
	}
	g := float64(sumT) / float64(sumB)
	sigma := 0.0
	if len(logs) >= 2 {
		var mean float64
		for _, l := range logs {
			mean += l
		}
		mean /= float64(len(logs))
		var ss float64
		for _, l := range logs {
			ss += (l - mean) * (l - mean)
		}
		sigma = math.Sqrt(ss / float64(len(logs)-1))
	}
	up, down := math.Exp(zP90*sigma), math.Exp(-zP90*sigma)

	res := &ForecastResult{Year: year, BasisYear: basisYear, WeeksObserved: k, Growth: g, Sigma: sigma, ActualToDateCents: sumT}
	var remaining float64
	for w := 1; w <= n; w++ {
		start := yearStart.AddDate(0, 0, 7*(w-1))
		if c, ok := cur[w]; ok {
			start = c.Start
		}
		p := ForecastPointOut{Week: w, Start: start}
		if c, ok := cur[w]; ok && w <= k {
			p.Actual = ptr(c.Cents)
		} else {
			proj := float64(bas[w]) * g
			if c, ok := cur[w]; ok && w == k+1 { // minggu parsial
				p.Actual = ptr(c.Cents)
				proj = math.Max(proj, float64(c.Cents))
			}
			remaining += proj
			p.Projected, p.Low, p.High = ptr(roundCents(proj)), ptr(roundCents(proj*down)), ptr(roundCents(proj*up))
		}
		res.Points = append(res.Points, p)
	}
	res.ProjectedTotalCents = sumT + roundCents(remaining)
	res.LowCents = sumT + roundCents(remaining*down)
	res.HighCents = sumT + roundCents(remaining*up)
	return res
}

// BridgeInput adalah agregat satu tahun pada minggu 1..k untuk pelanggan teridentifikasi.
type BridgeInput struct {
	RevenueCents int64
	Customers    int64 // pelanggan aktif (C)
	Orders       int64 // invoice distinct
	Units        int64 // jumlah quantity
}

// BridgeEffectOut adalah satu efek jembatan: amount dalam sen, Pct = amount / revenue awal x 100.
type BridgeEffectOut struct {
	Key         string
	AmountCents int64
	Pct         float64
}

// logMean adalah rata-rata logaritmik L(a,b) = (a-b)/ln(a/b), dengan L(a,a) = a.
func logMean(a, b float64) float64 {
	if a == b {
		return a
	}
	return (a - b) / math.Log(a/b)
}

// Bridge menguraikan R1-R0 dengan LMDI: R = C x F x U x P (pelanggan aktif, pesanan per pelanggan, unit per
// pesanan, revenue per unit); efek_x = L(R1,R0) * ln(x1/x0). Penguraian eksak dan tidak bergantung urutan.
// Efek dibulatkan ke sen; selisih pembulatan masuk ke efek terbesar (mutlak) sehingga jumlah efek persis
// R1-R0. Nil bila R0 <= 0, R1 <= 0, atau salah satu faktor <= 0.
func Bridge(from, to BridgeInput) []BridgeEffectOut {
	valid := func(b BridgeInput) bool { return b.RevenueCents > 0 && b.Customers > 0 && b.Orders > 0 && b.Units > 0 }
	if !valid(from) || !valid(to) {
		return nil
	}
	f := func(b BridgeInput) [4]float64 {
		c, o, u, r := float64(b.Customers), float64(b.Orders), float64(b.Units), float64(b.RevenueCents)
		return [4]float64{c, o / c, u / o, r / u}
	}
	f0, f1 := f(from), f(to)
	l := logMean(float64(to.RevenueCents), float64(from.RevenueCents))
	keys := [4]string{"customers", "frequency", "unitsPerOrder", "pricePerUnit"}
	out := make([]BridgeEffectOut, 4)
	var sum int64
	for i := range out {
		out[i] = BridgeEffectOut{Key: keys[i], AmountCents: roundCents(l * math.Log(f1[i]/f0[i]))}
		sum += out[i].AmountCents
	}
	if resid := (to.RevenueCents - from.RevenueCents) - sum; resid != 0 {
		big := 0
		for i := range out {
			if abs64(out[i].AmountCents) > abs64(out[big].AmountCents) {
				big = i
			}
		}
		out[big].AmountCents += resid
	}
	for i := range out {
		out[i].Pct = float64(out[i].AmountCents) / float64(from.RevenueCents) * 100
	}
	return out
}

func abs64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// formatCents memformat sen menjadi string desimal 2 digit ("1234.56").
func formatCents(c int64) string {
	sign := ""
	if c < 0 {
		sign, c = "-", -c
	}
	return fmt.Sprintf("%s%d.%02d", sign, c/100, c%100)
}
