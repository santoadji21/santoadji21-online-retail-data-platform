package store

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"capstone/bi-api/internal/graph/model"
)

const (
	errLogEvery = 30 * time.Second // jarak minimum antar log error status
	// DefaultCacheTTL umur entri cache agregat.
	DefaultCacheTTL = 60 * time.Second
	// DefaultCacheMaxEntries batas jumlah entri; variasi argumen tidak boleh menumbuhkan memori tanpa batas.
	DefaultCacheMaxEntries = 256
	// runningStaleAfter: baris RUNNING lebih tua dari ini dianggap sisa run yang mati, bukan run aktif.
	runningStaleAfter = 6 * time.Hour
)

// RunState adalah ringkasan ops.pipeline_run_log yang menentukan boleh-tidaknya cache dipakai.
type RunState struct {
	LatestSuccess string // token run sukses terbaru ("" bila belum ada)
	Marker        string // sidik semua baris run (jumlah, started_at maks, finished_at maks, status apa pun); berubah bila ada run mulai/selesai/gagal
	Running       bool   // ada run RUNNING yang belum basi: mart mungkin setengah tertulis
}

// RunStatus adalah sumber status run (diinjeksi agar tes deterministik).
type RunStatus interface {
	RunState(ctx context.Context) (RunState, error)
}

// PgRunStatus membaca status run dengan SATU query ringan ke ops.pipeline_run_log.
// "Run sukses terbaru" = baris status 'SUCCESS' dengan finished_at terbesar (task apa pun: tiap tahap
// mencatat SUCCESS sendiri, dan run_all/DAG mencatat satu baris per task). Tokennya run_id@finished_at,
// sehingga run ulang dengan run_id sama (retry) tetap menginvalidasi cache.
type PgRunStatus struct{ Pool *pgxpool.Pool }

func (p PgRunStatus) RunState(ctx context.Context) (RunState, error) {
	const q = `
SELECT
  (SELECT run_id || '@' || finished_at::text FROM ops.pipeline_run_log
    WHERE status = 'SUCCESS' AND finished_at IS NOT NULL
    ORDER BY finished_at DESC, run_id DESC, task DESC LIMIT 1),
  EXISTS (SELECT 1 FROM ops.pipeline_run_log
    WHERE status = 'RUNNING' AND started_at > now() - $1::interval),
  (SELECT count(*)::text || '/' || coalesce(max(started_at)::text, '') || '/' || coalesce(max(finished_at)::text, '')
     FROM ops.pipeline_run_log)`
	var latest *string
	var st RunState
	if err := p.Pool.QueryRow(ctx, q, fmt.Sprintf("%d seconds", int(runningStaleAfter.Seconds()))).Scan(&latest, &st.Running, &st.Marker); err != nil {
		return RunState{}, err
	}
	if latest != nil {
		st.LatestSuccess = *latest
	}
	return st, nil
}

type cacheEntry struct {
	value   any
	expires time.Time
}

// Cache adalah cache in-memory ber-TTL untuk resolver kpis dan salesTrend. Kunci = argumen
// ternormalisasi + token run sukses terbaru. Selama ada run RUNNING, cache dilewati (tidak dibaca,
// tidak disimpan). Bila status run gagal dibaca, cache gagal-terbuka: query langsung ke DB.
// Error tidak pernah di-cache; nilai disalin saat disimpan dan saat dibaca.
type Cache struct {
	TTL        time.Duration
	MaxEntries int
	Now        func() time.Time
	Status     RunStatus

	mu      sync.Mutex
	entries map[string]cacheEntry

	hits, misses, bypassRunning, bypassStatusErr atomic.Int64
	lastErrLog                                   atomic.Int64 // unix nano log terakhir error status (throttle)
}

// NewCache membuat cache dengan TTL dan batas default.
func NewCache(status RunStatus) *Cache {
	return &Cache{TTL: DefaultCacheTTL, MaxEntries: DefaultCacheMaxEntries, Now: time.Now, Status: status}
}

