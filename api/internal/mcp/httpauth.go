package mcp

import (
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	// MCPPath adalah path bawaan (Config.Path kosong); path lain 404. Lihat juga MCP_PATH.
	MCPPath = DefaultPath
	// httpauthMaxBody membatasi body permintaan (64 KiB); lebih dari itu 413.
	httpauthMaxBody = 64 << 10
	// httpauthMinTokenLen adalah panjang minimum MCP_TOKEN (karakter, sesudah trim).
	httpauthMinTokenLen = 16
	// httpauthRate dan httpauthBurst: token bucket per proses, 20 req/s, burst 40.
	httpauthRate  = 20
	httpauthBurst = 40
	// httpauthBodyReadTimeout membatasi lama membaca body (pengganti ReadTimeout server,
	// yang tidak dipasang karena akan memutus stream SSE; lihat cmd/mcp/main.go).
	httpauthBodyReadTimeout = 10 * time.Second
)

// NewHTTPHandler membungkus server MCP dengan transport Streamable HTTP dan lapisan keamanan.
// Galat bila token kosong/terlalu pendek, server nil, atau AllowedOrigins memuat "*".
// Pesan galat tidak pernah memuat nilai token.
func NewHTTPHandler(cfg Config, srv *mcp.Server) (http.Handler, error) {
	if srv == nil {
		return nil, errors.New("server MCP nil")
	}
	inner := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return srv }, &mcp.StreamableHTTPOptions{
		// Pertahanan berlapis: middleware sudah membatasi body, SDK juga membatasi.
		MaxRequestBodyBytes: httpauthMaxBody,
		// Stateless: tiap permintaan berdiri sendiri, tanpa Mcp-Session-Id. Wajib untuk protokol MCP 2026-07-28
		// (SEP-2575/2567) yang dipakai ChatGPT: go-sdk hanya melayani versi itu di mode stateless, dan server
		// stateful menolaknya (ChatGPT lalu gagal "couldn't complete MCP setup"). Aman bagi 25 tool kita: semuanya
		// read-only, tanpa state antar panggilan dan tanpa permintaan server->klien. Klien lama (2024-11-05 s/d
		// 2025-11-25, mis. Claude Code) tetap bisa: initialize lalu panggilan tool tanpa sesi.
		Stateless: true,
		// Logger nil: SDK tidak menulis log (tidak ada risiko body/header tercetak).
	})
	return httpauthWrap(cfg, inner, time.Now)
}

// httpauthWrap memvalidasi konfigurasi lalu menyusun rantai middleware di depan next.
// now disuntikkan supaya batas laju dapat diuji tanpa jam nyata.
//
// Urutan: path -> batas body -> Origin -> bearer -> batas laju -> next.
// Bearer diperiksa SEBELUM batas laju: permintaan tanpa token yang sah ditolak murah (hash +
// perbandingan) tanpa memakai kuota, sehingga banjir tanpa token tidak bisa membuat klien sah
// kena 429. Menebak token tidak praktis (minimal 16 karakter, perbandingan waktu konstan), jadi
// tidak membatasi laju permintaan 401 dianggap risiko yang dapat diterima untuk server lokal.
func httpauthWrap(cfg Config, next http.Handler, now func() time.Time) (http.Handler, error) {
	noAuth := false
	switch strings.ToLower(strings.TrimSpace(cfg.AuthMode)) {
	case "", AuthToken:
	case AuthNone:
		// Tanpa token hanya masuk akal bila server tidak bisa dijangkau dari luar mesin ini.
		if !IsLoopbackHost(cfg.Host) {
			return nil, fmt.Errorf("MCP_AUTH=none hanya boleh dengan MCP_HOST loopback (127.0.0.1, ::1, localhost); host %q bukan loopback", cfg.Host)
		}
		noAuth = true
	default:
		return nil, fmt.Errorf("MCP_AUTH harus %q atau %q", AuthToken, AuthNone)
	}
	token := strings.TrimSpace(cfg.Token)
	if !noAuth {
		if token == "" {
			return nil, errors.New("MCP_TOKEN kosong: mode HTTP menolak start tanpa token (isi MCP_TOKEN di .env, atau MCP_AUTH=none untuk loopback)")
		}
		if utf8.RuneCountInString(token) < httpauthMinTokenLen {
			return nil, fmt.Errorf("MCP_TOKEN terlalu pendek: minimal %d karakter", httpauthMinTokenLen)
		}
	}
	allowed := make(map[string]struct{}, len(cfg.AllowedOrigins))
	for _, o := range cfg.AllowedOrigins {
		n := httpauthNormOrigin(o)
		if n == "*" {
			return nil, errors.New(`MCP_ALLOWED_ORIGINS tidak boleh memuat "*": server ini tidak pernah terbuka untuk semua origin`)
		}
		if n != "" {
			allowed[n] = struct{}{}
		}
	}
	want := sha256.Sum256([]byte(token))
	bucket := newAuthBucket(httpauthRate, httpauthBurst, now)

	h := next
	h = httpauthRateLimit(bucket, h)
	if !noAuth {
		h = httpauthBearer(want, h)
	}
	h = httpauthOrigin(allowed, h)
	h = httpauthBodyLimit(h)
	path := cfg.Path
	if path == "" {
		path = MCPPath
	}
	h = httpauthPath(path, h)
	if cfg.AccessLog {
		h = httpauthAccessLog(path, h)
	}
	return h, nil
}

