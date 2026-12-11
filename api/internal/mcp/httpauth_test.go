package mcp

import (
	"bytes"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"capstone/bi-api/internal/mcp/apiclient"
)

const authTestToken = "s3cret-token-0123456789abcdef"

func authTestConfig() Config {
	return Config{Host: "127.0.0.1", Port: 28091, Token: authTestToken, AllowedOrigins: []string{"http://localhost:25173"}}
}

// authTestNext menandai bahwa permintaan sampai ke handler dalam.
func authTestNext(hit *int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hit != nil {
			*hit++
		}
		_, _ = io.Copy(io.Discard, r.Body)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("inner"))
	})
}

// authTestHandler membangun rantai middleware dengan jam beku supaya batas laju deterministik.
func authTestHandler(t *testing.T, cfg Config, hit *int) http.Handler {
	t.Helper()
	frozen := time.Unix(1_700_000_000, 0)
	h, err := httpauthWrap(cfg, authTestNext(hit), func() time.Time { return frozen })
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func authDo(h http.Handler, method, path string, body io.Reader, hdr map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, body)
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func authBearer(tok string) map[string]string {
	return map[string]string{"Authorization": "Bearer " + tok}
}

func authExpect401(t *testing.T, w *httptest.ResponseRecorder, label string) {
	t.Helper()
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("%s: status = %d, ingin 401", label, w.Code)
	}
	if got := w.Header().Get("WWW-Authenticate"); got != "Bearer" {
		t.Fatalf("%s: WWW-Authenticate = %q", label, got)
	}
	if strings.TrimSpace(w.Body.String()) != "Unauthorized" {
		t.Fatalf("%s: body membocorkan alasan: %q", label, w.Body.String())
	}
}

func TestNoTokenConfiguredFailsStart(t *testing.T) {
	cfg := authTestConfig()
	cfg.Token = ""
	if _, err := NewHTTPHandler(cfg, NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil))); err == nil {
		t.Fatal("token kosong harus gagal")
	}
}

func TestWhitespaceTokenFails(t *testing.T) {
	cfg := authTestConfig()
	cfg.Token = " \t \n  "
	if _, err := NewHTTPHandler(cfg, NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil))); err == nil {
		t.Fatal("token spasi saja harus gagal")
	}
}

func TestShortTokenFails(t *testing.T) {
	cfg := authTestConfig()
	cfg.Token = "short-tok-15chr" // 15 karakter
	_, err := NewHTTPHandler(cfg, NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil)))
	if err == nil {
		t.Fatal("token < 16 karakter harus gagal")
	}
	if strings.Contains(err.Error(), cfg.Token) {
		t.Fatalf("pesan galat memuat token: %v", err)
	}
	// Spasi di sekitar tidak dihitung: 15 karakter + spasi tetap ditolak.
	cfg.Token = "  short-tok-15chr  "
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
		t.Fatal("token pendek berspasi harus gagal")
	}
	cfg.Token = "exactly-16-chars"
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err != nil {
		t.Fatalf("16 karakter harus diterima: %v", err)
	}
}

func TestNilServerFails(t *testing.T) {
	if _, err := NewHTTPHandler(authTestConfig(), nil); err == nil {
		t.Fatal("server nil harus gagal")
	}
}

func TestWildcardOriginRejected(t *testing.T) {
	for _, o := range []string{"*", " * "} {
		cfg := authTestConfig()
		cfg.AllowedOrigins = []string{"http://localhost:25173", o}
		if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
			t.Fatalf("origin %q harus ditolak sebagai konfigurasi", o)
		}
	}
}

func TestMissingBearer401(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	authExpect401(t, authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), nil), "tanpa header")
	for _, v := range []string{"Basic " + authTestToken, authTestToken, "Bearer", "Bearer ", "Token " + authTestToken} {
		authExpect401(t, authDo(h, http.MethodPost, "/mcp", nil, map[string]string{"Authorization": v}), v)
	}
	if hit != 0 {
		t.Fatalf("handler dalam terpanggil %d kali", hit)
	}
}

