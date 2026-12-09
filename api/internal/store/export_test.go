package store

// ServiceCodePatterns membuka daftar kode layanan produksi untuk tes eksternal (package store_test)
// supaya tes penjaga tidak menyalin daftarnya dan tidak bisa menyimpang.
var ServiceCodePatterns = serviceCodePatterns

// ErrNoRunsForTest membuka galat "belum ada run" untuk tes kode galatnya (DB hidup selalu punya run).
var ErrNoRunsForTest = errNoRuns
