package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// startServe menjalankan serveHTTP di 127.0.0.1:0 dan mengembalikan URL, pembatal, dan kanal hasil.
func startServe(t *testing.T, h http.Handler, grace time.Duration) (string, context.CancelFunc, <-chan error) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	done := make(chan error, 1)
	go func() {
		done <- serveHTTP(ctx, &http.Server{Handler: h, ReadHeaderTimeout: 5 * time.Second}, ln, grace)
	}()
	return "http://" + ln.Addr().String(), cancel, done
}

func waitDone(t *testing.T, done <-chan error, max time.Duration) (error, time.Time) {
	t.Helper()
	select {
	case err := <-done:
		return err, time.Now()
	case <-time.After(max):
		t.Fatalf("serveHTTP tidak kembali dalam %s", max)
		return nil, time.Time{}
	}
}

// Permintaan yang sedang berjalan saat sinyal tetap selesai 200, dan serveHTTP baru kembali sesudahnya.
func TestShutdownWaitsForInFlightRequest(t *testing.T) {
	entered := make(chan struct{})
	var finished atomic.Int64
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(entered)
		time.Sleep(300 * time.Millisecond)
		if r.Context().Err() != nil {
			http.Error(w, "dibatalkan", http.StatusServiceUnavailable)
			return
		}
		_, _ = io.WriteString(w, "selesai")
		finished.Store(time.Now().UnixNano())
	})
	url, cancel, done := startServe(t, h, 2*time.Second)

	type res struct {
		code int
		body string
		err  error
	}
	resCh := make(chan res, 1)
	go func() {
		resp, err := http.Post(url+"/mcp", "application/json", strings.NewReader("{}"))
		if err != nil {
			resCh <- res{err: err}
			return
		}
		b, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		resCh <- res{code: resp.StatusCode, body: string(b)}
	}()
	<-entered
	cancel() // seperti SIGTERM di tengah permintaan

	err, returned := waitDone(t, done, 3*time.Second)
	if err != nil {
		t.Fatalf("serveHTTP: %v", err)
	}
	r := <-resCh
	if r.err != nil || r.code != http.StatusOK || r.body != "selesai" {
		t.Fatalf("permintaan terputus: %+v", r)
	}
	f := finished.Load()
	if f == 0 || returned.UnixNano() < f {
		t.Fatalf("serveHTTP kembali sebelum handler selesai (finished=%d returned=%d)", f, returned.UnixNano())
	}
}

// Stream GET yang hidup lama diakhiri saat shutdown dimulai, tidak menahan sampai tenggat.
func TestShutdownEndsLongLivedStream(t *testing.T) {
	entered := make(chan struct{})
	ended := make(chan struct{})
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, ": ping\n\n")
		w.(http.Flusher).Flush()
		close(entered)
		<-r.Context().Done()
		close(ended)
	})
	const grace = 500 * time.Millisecond
	url, cancel, done := startServe(t, h, grace)

	resp, err := http.Get(url + "/mcp")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	<-entered
	start := time.Now()
	cancel()
	err, returned := waitDone(t, done, grace+2*time.Second)
	if err != nil {
		t.Fatalf("serveHTTP: %v", err)
	}
	if el := returned.Sub(start); el > grace {
		t.Fatalf("shutdown tertahan stream %s (tenggat %s)", el, grace)
	}
	select {
	case <-ended:
	default:
		t.Fatal("handler stream belum berakhir")
	}
}

// Permintaan non-GET yang tidak pernah selesai: sesudah tenggat semua diputus, galat dikembalikan, tidak macet.
func TestShutdownGraceExceededForcesClose(t *testing.T) {
	entered := make(chan struct{})
	ctxEnded := make(chan struct{})
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(entered)
		<-r.Context().Done()
		close(ctxEnded)
	})
	const grace = 300 * time.Millisecond
	url, cancel, done := startServe(t, h, grace)
	go func() {
		if resp, err := http.Post(url+"/mcp", "application/json", strings.NewReader("{}")); err == nil {
			resp.Body.Close()
		}
	}()
	<-entered
	start := time.Now()
	cancel()
	err, returned := waitDone(t, done, grace+2*time.Second)
	if err == nil {
		t.Fatal("ingin galat tenggat")
	}
	if el := returned.Sub(start); el < grace || el > grace+time.Second {
		t.Fatalf("kembali setelah %s, ingin sekitar %s", el, grace)
	}
	select {
	case <-ctxEnded:
	case <-time.After(time.Second):
		t.Fatal("konteks permintaan tidak dibatalkan sesudah tenggat")
	}
}

// Tanpa sinyal, server melayani biasa; sesudah shutdown, koneksi baru ditolak.
func TestServeRefusesAfterShutdown(t *testing.T) {
	url, cancel, done := startServe(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}), time.Second)
	resp, err := http.Get(url + "/mcp")
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("sebelum shutdown: %v %v", resp, err)
	}
	resp.Body.Close()
	cancel()
	if err, _ := waitDone(t, done, 2*time.Second); err != nil {
		t.Fatal(err)
	}
	c := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	if _, err := c.Get(url + "/mcp"); err == nil {
		t.Fatal("server masih menerima koneksi sesudah shutdown")
	}
}

func TestIsLoopbackHost(t *testing.T) {
	for h, want := range map[string]bool{
		"127.0.0.1": true, "::1": true, "[::1]": true, "localhost": true, "LocalHost": true, "127.0.0.2": true,
		"0.0.0.0": false, "": false, "::": false, "192.168.1.10": false, "example.com": false, "localhost.evil": false,
	} {
		if got := isLoopbackHost(h); got != want {
			t.Errorf("isLoopbackHost(%q) = %v, ingin %v", h, got, want)
		}
	}
}