func TestWrongBearer401(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	wrong := strings.Replace(authTestToken, "s", "S", 1)
	authExpect401(t, authDo(h, http.MethodPost, "/mcp", nil, authBearer(wrong)), "token salah")
	if hit != 0 {
		t.Fatal("handler dalam terpanggil")
	}
}

func TestEmptyAndLongerBearer401(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	for _, tok := range []string{"", "x", authTestToken + "x", authTestToken[:len(authTestToken)-1], strings.Repeat("A", 8000)} {
		authExpect401(t, authDo(h, http.MethodPost, "/mcp", nil, authBearer(tok)), "len="+string(rune('0'+len(tok)%10)))
	}
	// Dua header Authorization (satu benar) tetap ditolak.
	r := httptest.NewRequest(http.MethodPost, "/mcp", nil)
	r.Header.Add("Authorization", "Bearer wrong-token-xxxxxxxxxxx")
	r.Header.Add("Authorization", "Bearer "+authTestToken)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	authExpect401(t, w, "dua header")
	if hit != 0 {
		t.Fatal("handler dalam terpanggil")
	}
}

// Skema auth tidak peka huruf besar/kecil (RFC 7235 bagian 2.1); token peka.
func TestAuthHeaderSchemeCaseInsensitive(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	for _, v := range []string{"Bearer " + authTestToken, "bearer " + authTestToken, "BEARER " + authTestToken, "Bearer   " + authTestToken} {
		if w := authDo(h, http.MethodPost, "/mcp", nil, map[string]string{"Authorization": v}); w.Code != http.StatusOK {
			t.Fatalf("%q: status = %d", v, w.Code)
		}
	}
	authExpect401(t, authDo(h, http.MethodPost, "/mcp", nil, authBearer(strings.ToUpper(authTestToken))), "token huruf besar")
}

func TestForeignOrigin403(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	for _, o := range []string{"http://evil.example", "null", "http://localhost:25174", "http://localhost:25173.evil.example", "https://localhost:25173"} {
		hdr := authBearer(authTestToken)
		hdr["Origin"] = o
		if w := authDo(h, http.MethodPost, "/mcp", nil, hdr); w.Code != http.StatusForbidden {
			t.Fatalf("origin %q: status = %d, ingin 403", o, w.Code)
		}
	}
	// Tanpa daftar izin, origin apa pun ditolak.
	cfg := authTestConfig()
	cfg.AllowedOrigins = nil
	h2 := authTestHandler(t, cfg, &hit)
	hdr := authBearer(authTestToken)
	hdr["Origin"] = "http://localhost:25173"
	if w := authDo(h2, http.MethodPost, "/mcp", nil, hdr); w.Code != http.StatusForbidden {
		t.Fatalf("daftar kosong: status = %d", w.Code)
	}
	if hit != 0 {
		t.Fatal("handler dalam terpanggil")
	}
}

func TestNoOriginAllowed(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	if w := authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), authBearer(authTestToken)); w.Code != http.StatusOK || hit != 1 {
		t.Fatalf("status = %d, hit = %d", w.Code, hit)
	}
}

func TestAllowedOriginPasses(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	hdr := authBearer(authTestToken)
	hdr["Origin"] = "http://localhost:25173"
	if w := authDo(h, http.MethodPost, "/mcp", nil, hdr); w.Code != http.StatusOK || hit != 1 {
		t.Fatalf("status = %d, hit = %d", w.Code, hit)
	}
}