// Stats mengembalikan jumlah hit, miss (dimuat dari DB) dan bypass (dilayani tanpa cache; running + status error).
func (c *Cache) Stats() (hits, misses, bypasses int64) {
	return c.hits.Load(), c.misses.Load(), c.bypassRunning.Load() + c.bypassStatusErr.Load()
}

// BypassStats memisahkan bypass karena ada run RUNNING dari bypass karena pengecekan status gagal.
func (c *Cache) BypassStats() (running, statusErr int64) {
	return c.bypassRunning.Load(), c.bypassStatusErr.Load()
}

// logStatusErr mencatat satu baris (maks satu per errLogEvery) berisi hanya SQLSTATE atau tipe error.
func (c *Cache) logStatusErr(err error) {
	now := c.now().UnixNano()
	last := c.lastErrLog.Load()
	if last != 0 && now-last < int64(errLogEvery) {
		return // sudah dicatat belum lama ini
	}
	if !c.lastErrLog.CompareAndSwap(last, now) {
		return // goroutine lain yang mencatat
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		log.Printf("cache: status run gagal dibaca, dilayani tanpa cache (sqlstate=%s)", pgErr.Code)
		return
	}
	log.Printf("cache: status run gagal dibaca, dilayani tanpa cache (type=%T)", err)
}

// Len jumlah entri tersimpan (termasuk yang kedaluwarsa dan belum dibersihkan).
func (c *Cache) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.entries)
}

func (c *Cache) now() time.Time {
	if c.Now != nil {
		return c.Now()
	}
	return time.Now()
}

func cacheGet[T any](c *Cache, ctx context.Context, key string, load func() (T, error), clone func(T) T) (T, error) {
	if c == nil || c.Status == nil {
		return load()
	}
	st, err := c.Status.RunState(ctx)
	if err != nil {
		c.bypassStatusErr.Add(1)
		c.logStatusErr(err)
		return load()
	}
	if st.Running {
		c.bypassRunning.Add(1)
		return load()
	}
	full := st.LatestSuccess + "\x00" + key
	now := c.now()

	c.mu.Lock()
	e, ok := c.entries[full]
	if ok && now.Before(e.expires) {
		c.mu.Unlock()
		c.hits.Add(1)
		return clone(e.value.(T)), nil
	}
	if ok {
		delete(c.entries, full)
	}
	c.mu.Unlock()

	v, err := load() // tanpa lock: query DB tidak boleh menahan request lain
	if err != nil {
		var zero T
		return zero, err
	}
	c.misses.Add(1)
	// Cek ulang: run yang mulai (atau selesai) selama load membuat hasil mungkin setengah tertulis.
	// Simpan hanya bila status sama persis dengan sebelum load.
	after, err := c.Status.RunState(ctx)
	if err != nil {
		c.bypassStatusErr.Add(1)
		c.logStatusErr(err)
		return v, nil
	}
	if after.Running || after != st {
		return v, nil
	}
	c.put(full, clone(v), now)
	return v, nil
}

func (c *Cache) put(key string, v any, now time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.entries == nil {
		c.entries = map[string]cacheEntry{}
	}
	if _, exists := c.entries[key]; !exists && len(c.entries) >= max(c.MaxEntries, 1) {
		c.evictLocked(now)
	}
	c.entries[key] = cacheEntry{value: v, expires: now.Add(c.TTL)}
}

// evictLocked membuang semua entri kedaluwarsa; bila masih penuh, membuang entri yang paling cepat kedaluwarsa.
func (c *Cache) evictLocked(now time.Time) {
	for k, e := range c.entries {
		if !now.Before(e.expires) {
			delete(c.entries, k)
		}
	}
	if len(c.entries) < max(c.MaxEntries, 1) {
		return
	}
	var oldest string
	var oldestAt time.Time
	for k, e := range c.entries {
		if oldest == "" || e.expires.Before(oldestAt) {
			oldest, oldestAt = k, e.expires
		}
	}
	delete(c.entries, oldest)
}

