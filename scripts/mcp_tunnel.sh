#!/usr/bin/env bash
# Konektor MCP untuk ChatGPT (developer mode): server MCP tanpa auth di loopback + cloudflared quick tunnel.
# KHUSUS DEMO. Penghalang satu-satunya adalah path rahasia (MCP_PATH, 48 karakter hex acak per sesi kecuali
# MCP_TUNNEL_PATH diisi). Siapa pun yang tahu URL lengkap bisa membaca data agregat selama tunnel hidup.
# Ctrl-C menghentikan tunnel dan server MCP sekaligus.
#
# Syarat: API BI hidup (make bi-up), cloudflared terpasang. Dipanggil lewat `make mcp-tunnel`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MCP_PORT="${MCP_PORT:-28091}"
BI_API_PORT="${BI_API_PORT:-28090}"

command -v cloudflared >/dev/null || { echo "cloudflared tidak ditemukan (brew install cloudflared)" >&2; exit 1; }
curl -fsS "http://127.0.0.1:${BI_API_PORT}/healthz" >/dev/null 2>&1 \
  || { echo "API BI tidak menjawab di 127.0.0.1:${BI_API_PORT}; jalankan make bi-up dulu" >&2; exit 1; }

SECRET_PATH="${MCP_TUNNEL_PATH:-/mcp/$(openssl rand -hex 24)}"
ORIGINS="https://chatgpt.com${MCP_ALLOWED_ORIGINS:+,${MCP_ALLOWED_ORIGINS}}"
LOG_DIR="$(mktemp -d)"
trap 'kill ${MCP_PID:-} ${TUN_PID:-} 2>/dev/null || true; wait 2>/dev/null || true; rm -rf "$LOG_DIR"' EXIT INT TERM

# Server MCP: tetap bind loopback (cloudflared berjalan di mesin yang sama), tanpa token, path rahasia.
(cd "$ROOT/api" && MCP_AUTH=none MCP_HOST=127.0.0.1 MCP_PORT="$MCP_PORT" MCP_PATH="$SECRET_PATH" \
  MCP_ALLOWED_ORIGINS="$ORIGINS" MCP_TOKEN= exec go run ./cmd/mcp --transport http) >"$LOG_DIR/mcp.log" 2>&1 &
MCP_PID=$!
for _ in $(seq 1 60); do
  # Path bawaan harus 404 (server hidup, path rahasia aktif).
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:${MCP_PORT}/mcp" || true)"
  [ "$code" = "404" ] && break
  kill -0 "$MCP_PID" 2>/dev/null || { cat "$LOG_DIR/mcp.log" >&2; exit 1; }
  sleep 1
done

# --http-host-header localhost: proteksi DNS-rebinding go-sdk (Host non-localhost ditolak) tetap aktif.
if [ -n "${MCP_TUNNEL_HOSTNAME:-}" ]; then
  # Named tunnel (make mcp-tunnel-setup): hostname tetap, jadi URL di ChatGPT tidak perlu diisi ulang.
  # Hanya path rahasia yang diteruskan ke MCP; path lain dijawab 404 oleh Cloudflare sebelum sampai ke mesin ini.
  [ -n "${MCP_TUNNEL_PATH:-}" ] || { echo "MCP_TUNNEL_PATH kosong: jalankan make mcp-tunnel-setup" >&2; exit 1; }
  "$ROOT/scripts/cf_tunnel_run.sh" "${MCP_TUNNEL_NAME:-retail-mcp}" "$MCP_TUNNEL_HOSTNAME" \
    "http://127.0.0.1:${MCP_PORT}" "$LOG_DIR/tunnel.log" "$LOG_DIR/tunnel.pid" "^${SECRET_PATH}\$"
  TUN_PID="$(cat "$LOG_DIR/tunnel.pid")"
  PUBLIC="https://${MCP_TUNNEL_HOSTNAME}"
else
  cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:${MCP_PORT}" --http-host-header localhost \
    >"$LOG_DIR/tunnel.log" 2>&1 &
  TUN_PID=$!
  PUBLIC=""
  for _ in $(seq 1 60); do
    PUBLIC="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | head -1 || true)"
    [ -n "$PUBLIC" ] && break
    kill -0 "$TUN_PID" 2>/dev/null || { cat "$LOG_DIR/tunnel.log" >&2; exit 1; }
    sleep 1
  done
  [ -n "$PUBLIC" ] || { echo "URL tunnel tidak muncul dalam 60 detik" >&2; exit 1; }
fi

cat <<EOF

  Konektor MCP untuk ChatGPT siap (TANPA auth, khusus demo).

  URL server MCP : ${PUBLIC}${SECRET_PATH}

  ChatGPT: Settings -> Apps & Connectors -> Advanced -> Developer mode (aktif),
           lalu Create / Add connector: isi URL di atas, Authentication = No authentication.

  URL ini rahasia: jangan ditempel ke chat, issue, atau commit. Ctrl-C untuk menghentikan.
  Dengan MCP_TUNNEL_HOSTNAME + MCP_TUNNEL_PATH di .env, URL ini SAMA tiap sesi (cukup diisi sekali di ChatGPT).

EOF
if [ -n "${MCP_ACCESS_LOG:-}" ]; then
  echo "  Log akses MCP (tanpa path rahasia): $LOG_DIR/mcp.log  (tail -f untuk diagnosis)"
  echo
fi
# Tunnel named dijalankan oleh skrip pembantu (bukan anak shell ini), jadi `wait` tidak bisa dipakai: tunggu sampai
# tunnel atau server MCP berhenti, atau Ctrl-C.
while kill -0 "$TUN_PID" 2>/dev/null && kill -0 "$MCP_PID" 2>/dev/null; do sleep 2; done
