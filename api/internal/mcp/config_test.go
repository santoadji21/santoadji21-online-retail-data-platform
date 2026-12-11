package mcp

import (
	"reflect"
	"strings"
	"testing"
)

func lookup(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func TestConfigDefaults(t *testing.T) {
	c, err := ConfigFromLookup(lookup(nil))
	if err != nil {
		t.Fatal(err)
	}
	if c.Host != "127.0.0.1" || c.Port != 28091 || c.Token != "" ||
		c.APIURL != "http://127.0.0.1:28090/query" || len(c.AllowedOrigins) != 0 {
		t.Fatalf("default salah: %+v", c)
	}
}

func TestConfigPortInvalid(t *testing.T) {
	for _, v := range []string{"0", "abc"} {
		_, err := ConfigFromLookup(lookup(map[string]string{"MCP_PORT": v}))
		if err == nil || !strings.Contains(err.Error(), "MCP_PORT") {
			t.Fatalf("MCP_PORT=%q: galat = %v", v, err)
		}
	}
}

func TestConfigOrigins(t *testing.T) {
	c, err := ConfigFromLookup(lookup(map[string]string{"MCP_ALLOWED_ORIGINS": "http://a, http://b"}))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(c.AllowedOrigins, []string{"http://a", "http://b"}) {
		t.Fatalf("origins = %v", c.AllowedOrigins)
	}
}

func TestConfigAuthModes(t *testing.T) {
	cases := map[string]string{"": AuthToken, "token": AuthToken, "none": AuthNone, " NONE ": AuthNone, "Token": AuthToken}
	for in, want := range cases {
		c, err := ConfigFromLookup(lookup(map[string]string{"MCP_AUTH": in}))
		if err != nil {
			t.Fatalf("MCP_AUTH=%q: %v", in, err)
		}
		if c.AuthMode != want {
			t.Fatalf("MCP_AUTH=%q: AuthMode = %q, ingin %q", in, c.AuthMode, want)
		}
	}
}

func TestConfigAuthInvalid(t *testing.T) {
	for _, v := range []string{"off", "false", "0", "noauth", "none;token"} {
		_, err := ConfigFromLookup(lookup(map[string]string{"MCP_AUTH": v}))
		if err == nil || !strings.Contains(err.Error(), "MCP_AUTH") {
			t.Fatalf("MCP_AUTH=%q: galat = %v", v, err)
		}
	}
}

const testSecretPath = "/mcp/0123456789abcdef0123456789abcdef"

func TestConfigPathDefaultAndSecret(t *testing.T) {
	c, err := ConfigFromLookup(lookup(nil))
	if err != nil || c.Path != DefaultPath || c.SecretPath() {
		t.Fatalf("bawaan: %+v %v", c, err)
	}
	c, err = ConfigFromLookup(lookup(map[string]string{"MCP_PATH": " " + testSecretPath + " "}))
	if err != nil || c.Path != testSecretPath || !c.SecretPath() {
		t.Fatalf("rahasia: %+v %v", c, err)
	}
}

func TestConfigPathInvalidNeverEchoesValue(t *testing.T) {
	for _, p := range []string{
		"mcp/0123456789abcdef0123456789abcdef",     // tanpa "/" di awal
		"/mcp/short",                               // rahasia terlalu pendek
		"/mcp/0123456789abcdef0123456789abcdef/",   // "/" di akhir
		"/mcp//0123456789abcdef0123456789abcdef",   // "//"
		"/mcp/0123456789abcdef0123456789abcde?x=1", // karakter terlarang
		"/mcp/0123456789abcdef0123456789abcd%2e",   // karakter terlarang
	} {
		_, err := ConfigFromLookup(lookup(map[string]string{"MCP_PATH": p}))
		if err == nil || !strings.Contains(err.Error(), "MCP_PATH") {
			t.Fatalf("%q: galat = %v", p, err)
		}
		if strings.Contains(err.Error(), "0123456789abcdef") || strings.Contains(err.Error(), "short") {
			t.Fatalf("%q: pesan galat membocorkan path: %v", p, err)
		}
	}
}
