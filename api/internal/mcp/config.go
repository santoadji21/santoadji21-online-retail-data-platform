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
	for _, o := range strings.Split(str("MCP_ALLOWED_ORIGINS", ""), ",") {
		if o = strings.TrimSpace(o); o != "" {
			c.AllowedOrigins = append(c.AllowedOrigins, o)
		}
	}
	return c, nil
}
