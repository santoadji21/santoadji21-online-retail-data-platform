// Command mcp menjalankan konektor MCP read-only untuk API BI.
//
//	--transport http  (bawaan) Streamable HTTP di $MCP_HOST:$MCP_PORT, path $MCP_PATH (bawaan /mcp),
//	                  wajib MCP_TOKEN kecuali MCP_AUTH=none (loopback; untuk ChatGPT lewat tunnel + MCP_PATH rahasia).
//	--transport stdio untuk klien lokal; tidak butuh token. Stdout hanya berisi protokol, log ke stderr.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	bimcp "capstone/bi-api/internal/mcp"
	"capstone/bi-api/internal/mcp/apiclient"
)

// shutdownGrace adalah tenggat bagi permintaan yang sedang berjalan saat SIGINT/SIGTERM.
const shutdownGrace = 5 * time.Second

func main() {
	// Paket log menulis ke stderr; dinyatakan eksplisit karena stdout milik protokol pada mode stdio.
	log.SetOutput(os.Stderr)
	transport := flag.String("transport", "http", "transport MCP: http atau stdio")
	flag.Parse()
	if err := run(*transport); err != nil {
		log.Fatalf("konektor MCP berhenti: %v", err)
	}
}

func run(transport string) error {
	cfg, err := bimcp.LoadConfig()
	if err != nil {
		return fmt.Errorf("konfigurasi: %w", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv := bimcp.NewServer(apiclient.NewClient(cfg.APIURL, nil))

	switch transport {
	case "stdio":
		err := srv.Run(ctx, &mcp.StdioTransport{})
		if err != nil && ctx.Err() == nil {
			return err
		}
		return nil
	case "http":
		return runHTTP(ctx, cfg, srv)
	default:
		return fmt.Errorf("--transport harus http atau stdio, bukan %q", transport)
	}
}

func runHTTP(ctx context.Context, cfg bimcp.Config, srv *mcp.Server) error {
	// NewHTTPHandler menolak token kosong/spasi/kurang dari 16 karakter; pesannya tidak memuat token.
	h, err := bimcp.NewHTTPHandler(cfg, srv)
	if err != nil {
		return err
	}
	hs := &http.Server{
		Addr:              net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port)),
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 16,
		// ReadTimeout dan WriteTimeout sengaja tidak dipasang. Streamable HTTP memakai stream SSE
		// yang hidup lama (GET /mcp dan respons POST yang di-stream); WriteTimeout akan memutusnya,
		// dan ReadTimeout membatalkan konteks permintaan saat pembacaan latar koneksi kedaluwarsa.
		// Gantinya: ReadHeaderTimeout di atas, batas body 64 KiB dengan tenggat baca 10 s di
		// middleware, dan SessionTimeout SDK untuk sesi menganggur.
	}
	if !isLoopbackHost(cfg.Host) {
		log.Printf("PERINGATAN: MCP_HOST=%q bukan loopback; konektor terbuka di luar mesin ini. "+
			"Percobaan token yang gagal tidak dibatasi lajunya, dan batas laju berlaku untuk seluruh proses "+
			"(bukan per klien). Gunakan hanya di jaringan tepercaya.", cfg.Host)
	}
	if cfg.AuthMode == bimcp.AuthNone {
		if cfg.SecretPath() {
			log.Printf("MCP_AUTH=none dengan MCP_PATH rahasia: mode demo tunnel (ChatGPT). Siapa pun yang tahu URL lengkapnya " +
				"bisa membaca data agregat; matikan tunnel setelah demo dan ganti MCP_PATH bila URL bocor.")
		} else {
			log.Printf("MCP_AUTH=none: konektor TANPA token, hanya untuk host loopback (%s). Program lain di mesin ini "+
				"dapat memanggilnya; jangan membukanya lewat tunnel tanpa MCP_PATH rahasia.", cfg.Host)
		}
	}
	ln, err := net.Listen("tcp", hs.Addr)
	if err != nil {
		return err
	}
	shown := bimcp.MCPPath
	if cfg.SecretPath() {
		shown = "/<MCP_PATH rahasia>" // path rahasia tidak pernah dicetak
	}
	log.Printf("konektor MCP mendengarkan di http://%s%s", ln.Addr(), shown)
	return serveHTTP(ctx, hs, ln, shutdownGrace)
}

// isLoopbackHost meneruskan ke bimcp.IsLoopbackHost (satu sumber kebenaran, dipakai juga oleh
// pemeriksaan MCP_AUTH=none).
func isLoopbackHost(h string) bool { return bimcp.IsLoopbackHost(h) }

// serveHTTP melayani hs di ln sampai ctx dibatalkan, lalu mematikan server secara bertahap dan
// baru kembali sesudah selesai:
//  1. Shutdown dimulai: listener ditutup, permintaan baru ditolak. Konteks stream GET (SSE
//     server->klien, hidup sampai klien pergi) langsung dibatalkan lewat RegisterOnShutdown,
//     karena Shutdown sendiri tidak membatalkan konteks permintaan dan stream itu akan menahan
//     shutdown sampai tenggat. Permintaan lain (POST, misalnya pemanggilan tool) dibiarkan selesai.
//  2. Bila tenggat grace lewat, konteks dasar semua permintaan dibatalkan, koneksi ditutup paksa,
//     dan galat dikembalikan (proses keluar dengan kode bukan nol).
//
// hs.BaseContext dan hs.Handler dibungkus di sini; ln dimiliki dan ditutup oleh fungsi ini.
func serveHTTP(ctx context.Context, hs *http.Server, ln net.Listener, grace time.Duration) error {
	baseCtx, cancelAll := context.WithCancel(context.Background())
	defer cancelAll()
	streamsCtx, cancelStreams := context.WithCancel(baseCtx)
	defer cancelStreams()

	prevBase := hs.BaseContext
	hs.BaseContext = func(l net.Listener) context.Context {
		if prevBase != nil {
			// Pertahankan nilai konteks milik pemanggil, tetapi ikat pembatalannya ke baseCtx.
			c, cancel := context.WithCancel(prevBase(l))
			context.AfterFunc(baseCtx, cancel)
			return c
		}
		return baseCtx
	}
	inner := hs.Handler
	if inner == nil {
		inner = http.DefaultServeMux
	}
	hs.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			rc, cancel := context.WithCancel(r.Context())
			defer cancel()
			stopAfter := context.AfterFunc(streamsCtx, cancel)
			defer stopAfter()
			r = r.WithContext(rc)
		}
		inner.ServeHTTP(w, r)
	})
	hs.RegisterOnShutdown(cancelStreams)

	errCh := make(chan error, 1)
	go func() { errCh <- hs.Serve(ln) }()

	select {
	case err := <-errCh:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
	}

	sctx, cancel := context.WithTimeout(context.Background(), grace)
	defer cancel()
	shutErr := hs.Shutdown(sctx)
	if shutErr != nil {
		// Tenggat lewat: akhiri semua permintaan yang tersisa dan tutup koneksi.
		cancelAll()
		_ = hs.Close()
		shutErr = fmt.Errorf("shutdown melewati tenggat %s, koneksi ditutup paksa: %w", grace, shutErr)
	}
	if err := <-errCh; err != nil && !errors.Is(err, http.ErrServerClosed) && shutErr == nil {
		return err
	}
	return shutErr
}
