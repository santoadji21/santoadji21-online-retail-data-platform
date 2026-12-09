package store_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"capstone/bi-api/internal/graph/model"
	"capstone/bi-api/internal/store"
)

type fakeStatus struct {
	mu    sync.Mutex
	state store.RunState
	err   error
}

func (f *fakeStatus) RunState(context.Context) (store.RunState, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.state, f.err
}
func (f *fakeStatus) set(s store.RunState, err error) {
	f.mu.Lock()
	f.state, f.err = s, err
	f.mu.Unlock()
}

type fakeClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *fakeClock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *fakeClock) advance(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

type rig struct {
	cache *store.Cache
	clk   *fakeClock
	st    *fakeStatus
	calls atomic.Int64
}

func newRig() *rig {
	r := &rig{clk: &fakeClock{t: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)}, st: &fakeStatus{state: store.RunState{LatestSuccess: "run1"}}}
	r.cache = store.NewCache(r.st)
	r.cache.Now = r.clk.now
	return r
}

func (r *rig) kpis(f *model.SalesFilter) (*model.Kpis, error) {
	return r.cache.Kpis(context.Background(), f, func() (*model.Kpis, error) {
		n := r.calls.Add(1)
		return &model.Kpis{Revenue: fmt.Sprint(n)}, nil
	})
}

func mustKpis(t *testing.T, r *rig, f *model.SalesFilter) string {
	t.Helper()
	k, err := r.kpis(f)
	if err != nil {
		t.Fatal(err)
	}
	return k.Revenue
}

func TestCacheHitWithinTTL(t *testing.T) {
	r := newRig()
	a := mustKpis(t, r, nil)
	r.clk.advance(59 * time.Second)
	b := mustKpis(t, r, nil)
	if a != b || r.calls.Load() != 1 {
		t.Fatalf("query kedua harus hit: a=%s b=%s calls=%d", a, b, r.calls.Load())
	}
}

func TestCacheExpiresAfterTTL(t *testing.T) {
	r := newRig()
	mustKpis(t, r, nil)
	r.clk.advance(60 * time.Second)
	mustKpis(t, r, nil)
	if r.calls.Load() != 2 {
		t.Fatalf("setelah TTL harus miss, calls=%d", r.calls.Load())
	}
}

func TestCacheInvalidatedByNewSuccessfulRun(t *testing.T) {
	r := newRig()
	mustKpis(t, r, nil)
	r.st.set(store.RunState{LatestSuccess: "run2"}, nil)
	mustKpis(t, r, nil)
	if r.calls.Load() != 2 {
		t.Fatalf("run sukses baru harus miss, calls=%d", r.calls.Load())
	}
}

func TestCacheBypassedWhileRunning(t *testing.T) {
	r := newRig()
	mustKpis(t, r, nil) // tersimpan
	r.st.set(store.RunState{LatestSuccess: "run1", Running: true}, nil)
	mustKpis(t, r, nil) // tidak dibaca
	mustKpis(t, r, nil)
	if r.calls.Load() != 3 {
		t.Fatalf("saat RUNNING tidak boleh membaca cache, calls=%d", r.calls.Load())
	}
	// Tidak disimpan: kosongkan dulu lalu cek dengan kunci baru.
	r2 := newRig()
	r2.st.set(store.RunState{LatestSuccess: "run1", Running: true}, nil)
	mustKpis(t, r2, nil)
	if r2.cache.Len() != 0 {
		t.Fatal("saat RUNNING tidak boleh menyimpan")
	}
	r2.st.set(store.RunState{LatestSuccess: "run1"}, nil)
	mustKpis(t, r2, nil)
	if r2.calls.Load() != 2 {
		t.Fatalf("hasil saat RUNNING tidak boleh dipakai ulang, calls=%d", r2.calls.Load())
	}
}

