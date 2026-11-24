package store

import (
	"math"
	"testing"
)

func near(a, b float64) bool { return math.Abs(a-b) < 1e-12 }

// Contoh hitung tangan: N=1000, A=100, B=50, pair=20 -> support 2%, confAB 0,2, confBA 0,4, lift 20*1000/(100*50)=4.
func TestPairMetricsHandComputed(t *testing.T) {
	m := PairMetrics(20, 100, 50, 1000)
	if !near(m.SupportPct, 2) || !near(m.ConfidenceAB, 0.2) || !near(m.ConfidenceBA, 0.4) || !near(m.Lift, 4) {
		t.Fatalf("%+v", m)
	}
}

func TestPairMetricsZeroDenominators(t *testing.T) {
	for _, c := range [][4]int64{{5, 0, 0, 0}, {5, 0, 10, 100}, {5, 10, 0, 100}, {0, 10, 10, 0}} {
		m := PairMetrics(c[0], c[1], c[2], c[3])
		for _, v := range []float64{m.SupportPct, m.ConfidenceAB, m.ConfidenceBA, m.Lift} {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				t.Fatalf("%v -> %+v", c, m)
			}
		}
	}
	if m := PairMetrics(5, 0, 10, 100); m.Lift != 0 || m.ConfidenceAB != 0 {
		t.Fatalf("%+v", m)
	}
}
