package store

// BasketMetrics adalah metrik asosiasi satu pasangan produk.
type BasketMetrics struct {
	SupportPct   float64 // pair / N x 100
	ConfidenceAB float64 // pair / orders(A)
	ConfidenceBA float64 // pair / orders(B)
	Lift         float64 // pair x N / (orders(A) x orders(B))
}

// PairMetrics menghitung metrik dari jumlah bilangan bulat. Penyebut nol (tidak ada order) menghasilkan 0,
// bukan NaN atau Inf.
func PairMetrics(pair, ordersA, ordersB, total int64) BasketMetrics {
	var m BasketMetrics
	if total > 0 {
		m.SupportPct = float64(pair) / float64(total) * 100
	}
	if ordersA > 0 {
		m.ConfidenceAB = float64(pair) / float64(ordersA)
	}
	if ordersB > 0 {
		m.ConfidenceBA = float64(pair) / float64(ordersB)
	}
	if ordersA > 0 && ordersB > 0 {
		m.Lift = float64(pair) * float64(total) / (float64(ordersA) * float64(ordersB))
	}
	return m
}