func TestCacheKeyDistinguishesFilters(t *testing.T) {
	r := newRig()
	d := time.Date(2010, 1, 1, 0, 0, 0, 0, time.UTC)
	fy := 2010
	zPlus := time.FixedZone("UTC+7", 7*3600)
	dPlus := d.In(zPlus) // instan sama, zona beda
	filters := []*model.SalesFilter{
		nil, {From: &d}, {To: &d}, {From: &d, To: &d}, {Countries: []string{"France"}}, {Countries: []string{"France", "Germany"}},
		{Countries: []string{`A";c="B`}}, {Countries: []string{"A", "B"}}, {Countries: []string{"A;to=x"}}, {Countries: []string{"A", "to=x"}},
		{FiscalYear: &fy}, {RetailYear: &fy},
	}
	seen := map[string]int{}
	for i, f := range filters {
		rev := mustKpis(t, r, f)
		if j, dup := seen[rev]; dup {
			t.Fatalf("filter %d berbagi entri dengan filter %d", i, j)
		}
		seen[rev] = i
	}
	// nil dan SalesFilter{} adalah kunci yang sama; instan sama beda zona juga.
	same := r.calls.Load()
	mustKpis(t, r, &model.SalesFilter{})
	mustKpis(t, r, &model.SalesFilter{From: &dPlus})
	if r.calls.Load() != same {
		t.Fatal("nil/{} dan instan sama di zona berbeda harus berbagi kunci")
	}
	// Negara: urutan dan duplikat dinormalisasi.
	before := r.calls.Load()
	mustKpis(t, r, &model.SalesFilter{Countries: []string{"Germany", "France", "France"}})
	if r.calls.Load() != before {
		t.Fatal("urutan/duplikat negara harus dinormalisasi ke kunci yang sama")
	}
	// Resolver kind dan grain/compare membedakan kunci.
	ctx := context.Background()
	var tcalls int
	trend := func(g model.TimeGrain, cmp bool) {
		_, _ = r.cache.SalesTrend(ctx, nil, g, cmp, func() ([]*model.TrendPoint, error) { tcalls++; return nil, nil })
	}
	trend(model.TimeGrainMonth, false)
	trend(model.TimeGrainMonth, false)
	trend(model.TimeGrainDay, false)
	trend(model.TimeGrainMonth, true)
	if tcalls != 3 {
		t.Fatalf("trend: tcalls=%d, want 3", tcalls)
	}
}

func TestCacheStatusFailureServesUncached(t *testing.T) {
	r := newRig()
	mustKpis(t, r, nil) // tersimpan
	r.st.set(store.RunState{LatestSuccess: "run1"}, errors.New("db down"))
	a := mustKpis(t, r, nil)
	b := mustKpis(t, r, nil)
	if a == b || r.calls.Load() != 3 {
		t.Fatalf("gagal-terbuka: harus ke DB tiap kali, tanpa data basi (a=%s b=%s calls=%d)", a, b, r.calls.Load())
	}
}

func TestCacheStatusErrorAndRunningCountedSeparately(t *testing.T) {
	r := newRig()
	r.st.set(store.RunState{}, errors.New("x"))
	mustKpis(t, r, nil)
	r.st.set(store.RunState{Running: true}, nil)
	mustKpis(t, r, nil)
	mustKpis(t, r, nil)
	if run, serr := r.cache.BypassStats(); run != 2 || serr != 1 {
		t.Fatalf("running=%d statusErr=%d, want 2 dan 1", run, serr)
	}
}

// seqStatus mengembalikan state berurutan (satu per panggilan; terakhir diulang).
type seqStatus struct {
	mu     sync.Mutex
	states []store.RunState
	n      int
}

func (s *seqStatus) RunState(context.Context) (store.RunState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.states[min(s.n, len(s.states)-1)]
	s.n++
	return st, nil
}