func TestOriginCaseAndTrailingSlash(t *testing.T) {
	cfg := authTestConfig()
	cfg.AllowedOrigins = []string{"HTTP://LocalHost:25173/", "https://bi.example.org"}
	hit := 0
	h := authTestHandler(t, cfg, &hit)
	for _, o := range []string{"http://localhost:25173", "http://LOCALHOST:25173/", "https://BI.example.org", "https://bi.example.org/"} {
		hdr := authBearer(authTestToken)
		hdr["Origin"] = o
		if w := authDo(h, http.MethodPost, "/mcp", nil, hdr); w.Code != http.StatusOK {
			t.Fatalf("origin %q: status = %d", o, w.Code)
		}
	}
	hdr := authBearer(authTestToken)
	hdr["Origin"] = "https://bi.example.org//"
	if w := authDo(h, http.MethodPost, "/mcp", nil, hdr); w.Code != http.StatusForbidden {
		t.Fatalf("dua garis miring: status = %d", w.Code)
	}
}

// Origin diperiksa sebelum token: origin asing ditolak 403 bahkan tanpa token.
func TestForeignOriginBeforeAuth(t *testing.T) {
	h := authTestHandler(t, authTestConfig(), nil)
	if w := authDo(h, http.MethodPost, "/mcp", nil, map[string]string{"Origin": "http://evil.example"}); w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}

func TestOtherPath404(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	for _, p := range []string{"/", "/mcp/", "/mcp/x", "/query", "/MCP", "/mcpx"} {
		if w := authDo(h, http.MethodPost, p, nil, authBearer(authTestToken)); w.Code != http.StatusNotFound {
			t.Fatalf("%s: status = %d", p, w.Code)
		}
	}
	if hit != 0 {
		t.Fatal("handler dalam terpanggil")
	}
}

func TestRateLimit429(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit) // jam beku: tidak ada isi ulang
	ok, limited := 0, 0
	for i := 0; i < 60; i++ {
		w := authDo(h, http.MethodPost, "/mcp", nil, authBearer(authTestToken))
		switch w.Code {
		case http.StatusOK:
			ok++
		case http.StatusTooManyRequests:
			limited++
			if w.Header().Get("Retry-After") != "1" {
				t.Fatalf("Retry-After = %q", w.Header().Get("Retry-After"))
			}
		default:
			t.Fatalf("status tak terduga %d", w.Code)
		}
	}
	if ok != 40 || limited != 20 || hit != 40 {
		t.Fatalf("ok=%d limited=%d hit=%d, ingin 40/20/40", ok, limited, hit)
	}
}

// Banjir tanpa token tidak menghabiskan kuota klien sah, karena auth diperiksa lebih dulu.
func TestUnauthenticatedFloodDoesNotStarve(t *testing.T) {
	h := authTestHandler(t, authTestConfig(), nil)
	for i := 0; i < 500; i++ {
		authExpect401(t, authDo(h, http.MethodPost, "/mcp", nil, authBearer("wrong-token-xxxxxxxxxxxx")), "banjir")
	}
	if w := authDo(h, http.MethodPost, "/mcp", nil, authBearer(authTestToken)); w.Code != http.StatusOK {
		t.Fatalf("klien sah: status = %d", w.Code)
	}
}

func TestAuthBucketRefill(t *testing.T) {
	now := time.Unix(0, 0)
	b := newAuthBucket(20, 40, func() time.Time { return now })
	for i := 0; i < 40; i++ {
		if ok, _ := b.allow(); !ok {
			t.Fatalf("burst gagal pada %d", i)
		}
	}
	ok, wait := b.allow()
	if ok || wait <= 0 || wait > 50*time.Millisecond {
		t.Fatalf("ok=%v wait=%v", ok, wait)
	}
	now = now.Add(100 * time.Millisecond) // +2 token
	for i := 0; i < 2; i++ {
		if ok, _ := b.allow(); !ok {
			t.Fatalf("isi ulang gagal pada %d", i)
		}
	}
	if ok, _ := b.allow(); ok {
		t.Fatal("seharusnya habis")
	}
	now = now.Add(time.Hour) // tidak melebihi burst
	n := 0
	for {
		if ok, _ := b.allow(); !ok {
			break
		}
		n++
	}
	if n != 40 {
		t.Fatalf("sesudah lama diam: %d token, ingin 40", n)
	}
	// Jam mundur tidak menambah token.
	now = now.Add(-time.Hour)
	if ok, _ := b.allow(); ok {
		t.Fatal("jam mundur menambah token")
	}
}

