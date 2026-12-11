package mcp

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

// Mode autentikasi HTTP. Bawaan AuthToken (aman secara default); AuthNone hanya untuk loopback.
const (
	AuthToken = "token"
	AuthNone  = "none"
)

// DefaultPath adalah path MCP bawaan. MCP_PATH lain dianggap rahasia (minimal MinSecretPathLen
// karakter acak sesudah "/"): dipakai saat konektor dibuka lewat tunnel tanpa auth untuk ChatGPT,
// sehingga path itulah satu-satunya penghalang dan tidak pernah ditulis ke log.
const (
	DefaultPath      = "/mcp"
	MinSecretPathLen = 32
)

// Config adalah konfigurasi konektor MCP. Rahasia (Token) hanya dari environment.
type Config struct {
	Host  string
	Port  int
	Token string
	// AuthMode: AuthToken (bawaan; wajib bearer) atau AuthNone (tanpa token, hanya host loopback).
	// String kosong diperlakukan sebagai AuthToken oleh lapisan HTTP.
	AuthMode       string
	APIURL         string
	AllowedOrigins []string
	// AccessLog (MCP_ACCESS_LOG=1): catat tiap permintaan HTTP (metode, status, path cocok atau tidak, Origin, Accept,
	// versi protokol, User-Agent) ke stderr untuk diagnosis klien seperti ChatGPT. Tidak pernah mencatat path, header
	// Authorization, maupun body.
	AccessLog bool
	// Path adalah satu-satunya path HTTP yang dilayani (bawaan DefaultPath); path lain 404.
	Path string
}

// SecretPath: true bila Path bukan path bawaan (berarti rahasia, tidak boleh dicetak).
func (c Config) SecretPath() bool { return c.Path != "" && c.Path != DefaultPath }

// validPath: diawali "/", hanya huruf, angka, "/", "-", "_"; tanpa "//" dan tanpa "/" di akhir.
// Path non-bawaan wajib punya minimal MinSecretPathLen karakter sesudah garis miring pertama.
func validPath(p string) error {
	if p == DefaultPath {
		return nil
	}
	if !strings.HasPrefix(p, "/") || strings.HasSuffix(p, "/") || strings.Contains(p, "//") || len(p) > 256 {
		return fmt.Errorf("MCP_PATH harus diawali \"/\", tanpa \"//\" dan tanpa \"/\" di akhir")
	}
	for _, r := range p {
		ok := r == '/' || r == '-' || r == '_' || (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
		if !ok {
			return fmt.Errorf("MCP_PATH hanya boleh berisi huruf, angka, \"/\", \"-\", dan \"_\"")
		}
	}
	if len(p)-1 < MinSecretPathLen {
		return fmt.Errorf("MCP_PATH selain %s dianggap rahasia dan harus minimal %d karakter sesudah \"/\"", DefaultPath, MinSecretPathLen)
	}
	return nil
}

// LoadConfig membaca dari environment proses.
func LoadConfig() (Config, error) { return ConfigFromLookup(os.LookupEnv) }

// ConfigFromLookup memudahkan tes tanpa mengubah environment proses.
// Token tidak divalidasi di sini; hanya mode HTTP yang mewajibkannya.
func ConfigFromLookup(get func(string) (string, bool)) (Config, error) {
	str := func(k, def string) string {
		if v, ok := get(k); ok && v != "" {
			return v
		}
		return def
	}
	port := func(k, def string) (int, error) {
		n, err := strconv.Atoi(str(k, def))
		if err != nil || n < 1 || n > 65535 {
			return 0, fmt.Errorf("%s harus berupa port 1-65535", k)
		}
		return n, nil
	}
	var c Config
	var err error
	c.Host = str("MCP_HOST", "127.0.0.1")
	if c.Port, err = port("MCP_PORT", "28091"); err != nil {
		return c, err
	}
	c.Token = str("MCP_TOKEN", "")
	switch mode := strings.ToLower(strings.TrimSpace(str("MCP_AUTH", AuthToken))); mode {
	case AuthToken, AuthNone:
		c.AuthMode = mode
	default:
		return c, fmt.Errorf("MCP_AUTH harus %q atau %q", AuthToken, AuthNone)
	}
	biPort, err := port("BI_API_PORT", "28090")
	if err != nil {
		return c, err
	}
	c.APIURL = str("MCP_API_URL", fmt.Sprintf("http://127.0.0.1:%d/query", biPort))
	c.Path = strings.TrimSpace(str("MCP_PATH", DefaultPath))
	if err := validPath(c.Path); err != nil {
		return c, err // pesan tidak memuat nilai path (bisa rahasia)
	}
	for _, o := range strings.Split(str("MCP_ALLOWED_ORIGINS", ""), ",") {
		if o = strings.TrimSpace(o); o != "" {
			c.AllowedOrigins = append(c.AllowedOrigins, o)
		}
	}
	switch strings.ToLower(strings.TrimSpace(str("MCP_ACCESS_LOG", ""))) {
	case "1", "true", "yes":
		c.AccessLog = true
	}
	return c, nil
}
