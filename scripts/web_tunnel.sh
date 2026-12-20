#!/usr/bin/env bash
# Dashboard React lewat Cloudflare named tunnel (https://<WEB_TUNNEL_HOSTNAME>), URL tetap.
# Web dibangun dengan VITE_API_URL=/query lalu disajikan `vite preview` di loopback; /query diteruskan ke API BI lokal
# (read-only, role bi_readonly). Hanya dashboard + /query yang terbuka; Postgres, MinIO, Airflow tetap lokal.
# Lindungi hostname-nya dengan Cloudflare Access (lihat docs/mcp.md); tanpa itu siapa pun yang tahu URL bisa membuka
# dashboard selama tunnel hidup. Ctrl-C menghentikan tunnel dan server web.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${WEB_TUNNEL_HOSTNAME:?isi WEB_TUNNEL_HOSTNAME di .env, mis. retail.catetin.ai, lalu make web-tunnel-setup}"
NAME="${WEB_TUNNEL_NAME:-retail-web}"
PORT="${WEB_TUNNEL_PORT:-25174}"
BI_API_PORT="${BI_API_PORT:-28090}"

command -v cloudflared >/dev/null || { echo "cloudflared tidak ditemukan (brew install cloudflared)" >&2; exit 1; }
curl -fsS "http://127.0.0.1:${BI_API_PORT}/healthz" >/dev/null 2>&1 \
  || { echo "API BI tidak menjawab di 127.0.0.1:${BI_API_PORT}; jalankan make local-api (atau make bi-up) dulu" >&2; exit 1; }

LOG_DIR="$(mktemp -d)"
trap 'kill ${WEB_PID:-} ${TUN_PID:-} 2>/dev/null || true; rm -rf "$LOG_DIR"' EXIT INT TERM

echo "build dashboard (VITE_API_URL=/query)..."
(cd "$ROOT/web" && VITE_API_URL=/query pnpm build >"$LOG_DIR/build.log" 2>&1) \
  || { tail -30 "$LOG_DIR/build.log" >&2; exit 1; }

(cd "$ROOT/web" && BI_API_PORT="$BI_API_PORT" exec pnpm exec vite preview --port "$PORT" --strictPort) >"$LOG_DIR/web.log" 2>&1 &
WEB_PID=$!
for _ in $(seq 1 30); do
  curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/" 2>/dev/null && break
  kill -0 "$WEB_PID" 2>/dev/null || { cat "$LOG_DIR/web.log" >&2; exit 1; }
  sleep 1
done
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:${PORT}/query" \
  -H 'content-type: application/json' -d '{"query":"{ __typename }"}' || true)"
[ "$code" = "200" ] || { echo "proxy /query ke API BI gagal (HTTP $code)" >&2; exit 1; }

"$ROOT/scripts/cf_tunnel_run.sh" "$NAME" "$HOST" "http://127.0.0.1:${PORT}" "$LOG_DIR/tunnel.log" "$LOG_DIR/tunnel.pid"
TUN_PID="$(cat "$LOG_DIR/tunnel.pid")"

cat <<MSG

  Dashboard siap: https://${HOST}
  (lokal: http://127.0.0.1:${PORT}; data dari API BI read-only di 127.0.0.1:${BI_API_PORT})

  Ctrl-C untuk menghentikan. Bila hostname belum dilindungi Cloudflare Access, dashboard terbuka untuk
  siapa pun yang tahu URL selama tunnel hidup.

MSG
while kill -0 "$TUN_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; do sleep 2; done
