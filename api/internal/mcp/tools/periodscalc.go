package tools

import (
	"fmt"
	"math/big"
	"sort"

	"capstone/bi-api/internal/mcp/apiclient"
)

// periodsMaxLimit adalah batas atas limit perbandingan periode.
const periodsMaxLimit = 100

// PeriodDelta adalah selisih satu entitas antara jendela A dan B. Revenue string 2 desimal;
// PctChange nil bila A = 0; RankChange = RankA - RankB (positif berarti naik peringkat), nil bila
// entitas tidak ada di salah satu jendela.
type PeriodDelta struct {
	Key, Name                string
	RevenueA, RevenueB, Diff string
	PctChange                *float64
	RankA, RankB, RankChange *int
}

type periodsAcc struct {
	name     string
	a, b     *big.Rat
	rankA    *int
	rankB    *int
	inA, inB bool
}

// periodsRank memberi peringkat revenue turun (seri nama A-Z) atas negara unik satu jendela;
// baris duplikat sudah dibuang oleh periodsParse (baris pertama menang), jadi tidak menggeser peringkat.
func periodsRank(revs map[string]*big.Rat) map[string]int {
	keys := make([]string, 0, len(revs))
	for k := range revs {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if c := revs[keys[i]].Cmp(revs[keys[j]]); c != 0 {
			return c > 0
		}
		return keys[i] < keys[j]
	})
	out := make(map[string]int, len(keys))
	for i, k := range keys {
		out[k] = i + 1
	}
	return out
}

// periodsParse mengurai revenue seluruh baris sebuah jendela secara ketat.
func periodsParse(rows []CountryRow) (map[string]*big.Rat, error) {
	revs := make(map[string]*big.Rat, len(rows))
	for _, r := range rows {
		v, err := parseRevenue(r.Revenue)
		if err != nil {
			return nil, err
		}
		if _, dup := revs[r.Country]; !dup {
			revs[r.Country] = v
		}
	}
	return revs, nil
}

// ComparePeriodsCountry membandingkan negara antara jendela A dan B. sort: diff|pct (nilai mutlak
// turun, nil terakhir untuk pct), revenue_b (turun), rank_change (nilai mutlak turun: pergerakan peringkat
// terbesar di depan, naik maupun turun, nil terakhir); seri nama A-Z. Baris duplikat dalam satu
// jendela: baris pertama menang. Jendela kosong (nil) sah; hasil selalu slice non-nil.
func ComparePeriodsCountry(a, b []CountryRow, sortBy string, limit int) ([]PeriodDelta, error) {
	if limit < 1 || limit > periodsMaxLimit {
		return nil, &apiclient.ToolError{Msg: "limit harus antara 1 dan 100"}
	}
	switch sortBy {
	case "diff", "pct", "revenue_b", "rank_change":
	default:
		return nil, &apiclient.ToolError{Msg: fmt.Sprintf("sort tidak dikenal %q; pilih diff, pct, revenue_b, atau rank_change", sortBy)}
	}
	revA, err := periodsParse(a)
	if err != nil {
		return nil, err
	}
	revB, err := periodsParse(b)
	if err != nil {
		return nil, err
	}
	rankA, rankB := periodsRank(revA), periodsRank(revB)

	keys := map[string]bool{}
	for k := range revA {
		keys[k] = true
	}
	for k := range revB {
		keys[k] = true
	}
	type item struct {
		d    PeriodDelta
		diff *big.Rat
		rb   *big.Rat
	}
	items := make([]item, 0, len(keys))
	for k := range keys {
		ra, rb := revA[k], revB[k]
		if ra == nil {
			ra = new(big.Rat)
		}
		if rb == nil {
			rb = new(big.Rat)
		}
		diff := new(big.Rat).Sub(rb, ra)
		d := PeriodDelta{Key: k, Name: k, RevenueA: ra.FloatString(2), RevenueB: rb.FloatString(2), Diff: diff.FloatString(2)}
		if ra.Sign() != 0 {
			p, _ := new(big.Rat).Mul(new(big.Rat).Quo(diff, ra), big.NewRat(100, 1)).Float64() // hanya persentase
			d.PctChange = &p
		}
		if r, ok := rankA[k]; ok {
			v := r
			d.RankA = &v
		}
		if r, ok := rankB[k]; ok {
			v := r
			d.RankB = &v
		}
		if d.RankA != nil && d.RankB != nil {
			c := *d.RankA - *d.RankB
			d.RankChange = &c
		}
		items = append(items, item{d: d, diff: diff, rb: rb})
	}
	abs := func(r *big.Rat) *big.Rat { return new(big.Rat).Abs(r) }
	sort.SliceStable(items, func(i, j int) bool {
		x, y := items[i], items[j]
		c := 0
		switch sortBy {
		case "diff":
			c = abs(x.diff).Cmp(abs(y.diff))
		case "revenue_b":
			c = x.rb.Cmp(y.rb)
		case "pct":
			switch {
			case x.d.PctChange == nil && y.d.PctChange == nil:
			case x.d.PctChange == nil:
				c = -1
			case y.d.PctChange == nil:
				c = 1
			default:
				c = periodsCmpFloat(absF(*x.d.PctChange), absF(*y.d.PctChange))
			}
		case "rank_change":
			switch {
			case x.d.RankChange == nil && y.d.RankChange == nil:
			case x.d.RankChange == nil:
				c = -1
			case y.d.RankChange == nil:
				c = 1
			default:
				c = cmpInt(absI(*x.d.RankChange), absI(*y.d.RankChange))
			}
		}
		if c != 0 {
			return c > 0
		}
		return x.d.Key < y.d.Key
	})
	if len(items) > limit {
		items = items[:limit]
	}
	out := make([]PeriodDelta, len(items))
	for i, it := range items {
		out[i] = it.d
	}
	return out, nil
}

func absI(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func absF(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

func periodsCmpFloat(a, b float64) int {
	switch {
	case a > b:
		return 1
	case a < b:
		return -1
	}
	return 0
}
