package apiclient

// ToolError adalah galat yang aman ditampilkan ke agen: pesan sudah lokal dan tanpa detail internal
// (URL, stack, token). Dibuat oleh controller agar tugas paralel berbagi tipe yang sama.
type ToolError struct{ Msg string }

func (e *ToolError) Error() string { return e.Msg }
