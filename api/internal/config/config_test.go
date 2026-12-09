package config

import "testing"

func lookup(m map[string]string) func(string) (string, bool) {
	return func(k string) (string, bool) { v, ok := m[k]; return v, ok }
}

func base() map[string]string {
	return map[string]string{"POSTGRES_DB": "db", "BI_DB_PASSWORD": "x"}
}

func TestAPIHostDefaultsToLoopback(t *testing.T) {
	c, err := FromLookup(lookup(base()))
	if err != nil {
		t.Fatal(err)
	}
	if c.APIHost != "127.0.0.1" {
		t.Fatalf("APIHost = %q, want 127.0.0.1", c.APIHost)
	}
}

func TestAPIHostFromEnv(t *testing.T) {
	m := base()
	m["BI_API_HOST"] = "0.0.0.0"
	c, err := FromLookup(lookup(m))
	if err != nil {
		t.Fatal(err)
	}
	if c.APIHost != "0.0.0.0" {
		t.Fatalf("APIHost = %q, want 0.0.0.0", c.APIHost)
	}
}