func TestCacheNotStoredWhenRunStartsDuringLoad(t *testing.T) {
	cases := map[string][]store.RunState{
		"running": {{LatestSuccess: "run1"}, {LatestSuccess: "run1", Running: true}},
		"token":   {{LatestSuccess: "run1"}, {LatestSuccess: "run2"}},
		"both":    {{LatestSuccess: "run1"}, {LatestSuccess: "run2", Running: true}},
		// run mulai lalu GAGAL selama load: Running false dan token sama, hanya marker yang bergerak.
		"marker": {{LatestSuccess: "run1", Marker: "1/a"}, {LatestSuccess: "run1", Marker: "2/b"}},
	}
	for name, states := range cases {
		t.Run(name, func(t *testing.T) {
			c := store.NewCache(&seqStatus{states: states})
			k, err := c.Kpis(context.Background(), nil, func() (*model.Kpis, error) { return &model.Kpis{Revenue: "half"}, nil })
			if err != nil || k.Revenue != "half" {
				t.Fatalf("nilai harus tetap dikembalikan: %v %v", k, err)
			}
			if c.Len() != 0 {
				t.Fatal("status berubah selama load: tidak boleh menyimpan")
			}
		})
	}
}

func TestCacheStoredWhenStateUnchangedAcrossLoad(t *testing.T) {
	st := store.RunState{LatestSuccess: "run1", Marker: "1/a"}
	c := store.NewCache(&seqStatus{states: []store.RunState{st}})
	_, _ = c.Kpis(context.Background(), nil, func() (*model.Kpis, error) { return &model.Kpis{}, nil })
	if c.Len() != 1 {
		t.Fatal("state tak berubah: harus disimpan (tanpa invalidasi palsu)")
	}
}

type errSecond struct {
	mu sync.Mutex
	n  int
}

func (e *errSecond) RunState(context.Context) (store.RunState, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.n++
	if e.n >= 2 {
		return store.RunState{}, errors.New("down")
	}
	return store.RunState{LatestSuccess: "run1"}, nil
}

func TestCacheRecheckErrorCountedAndNotStored(t *testing.T) {
	c := store.NewCache(&errSecond{})
	k, err := c.Kpis(context.Background(), nil, func() (*model.Kpis, error) { return &model.Kpis{Revenue: "v"}, nil })
	if err != nil || k.Revenue != "v" || c.Len() != 0 {
		t.Fatalf("k=%v err=%v len=%d", k, err, c.Len())
	}
	if _, serr := c.BypassStats(); serr != 1 {
		t.Fatalf("statusErr=%d, want 1", serr)
	}
}

func TestCacheStatusErrorLogThrottled(t *testing.T) {
	var buf bytes.Buffer
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	r := newRig()
	r.st.set(store.RunState{}, errors.New("secret-detail"))
	for range 5 {
		mustKpis(t, r, nil)
	}
	if n := strings.Count(buf.String(), "gagal dibaca"); n != 1 {
		t.Fatalf("5 error dalam jendela: %d baris log, want 1", n)
	}
	if strings.Contains(buf.String(), "secret-detail") {
		t.Fatal("log tidak boleh memuat pesan error")
	}
	r.clk.advance(31 * time.Second)
	mustKpis(t, r, nil)
	if n := strings.Count(buf.String(), "gagal dibaca"); n != 2 {
		t.Fatalf("setelah 30 dtk harus log lagi: %d", n)
	}
}

func TestCacheErrorsNotCached(t *testing.T) {
	r := newRig()
	ctx := context.Background()
	boom := errors.New("boom")
	n := 0
	load := func() (*model.Kpis, error) {
		n++
		if n == 1 {
			return nil, boom
		}
		return &model.Kpis{Revenue: "ok"}, nil
	}
	if _, err := r.cache.Kpis(ctx, nil, load); !errors.Is(err, boom) {
		t.Fatalf("err=%v", err)
	}
	k, err := r.cache.Kpis(ctx, nil, load)
	if err != nil || k.Revenue != "ok" || n != 2 {
		t.Fatalf("error tidak boleh di-cache: k=%v err=%v n=%d", k, err, n)
	}
}

func TestCacheSizeBounded(t *testing.T) {
	r := newRig()
	r.cache.MaxEntries = 5
	for i := range 50 {
		c := fmt.Sprintf("C%d", i)
		mustKpis(t, r, &model.SalesFilter{Countries: []string{c}})
		if r.cache.Len() > 5 {
			t.Fatalf("cache melebihi batas: %d", r.cache.Len())
		}
	}
}