func TestBodyTooLarge(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authTestConfig(), &hit)
	big := bytes.Repeat([]byte("a"), 64<<10+1)
	if w := authDo(h, http.MethodPost, "/mcp", bytes.NewReader(big), authBearer(authTestToken)); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("Content-Length diketahui: status = %d", w.Code)
	}
	// Tanpa Content-Length (chunked): tetap 413.
	r := httptest.NewRequest(http.MethodPost, "/mcp", io.MultiReader(bytes.NewReader(big)))
	r.ContentLength = -1
	r.Header.Set("Authorization", "Bearer "+authTestToken)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("chunked: status = %d", w.Code)
	}
	// Tepat 64 KiB lolos.
	if w := authDo(h, http.MethodPost, "/mcp", bytes.NewReader(big[:64<<10]), authBearer(authTestToken)); w.Code != http.StatusOK {
		t.Fatalf("64 KiB: status = %d", w.Code)
	}
	if hit != 1 {
		t.Fatalf("hit = %d, ingin 1", hit)
	}
}

func TestTokenNeverLogged(t *testing.T) {
	var buf bytes.Buffer
	var mu sync.Mutex
	prev, prevFlags := log.Writer(), log.Flags()
	log.SetOutput(authLockedWriter{&buf, &mu})
	t.Cleanup(func() { log.SetOutput(prev); log.SetFlags(prevFlags) })

	h, err := NewHTTPHandler(authTestConfig(), NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	presented := "presented-wrong-token-abcdef"
	for _, tok := range []string{presented, authTestToken[:20]} {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize"}`))
		req.Header.Set("Authorization", "Bearer "+tok)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("status = %d", resp.StatusCode)
		}
		for _, s := range []string{authTestToken, presented, "jsonrpc"} {
			if strings.Contains(string(body), s) {
				t.Fatalf("body memuat %q", s)
			}
		}
	}
	// Galat konfigurasi juga tidak memuat token.
	cfg := authTestConfig()
	cfg.Token = "short-secret-15"
	if _, err := NewHTTPHandler(cfg, NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil))); err != nil {
		log.Print(err)
	}
	mu.Lock()
	out := buf.String()
	mu.Unlock()
	for _, s := range []string{authTestToken, presented, "short-secret-15", "Authorization", "jsonrpc"} {
		if strings.Contains(out, s) {
			t.Fatalf("log memuat %q: %q", s, out)
		}
	}
}

type authLockedWriter struct {
	w  io.Writer
	mu *sync.Mutex
}

func (l authLockedWriter) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.w.Write(p)
}