func filterKey(f *model.SalesFilter) string {
	if f == nil {
		f = &model.SalesFilter{} // nil dan filter kosong sama-sama "tanpa filter": satu kunci
	}
	var b strings.Builder
	ts := func(t *time.Time) string {
		if t == nil {
			return "-"
		}
		return t.UTC().Format(time.RFC3339Nano)
	}
	num := func(n *int) string {
		if n == nil {
			return "-"
		}
		return fmt.Sprint(*n)
	}
	cs := slices.Clone(f.Countries)
	slices.Sort(cs)
	cs = slices.Compact(cs)
	fmt.Fprintf(&b, "from=%s;to=%s;fy=%s;ry=%s;c=%q", ts(f.From), ts(f.To), num(f.FiscalYear), num(f.RetailYear), cs)
	return b.String()
}

func cloneKpis(k *model.Kpis) *model.Kpis {
	if k == nil {
		return nil
	}
	out := *k
	if k.AvgOrderValue != nil {
		s := *k.AvgOrderValue
		out.AvgOrderValue = &s
	}
	if k.Yoy != nil {
		y := *k.Yoy
		cp := func(p *float64) *float64 {
			if p == nil {
				return nil
			}
			v := *p
			return &v
		}
		y.RevenuePct, y.OrdersPct, y.CustomersPct, y.AvgOrderValuePct = cp(y.RevenuePct), cp(y.OrdersPct), cp(y.CustomersPct), cp(y.AvgOrderValuePct)
		out.Yoy = &y
	}
	return &out
}

func cloneTrend(ps []*model.TrendPoint) []*model.TrendPoint {
	if ps == nil {
		return nil
	}
	out := make([]*model.TrendPoint, len(ps))
	for i, p := range ps {
		if p == nil {
			continue
		}
		cp := *p
		if p.LastYearRevenue != nil {
			s := *p.LastYearRevenue
			cp.LastYearRevenue = &s
		}
		if p.YoyPct != nil {
			y := *p.YoyPct
			cp.YoyPct = &y
		}
		out[i] = &cp
	}
	return out
}

// Kpis mengembalikan KPI dari cache bila ada, selain itu memanggil load.
func (c *Cache) Kpis(ctx context.Context, f *model.SalesFilter, load func() (*model.Kpis, error)) (*model.Kpis, error) {
	return cacheGet(c, ctx, "kpis|"+filterKey(f), load, cloneKpis)
}

// SalesTrend mengembalikan tren dari cache bila ada, selain itu memanggil load.
func (c *Cache) SalesTrend(ctx context.Context, f *model.SalesFilter, grain model.TimeGrain, cmp bool,
	load func() ([]*model.TrendPoint, error)) ([]*model.TrendPoint, error) {
	return cacheGet(c, ctx, fmt.Sprintf("trend|%s|grain=%s|cmp=%t", filterKey(f), grain, cmp), load, cloneTrend)
}

func cloneCountries(cs []*model.CountryStat) []*model.CountryStat {
	if cs == nil {
		return nil
	}
	out := make([]*model.CountryStat, len(cs))
	for i, c := range cs {
		if c == nil {
			continue
		}
		cp := *c
		if c.YoyPct != nil {
			y := *c.YoyPct
			cp.YoyPct = &y
		}
		out[i] = &cp
	}
	return out
}

// CountrySummary mengembalikan ringkasan negara dari cache bila ada, selain itu memanggil load.
// filter.countries diabaikan oleh query, jadi dibuang dari kunci agar variasinya berbagi satu entri.
func (c *Cache) CountrySummary(ctx context.Context, f *model.SalesFilter, load func() ([]*model.CountryStat, error)) ([]*model.CountryStat, error) {
	var nf model.SalesFilter
	if f != nil {
		nf = *f
		nf.Countries = nil
	}
	return cacheGet(c, ctx, "country|"+filterKey(&nf), load, cloneCountries)
}