func TestCacheReturnsCopies(t *testing.T) {
	r := newRig()
	avg := "1.00"
	load := func() (*model.Kpis, error) { return &model.Kpis{Revenue: "10", AvgOrderValue: &avg}, nil }
	ctx := context.Background()
	first, _ := r.cache.Kpis(ctx, nil, load)
	*first.AvgOrderValue = "mutated"
	first.Revenue = "mutated"
	avg = "changed"
	second, _ := r.cache.Kpis(ctx, nil, load)
	if second.Revenue != "10" || *second.AvgOrderValue != "1.00" {
		t.Fatalf("cache tercemar mutasi pemanggil: %+v %s", second, *second.AvgOrderValue)
	}
	second.Revenue = "x"
	third, _ := r.cache.Kpis(ctx, nil, load)
	if third.Revenue != "10" {
		t.Fatal("nilai yang dikembalikan harus salinan")
	}
}

func TestCacheIsConcurrencySafe(t *testing.T) {
	r := newRig()
	r.cache.MaxEntries = 8
	var wg sync.WaitGroup
	for g := range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range 200 {
				f := &model.SalesFilter{Countries: []string{fmt.Sprint((g + i) % 20)}}
				if _, err := r.kpis(f); err != nil {
					t.Error(err)
					return
				}
				if i%50 == 0 {
					r.clk.advance(time.Second)
					r.st.set(store.RunState{LatestSuccess: fmt.Sprint(i), Running: i%100 == 0}, nil)
				}
				r.cache.Len()
			}
		}()
	}
	wg.Wait()
}

func TestCacheCountrySummaryCopiesAndIgnoresCountries(t *testing.T) {
	r := newRig()
	y := 5.0
	calls := 0
	load := func() ([]*model.CountryStat, error) {
		calls++
		return []*model.CountryStat{{Country: "A", YoyPct: &y}}, nil
	}
	ctx := context.Background()
	first, _ := r.cache.CountrySummary(ctx, nil, load)
	*first[0].YoyPct = 99
	first[0].Country = "x"
	second, _ := r.cache.CountrySummary(ctx, &model.SalesFilter{Countries: []string{"Germany"}}, load)
	if calls != 1 || second[0].Country != "A" || *second[0].YoyPct != 5 {
		t.Fatalf("calls=%d %+v", calls, second[0])
	}
}

func TestCacheTopProductsKeyAndCopies(t *testing.T) {
	r := newRig()
	calls := 0
	load := func() ([]*model.ProductStat, error) {
		calls++
		return []*model.ProductStat{{StockCode: "A", Units: 1}}, nil
	}
	ctx := context.Background()
	rev := model.ProductSortRevenue
	first, _ := r.cache.TopProducts(ctx, nil, 8, true, rev, false, load)
	first[0].StockCode = "x"
	second, _ := r.cache.TopProducts(ctx, nil, 8, true, rev, false, load)
	if calls != 1 || second[0].StockCode != "A" {
		t.Fatalf("calls=%d %+v", calls, second[0])
	}
	// first, excludeServiceCodes, negara, sort, dan detail membedakan kunci
	r.cache.TopProducts(ctx, nil, 9, true, rev, false, load)
	r.cache.TopProducts(ctx, nil, 8, false, rev, false, load)
	r.cache.TopProducts(ctx, &model.SalesFilter{Countries: []string{"Germany"}}, 8, true, rev, false, load)
	r.cache.TopProducts(ctx, nil, 8, true, model.ProductSortOrders, false, load)
	r.cache.TopProducts(ctx, nil, 8, true, rev, true, load)
	if calls != 6 {
		t.Fatalf("calls=%d want 6", calls)
	}
}