// Ujung ke ujung: bearer benar mencapai handler Streamable HTTP SDK dan initialize berhasil.
func TestValidBearerReachesMCPHandler(t *testing.T) {
	h, err := NewHTTPHandler(authTestConfig(), NewServer(apiclient.NewClient("http://127.0.0.1:1/query", nil)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	body := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}`
	post := func(auth string) (*http.Response, string) {
		req, _ := http.NewRequest(http.MethodPost, srv.URL+"/mcp", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if auth != "" {
			req.Header.Set("Authorization", auth)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		return resp, string(b)
	}
	resp, got := post("Bearer " + authTestToken)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d body = %q", resp.StatusCode, got)
	}
	if !strings.Contains(got, `"result"`) || !strings.Contains(got, `"protocolVersion"`) || !strings.Contains(got, "retail-bi") {
		t.Fatalf("bukan hasil initialize: %q", got)
	}
	if resp, _ := post(""); resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("tanpa token: status = %d", resp.StatusCode)
	}
}

// authNoneConfig: mode tanpa token di host loopback (satu-satunya kombinasi yang diizinkan).
func authNoneConfig() Config {
	cfg := authTestConfig()
	cfg.Token = ""
	cfg.AuthMode = AuthNone
	return cfg
}

func TestAuthNoneNeedsNoToken(t *testing.T) {
	hit := 0
	h := authTestHandler(t, authNoneConfig(), &hit)
	w := authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), nil)
	if w.Code != http.StatusOK || hit != 1 {
		t.Fatalf("tanpa token di mode none: status = %d, hit = %d; ingin 200 dan 1", w.Code, hit)
	}
	// Header Authorization (benar atau salah) diabaikan, bukan 401.
	w = authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), authBearer("apa-saja"))
	if w.Code != http.StatusOK {
		t.Fatalf("Bearer asal di mode none: status = %d, ingin 200", w.Code)
	}
}

func TestAuthNoneRefusesNonLoopbackHost(t *testing.T) {
	for _, host := range []string{"0.0.0.0", "::", "192.168.1.10", "example.com", "localhost.evil", ""} {
		cfg := authNoneConfig()
		cfg.Host = host
		_, err := httpauthWrap(cfg, authTestNext(nil), time.Now)
		if err == nil {
			t.Fatalf("host %q: mode none harus ditolak", host)
		}
		if !strings.Contains(err.Error(), "MCP_AUTH=none") || strings.Contains(err.Error(), authTestToken) {
			t.Fatalf("host %q: pesan galat tidak jelas atau memuat token: %v", host, err)
		}
	}
}

func TestAuthNoneAllowsLoopbackHosts(t *testing.T) {
	for _, host := range []string{"127.0.0.1", "127.0.0.2", "::1", "[::1]", "localhost", "LOCALHOST"} {
		cfg := authNoneConfig()
		cfg.Host = host
		if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err != nil {
			t.Fatalf("host %q: loopback harus diizinkan: %v", host, err)
		}
	}
}

func TestAuthNoneKeepsOtherProtections(t *testing.T) {
	h := authTestHandler(t, authNoneConfig(), nil)
	// Origin asing tetap ditolak.
	if w := authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), map[string]string{"Origin": "https://evil.example"}); w.Code != http.StatusForbidden {
		t.Fatalf("Origin asing: status = %d, ingin 403", w.Code)
	}
	// Path lain tetap 404.
	if w := authDo(h, http.MethodPost, "/lain", strings.NewReader("{}"), nil); w.Code != http.StatusNotFound {
		t.Fatalf("path lain: status = %d, ingin 404", w.Code)
	}
	// Body terlalu besar tetap 413.
	big := strings.NewReader(strings.Repeat("x", httpauthMaxBody+1))
	if w := authDo(h, http.MethodPost, "/mcp", big, nil); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("body besar: status = %d, ingin 413", w.Code)
	}
}

func TestAuthNoneStillRateLimits(t *testing.T) {
	h := authTestHandler(t, authNoneConfig(), nil)
	ok, limited := 0, 0
	for i := 0; i < httpauthBurst+20; i++ {
		switch w := authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), nil); w.Code {
		case http.StatusOK:
			ok++
		case http.StatusTooManyRequests:
			limited++
		default:
			t.Fatalf("status tak terduga %d", w.Code)
		}
	}
	if ok != httpauthBurst || limited != 20 {
		t.Fatalf("ok = %d, limited = %d; ingin %d dan 20 (jam beku)", ok, limited, httpauthBurst)
	}
}

func TestAuthTokenModeStillRequiresTokenWhenExplicit(t *testing.T) {
	cfg := authTestConfig()
	cfg.Token = ""
	cfg.AuthMode = AuthToken
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
		t.Fatal("mode token tanpa token harus gagal")
	}
	// Nilai kosong sama dengan mode token (aman secara bawaan).
	cfg.AuthMode = ""
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
		t.Fatal("AuthMode kosong harus diperlakukan sebagai token")
	}
}

func TestAuthUnknownModeRejected(t *testing.T) {
	cfg := authTestConfig()
	cfg.AuthMode = "off"
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
		t.Fatal("mode tak dikenal harus gagal")
	}
}

// Mode demo ChatGPT: MCP_AUTH=none + MCP_PATH rahasia. Hanya path rahasia yang dilayani; /mcp dan
// prefiks/sufiks path rahasia mendapat 404 yang sama, tanpa bearer.
func TestSecretPathNoAuthServesOnlyThatPath(t *testing.T) {
	cfg := authTestConfig()
	cfg.AuthMode, cfg.Token = AuthNone, ""
	cfg.Path = "/mcp/0123456789abcdef0123456789abcdef"
	cfg.AllowedOrigins = []string{"https://chatgpt.com"}
	hit := 0
	h := authTestHandler(t, cfg, &hit)
	if w := authDo(h, http.MethodPost, cfg.Path, strings.NewReader("{}"), map[string]string{"Origin": "https://chatgpt.com"}); w.Code != http.StatusOK || hit != 1 {
		t.Fatalf("path rahasia: status %d, hit %d", w.Code, hit)
	}
	for _, p := range []string{"/mcp", "/", "/mcp/0123456789abcdef", cfg.Path + "x", cfg.Path + "/", "/MCP/0123456789ABCDEF0123456789ABCDEF"} {
		w := authDo(h, http.MethodPost, p, strings.NewReader("{}"), nil)
		if w.Code != http.StatusNotFound {
			t.Fatalf("%s: status %d, ingin 404", p, w.Code)
		}
	}
	if hit != 1 {
		t.Fatalf("path lain tidak boleh sampai ke handler: hit %d", hit)
	}
	// Origin lain tetap ditolak walau tanpa auth.
	if w := authDo(h, http.MethodPost, cfg.Path, strings.NewReader("{}"), map[string]string{"Origin": "https://evil.example"}); w.Code != http.StatusForbidden {
		t.Fatalf("origin asing: status %d", w.Code)
	}
}

// Tanpa auth tetap hanya untuk host loopback, juga dengan path rahasia (tunnel berjalan di mesin yang sama).
func TestSecretPathNoAuthStillRequiresLoopback(t *testing.T) {
	cfg := authTestConfig()
	cfg.AuthMode, cfg.Token, cfg.Host = AuthNone, "", "0.0.0.0"
	cfg.Path = "/mcp/0123456789abcdef0123456789abcdef"
	if _, err := httpauthWrap(cfg, authTestNext(nil), time.Now); err == nil {
		t.Fatal("MCP_AUTH=none di host non-loopback harus ditolak")
	}
}

// MCP_ACCESS_LOG: satu baris per permintaan, path rahasia hanya tampil sebagai "mcp"/"lain", Authorization tidak dicatat.
func TestAccessLogNeverLeaksSecretPathOrToken(t *testing.T) {
	var buf bytes.Buffer
	prev := log.Writer()
	log.SetOutput(&buf)
	t.Cleanup(func() { log.SetOutput(prev) })
	cfg := authTestConfig()
	cfg.Path = "/mcp/0123456789abcdef0123456789abcdef"
	cfg.AccessLog = true
	h := authTestHandler(t, cfg, nil)
	authDo(h, http.MethodPost, cfg.Path, strings.NewReader("{}"), map[string]string{
		"Authorization": "Bearer " + authTestToken, "Origin": "http://localhost:25173", "Accept": "application/json, text/event-stream",
	})
	authDo(h, http.MethodPost, "/mcp", strings.NewReader("{}"), map[string]string{"Origin": "https://evil.example\nmcp-akses PALSU"})
	out := buf.String()
	if strings.Contains(out, "0123456789abcdef") || strings.Contains(out, authTestToken) {
		t.Fatalf("log membocorkan path atau token: %s", out)
	}
	if !strings.Contains(out, "mcp-akses POST mcp -> 200") || !strings.Contains(out, "mcp-akses POST lain -> 404") {
		t.Fatalf("baris akses tidak sesuai: %s", out)
	}
	if strings.Count(out, "\n") != 2 || strings.Contains(out, "\nmcp-akses PALSU") {
		t.Fatalf("header bisa menyisipkan baris palsu: %q", out)
	}
}