func cloneProducts(ps []*model.ProductStat) []*model.ProductStat {
	if ps == nil {
		return nil
	}
	out := make([]*model.ProductStat, len(ps))
	for i, p := range ps {
		if p == nil {
			continue
		}
		cp := *p
		out[i] = &cp
	}
	return out
}

// TopProducts mengembalikan produk teratas dari cache bila ada, selain itu memanggil load.
// Kunci memuat filter penuh (termasuk negara), first, excludeServiceCodes, sort, dan detail (hasil
// query ringkas tidak memuat metrik tambahan, jadi tidak boleh melayani permintaan detail).
func (c *Cache) TopProducts(ctx context.Context, f *model.SalesFilter, first int, excludeServiceCodes bool, sort model.ProductSort, detail bool,
	load func() ([]*model.ProductStat, error)) ([]*model.ProductStat, error) {
	return cacheGet(c, ctx, fmt.Sprintf("products|%s|first=%d|excl=%t|sort=%s|detail=%t", filterKey(f), first, excludeServiceCodes, sort, detail), load, cloneProducts)
}

func cloneDeltas(ds []*model.ProductDelta) []*model.ProductDelta {
	if ds == nil {
		return nil
	}
	cpF := func(p *float64) *float64 {
		if p == nil {
			return nil
		}
		v := *p
		return &v
	}
	cpI := func(p *int) *int {
		if p == nil {
			return nil
		}
		v := *p
		return &v
	}
	out := make([]*model.ProductDelta, len(ds))
	for i, d := range ds {
		if d == nil {
			continue
		}
		cp := *d
		cp.PctChange, cp.RankA, cp.RankB, cp.RankChange = cpF(d.PctChange), cpI(d.RankA), cpI(d.RankB), cpI(d.RankChange)
		out[i] = &cp
	}
	return out
}

// ProductComparison mengembalikan perbandingan produk dari cache bila ada, selain itu memanggil load.
// Kunci memuat kedua jendela penuh (termasuk negara), first, sort, dan excludeServiceCodes.
func (c *Cache) ProductComparison(ctx context.Context, a, b model.SalesFilter, first int, sort model.ComparisonSort, excludeServiceCodes bool,
	load func() ([]*model.ProductDelta, error)) ([]*model.ProductDelta, error) {
	return cacheGet(c, ctx, fmt.Sprintf("pcompare|a=%s|b=%s|first=%d|sort=%s|excl=%t", filterKey(&a), filterKey(&b), first, sort, excludeServiceCodes), load, cloneDeltas)
}

func cloneRfm(r *model.RfmSummary) *model.RfmSummary {
	if r == nil {
		return nil
	}
	out := *r
	out.Segments = make([]*model.RfmSegment, len(r.Segments))
	for i, g := range r.Segments {
		if g == nil {
			continue
		}
		cp := *g
		out.Segments[i] = &cp
	}
	return &out
}

// RfmSegments mengembalikan ringkasan RFM dari cache bila ada. Tanpa filter: kunci hanya nama query.
func (c *Cache) RfmSegments(ctx context.Context, load func() (*model.RfmSummary, error)) (*model.RfmSummary, error) {
	return cacheGet(c, ctx, "rfm", load, cloneRfm)
}

func cloneForecast(f *model.YearForecast) *model.YearForecast {
	if f == nil {
		return nil
	}
	out := *f
	out.Points = make([]*model.ForecastPoint, len(f.Points))
	for i, p := range f.Points {
		if p == nil {
			continue
		}
		cp := *p
		out.Points[i] = &cp // pointer string tidak pernah dimutasi; nilai bersama aman
	}
	return &out
}

func cloneBridge(b *model.GrowthBridge) *model.GrowthBridge {
	if b == nil {
		return nil
	}
	out := *b
	out.Effects = make([]*model.BridgeEffect, len(b.Effects))
	for i, e := range b.Effects {
		if e == nil {
			continue
		}
		cp := *e
		out.Effects[i] = &cp
	}
	return &out
}