func TestCacheProductComparisonKeyAndCopies(t *testing.T) {
	r := newRig()
	calls := 0
	load := func() ([]*model.ProductDelta, error) {
		calls++
		pct, rank := 12.5, 3
		return []*model.ProductDelta{{StockCode: "A", PctChange: &pct, RankA: &rank}}, nil
	}
	ctx := context.Background()
	a := model.SalesFilter{From: d("2010-01-01"), To: d("2010-12-31")}
	b := model.SalesFilter{From: d("2011-01-01"), To: d("2011-12-31")}
	diff := model.ComparisonSortDiff
	first, _ := r.cache.ProductComparison(ctx, a, b, 20, diff, true, load)
	*first[0].PctChange, *first[0].RankA = 99, 99
	second, _ := r.cache.ProductComparison(ctx, a, b, 20, diff, true, load)
	if calls != 1 || *second[0].PctChange != 12.5 || *second[0].RankA != 3 {
		t.Fatalf("calls=%d %+v (harus hit dan salinan dalam)", calls, second[0])
	}
	// a/b ditukar, first, sort, excludeServiceCodes, dan negara membedakan kunci
	r.cache.ProductComparison(ctx, b, a, 20, diff, true, load)
	r.cache.ProductComparison(ctx, a, b, 21, diff, true, load)
	r.cache.ProductComparison(ctx, a, b, 20, model.ComparisonSortPct, true, load)
	r.cache.ProductComparison(ctx, a, b, 20, diff, false, load)
	r.cache.ProductComparison(ctx, model.SalesFilter{From: a.From, To: a.To, Countries: []string{"Germany"}}, b, 20, diff, true, load)
	if calls != 6 {
		t.Fatalf("calls=%d want 6", calls)
	}
}

func TestCacheRfmSegmentsCopiesAndSharesOneKey(t *testing.T) {
	r := newRig()
	ctx := context.Background()
	calls := 0
	load := func() (*model.RfmSummary, error) {
		calls++
		return &model.RfmSummary{TotalCustomers: 1, Segments: []*model.RfmSegment{{Segment: "Lost", Customers: 1}}}, nil
	}
	first, _ := r.cache.RfmSegments(ctx, load)
	first.Segments[0].Customers = 99
	second, _ := r.cache.RfmSegments(ctx, load)
	if calls != 1 || second.Segments[0].Customers != 1 {
		t.Fatalf("calls=%d customers=%d (harus hit dan salinan)", calls, second.Segments[0].Customers)
	}
}

// Kpis dari cache harus salinan dalam: mengubah pointer Yoy hasil baca tidak boleh mengubah isi cache.
func TestCloneKpisYoyIsDeep(t *testing.T) {
	r := newRig()
	load := func() (*model.Kpis, error) {
		r.calls.Add(1)
		v := func() *float64 { x := 12.5; return &x }
		return &model.Kpis{Revenue: "1.00", Yoy: &model.KpiYoy{RevenuePct: v(), OrdersPct: v(), CustomersPct: v(), AvgOrderValuePct: v()}}, nil
	}
	ctx := context.Background()
	a, err := r.cache.Kpis(ctx, nil, load)
	if err != nil {
		t.Fatal(err)
	}
	ptrs := func(y *model.KpiYoy) []**float64 {
		return []**float64{&y.RevenuePct, &y.OrdersPct, &y.CustomersPct, &y.AvgOrderValuePct}
	}
	for _, p := range ptrs(a.Yoy) {
		**p = 999 // ubah nilai yang ditunjuk
	}
	b, err := r.cache.Kpis(ctx, nil, load)
	if err != nil {
		t.Fatal(err)
	}
	if r.calls.Load() != 1 {
		t.Fatalf("bacaan kedua harus dari cache, load dipanggil %d kali", r.calls.Load())
	}
	if b.Yoy == a.Yoy {
		t.Fatal("Yoy dibagi antar pembaca")
	}
	for i, p := range ptrs(b.Yoy) {
		if *p == *ptrs(a.Yoy)[i] || **p != 12.5 {
			t.Fatalf("yoy[%d] dibagi atau cache ikut berubah: %v", i, **p)
		}
	}
}