// httpauthAccessLog mencatat satu baris per permintaan sesudah selesai. Path hanya dicatat sebagai "mcp" (cocok
// dengan path yang dilayani) atau "lain", supaya path rahasia tidak pernah masuk log; header Authorization dan body
// tidak dicatat. Nilai header dipotong dan dikutip agar log tidak bisa disisipi baris palsu.
func httpauthAccessLog(path string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		start := time.Now()
		next.ServeHTTP(rec, r)
		target := "lain"
		if r.URL.Path == path {
			target = "mcp"
		}
		q := func(v string) string {
			if len(v) > 120 {
				v = v[:120]
			}
			return strconv.Quote(v)
		}
		log.Printf("mcp-akses %s %s -> %d (%s) origin=%s accept=%s protokol=%s sesi=%t ua=%s",
			r.Method, target, rec.status, time.Since(start).Round(time.Millisecond), q(r.Header.Get("Origin")),
			q(r.Header.Get("Accept")), q(r.Header.Get("Mcp-Protocol-Version")), r.Header.Get("Mcp-Session-Id") != "",
			q(r.UserAgent()))
	})
}

// statusRecorder menyimpan kode status; Flush dan Unwrap diteruskan agar stream SSE tetap berjalan.
type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (s *statusRecorder) WriteHeader(code int) {
	if !s.wroteHeader {
		s.status, s.wroteHeader = code, true
	}
	s.ResponseWriter.WriteHeader(code)
}

func (s *statusRecorder) Flush() {
	if f, ok := s.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (s *statusRecorder) Unwrap() http.ResponseWriter { return s.ResponseWriter }

// httpauthPath hanya meneruskan path yang persis sama; selain itu 404 yang sama, sehingga path
// rahasia (MCP_PATH) tidak bisa ditebak dari perbedaan respons.
func httpauthPath(path string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != path {
			http.NotFound(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// httpauthBodyLimit membaca body sampai 64 KiB ke memori. Membaca di sini (bukan menyerahkan
// MaxBytesReader ke handler dalam) menjamin status 413 benar-benar terkirim, termasuk untuk
// body chunked tanpa Content-Length.
func httpauthBodyLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.ContentLength > httpauthMaxBody {
			httpauthTooLarge(w)
			return
		}
		if r.Body == nil || r.Body == http.NoBody {
			next.ServeHTTP(w, r)
			return
		}
		rc := http.NewResponseController(w)
		_ = rc.SetReadDeadline(time.Now().Add(httpauthBodyReadTimeout)) // ErrNotSupported pada recorder: abaikan
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, httpauthMaxBody))
		_ = rc.SetReadDeadline(time.Time{})
		if err != nil {
			var mbe *http.MaxBytesError
			if errors.As(err, &mbe) {
				httpauthTooLarge(w)
				return
			}
			http.Error(w, http.StatusText(http.StatusBadRequest), http.StatusBadRequest)
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(b))
		r.ContentLength = int64(len(b))
		next.ServeHTTP(w, r)
	})
}

