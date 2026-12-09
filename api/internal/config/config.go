// Package config membaca konfigurasi API dari environment. Rahasia hanya dari environment (.env).
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
)

// DBUser tetap: API selalu terhubung sebagai role read-only.
const DBUser = "bi_readonly"

type Config struct {
	DBHost     string
	DBPort     int
	DBName     string
	DBPassword string
	APIHost    string
	APIPort    int
	WebPort    int
}

// Load membaca dari environment proses.
func Load() (Config, error) { return FromLookup(os.LookupEnv) }

// FromLookup memudahkan tes tanpa mengubah environment proses.
func FromLookup(get func(string) (string, bool)) (Config, error) {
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
	c.DBHost = str("POSTGRES_HOST", "127.0.0.1")
	// Default loopback; di container diset 0.0.0.0 (port host tetap hanya dipublikasikan ke 127.0.0.1).
	c.APIHost = str("BI_API_HOST", "127.0.0.1")
	c.DBName = str("POSTGRES_DB", "")
	c.DBPassword = str("BI_DB_PASSWORD", "")
	if c.DBName == "" {
		return c, errors.New("POSTGRES_DB kosong")
	}
	if c.DBPassword == "" {
		return c, errors.New("BI_DB_PASSWORD kosong")
	}
	if c.DBPort, err = port("POSTGRES_PORT", "15432"); err != nil {
		return c, err
	}
	if c.APIPort, err = port("BI_API_PORT", "28090"); err != nil {
		return c, err
	}
	if c.WebPort, err = port("BI_WEB_PORT", "25173"); err != nil {
		return c, err
	}
	return c, nil
}