func cloneSnapshots(ss []*model.SnapshotInfo) []*model.SnapshotInfo {
	out := make([]*model.SnapshotInfo, len(ss))
	for i, s := range ss {
		if s == nil {
			continue
		}
		cp := *s
		out[i] = &cp
	}
	return out
}

func cloneTransitions(t *model.SegmentTransitions) *model.SegmentTransitions {
	if t == nil {
		return nil
	}
	out := *t
	out.Segments = slices.Clone(t.Segments)
	out.Flows = make([]*model.SegmentFlow, len(t.Flows))
	for i, f := range t.Flows {
		if f == nil {
			continue
		}
		cp := *f
		out.Flows[i] = &cp
	}
	return &out
}

// YearForecast, GrowthBridge, RfmSnapshots dan SegmentTransitions: tanpa filter, kunci = nama query (+ tanggal).
func (c *Cache) YearForecast(ctx context.Context, load func() (*model.YearForecast, error)) (*model.YearForecast, error) {
	return cacheGet(c, ctx, "insight-forecast", load, cloneForecast)
}

func (c *Cache) GrowthBridge(ctx context.Context, load func() (*model.GrowthBridge, error)) (*model.GrowthBridge, error) {
	return cacheGet(c, ctx, "insight-bridge", load, cloneBridge)
}

func (c *Cache) RfmSnapshots(ctx context.Context, load func() ([]*model.SnapshotInfo, error)) ([]*model.SnapshotInfo, error) {
	return cacheGet(c, ctx, "insight-snapshots", load, cloneSnapshots)
}

func (c *Cache) SegmentTransitions(ctx context.Context, from, to time.Time, load func() (*model.SegmentTransitions, error)) (*model.SegmentTransitions, error) {
	return cacheGet(c, ctx, "insight-transitions|"+from.Format("2006-01-02")+"|"+to.Format("2006-01-02"), load, cloneTransitions)
}

func cloneBasket(b *model.BasketSummary) *model.BasketSummary {
	if b == nil {
		return nil
	}
	out := *b
	out.Pairs = make([]*model.BasketPair, len(b.Pairs))
	for i, p := range b.Pairs {
		if p == nil {
			continue
		}
		cp := *p
		out.Pairs[i] = &cp
	}
	return &out
}

func cloneCompanions(cs []*model.Companion) []*model.Companion {
	if cs == nil {
		return nil
	}
	out := make([]*model.Companion, len(cs))
	for i, c := range cs {
		if c == nil {
			continue
		}
		cp := *c
		out[i] = &cp
	}
	return out
}

// basketFilterKey: hanya from/to yang berpengaruh pada kueri keranjang (negara dan tahun diabaikan).
func basketFilterKey(f *model.SalesFilter) string {
	from, to := basketDates(f)
	ts := func(t *time.Time) string {
		if t == nil {
			return "-"
		}
		return t.UTC().Format("2006-01-02")
	}
	return ts(from) + "|" + ts(to)
}

func (c *Cache) BasketPairs(ctx context.Context, f *model.SalesFilter, sort model.BasketSort, minPairOrders, limit int, load func() (*model.BasketSummary, error)) (*model.BasketSummary, error) {
	key := fmt.Sprintf("basket-pairs|%s|%s|%d|%d", basketFilterKey(f), sort, minPairOrders, limit)
	return cacheGet(c, ctx, key, load, cloneBasket)
}

func (c *Cache) ProductCompanions(ctx context.Context, stockCode string, f *model.SalesFilter, limit int, load func() ([]*model.Companion, error)) ([]*model.Companion, error) {
	key := fmt.Sprintf("basket-companions|%q|%s|%d", strings.ToUpper(strings.TrimSpace(stockCode)), basketFilterKey(f), limit)
	return cacheGet(c, ctx, key, load, cloneCompanions)
}