func httpauthTooLarge(w http.ResponseWriter) {
	w.Header().Set("Connection", "close")
	http.Error(w, http.StatusText(http.StatusRequestEntityTooLarge), http.StatusRequestEntityTooLarge)
}

// IsLoopbackHost: "localhost" atau alamat IP loopback (127.0.0.0/8, ::1; tanda kurung IPv6 boleh).
// Host kosong berarti semua antarmuka, jadi bukan loopback. "localhost" dipercaya menurut namanya,
// bukan hasil resolusi.
func IsLoopbackHost(h string) bool {
	if strings.EqualFold(h, "localhost") {
		return true
	}
	ip := net.ParseIP(strings.Trim(h, "[]"))
	return ip != nil && ip.IsLoopback()
}

// httpauthNormOrigin: huruf kecil, tanpa spasi tepi, tanpa satu garis miring akhir.
func httpauthNormOrigin(o string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(o)), "/")
}

// httpauthOrigin menolak (403) permintaan yang membawa Origin di luar daftar izin. Tanpa header
// Origin diizinkan: klien non-browser (Claude Code, curl) tidak mengirimnya, dan bearer tetap wajib.
func httpauthOrigin(allowed map[string]struct{}, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if vals, present := r.Header["Origin"]; present {
			if len(vals) != 1 {
				http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
				return
			}
			if _, ok := allowed[httpauthNormOrigin(vals[0])]; !ok {
				http.Error(w, http.StatusText(http.StatusForbidden), http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// httpauthBearer memeriksa "Authorization: Bearer <token>". Skema tidak peka huruf besar/kecil
// (RFC 7235 bagian 2.1), token peka. Kedua sisi di-hash SHA-256 lebih dulu supaya
// ConstantTimeCompare selalu membandingkan 32 byte dan panjang token tidak bocor lewat waktu.
// Semua kegagalan menjawab 401 yang sama tanpa alasan; tidak ada yang dicatat ke log.
func httpauthBearer(want [sha256.Size]byte, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		vals := r.Header.Values("Authorization")
		ok := false
		if len(vals) == 1 {
			scheme, rest, found := strings.Cut(vals[0], " ")
			got := strings.Trim(rest, " \t")
			if found && strings.EqualFold(scheme, "Bearer") && got != "" {
				h := sha256.Sum256([]byte(got))
				ok = subtle.ConstantTimeCompare(h[:], want[:]) == 1
			}
		}
		if !ok {
			w.Header().Set("WWW-Authenticate", "Bearer")
			http.Error(w, http.StatusText(http.StatusUnauthorized), http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func httpauthRateLimit(b *authBucket, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ok, wait := b.allow(); !ok {
			secs := int(math.Ceil(wait.Seconds()))
			if secs < 1 {
				secs = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(secs))
			http.Error(w, http.StatusText(http.StatusTooManyRequests), http.StatusTooManyRequests)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// authBucket adalah token bucket sederhana per proses (tanpa dependensi pihak ketiga).
type authBucket struct {
	mu     sync.Mutex
	rate   float64 // token per detik
	burst  float64
	tokens float64
	last   time.Time
	now    func() time.Time
}

func newAuthBucket(rate, burst int, now func() time.Time) *authBucket {
	return &authBucket{rate: float64(rate), burst: float64(burst), tokens: float64(burst), last: now(), now: now}
}

// allow mengambil satu token. Bila habis, mengembalikan perkiraan waktu tunggu sampai token berikutnya.
func (b *authBucket) allow() (bool, time.Duration) {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := b.now()
	if el := t.Sub(b.last); el > 0 { // jam mundur tidak menambah token
		b.tokens = math.Min(b.burst, b.tokens+el.Seconds()*b.rate)
		b.last = t
	}
	if b.tokens >= 1 {
		b.tokens--
		return true, 0
	}
	return false, time.Duration((1 - b.tokens) / b.rate * float64(time.Second))
}
