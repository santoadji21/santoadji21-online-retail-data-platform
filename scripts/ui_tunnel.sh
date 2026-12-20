#!/usr/bin/env bash
# UI admin (Airflow, konsol MinIO) lewat Cloudflare named tunnel dengan hostname tetap. KHUSUS DEMO.
# Tanpa Cloudflare Access: halaman login terbuka untuk siapa pun yang tahu URL selama tunnel hidup, jadi keamanannya
# hanya password UI itu sendiri (Airflow: AIRFLOW_ADMIN_PASSWORD; MinIO: akun MinIO, termasuk root). Ctrl-C menghentikan.
# Pemakaian: scripts/ui_tunnel.sh <nama-tunnel> <hostname> <port-lokal> <label>
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:?nama tunnel}"; HOST="${2:?hostname}"; PORT="${3:?port lokal}"; LABEL="${4:-UI}"

command -v cloudflared >/dev/null || { echo "cloudflared tidak ditemukan (brew install cloudflared)" >&2; exit 1; }
curl -s -o /dev/null --max-time 5 "http://127.0.0.1:${PORT}/" \
  || { echo "$LABEL tidak menjawab di 127.0.0.1:${PORT}; jalankan dulu layanannya" >&2; exit 1; }

LOG_DIR="$(mktemp -d)"
trap 'kill ${TUN_PID:-} 2>/dev/null || true; rm -rf "$LOG_DIR"' EXIT INT TERM
"$ROOT/scripts/cf_tunnel_run.sh" "$NAME" "$HOST" "http://127.0.0.1:${PORT}" "$LOG_DIR/tunnel.log" "$LOG_DIR/tunnel.pid"
TUN_PID="$(cat "$LOG_DIR/tunnel.pid")"

cat <<MSG

  $LABEL siap: https://${HOST}   (lokal: http://127.0.0.1:${PORT})

  TANPA Cloudflare Access: halaman login terbuka untuk publik selama tunnel hidup. Ctrl-C untuk menghentikan.

MSG
while kill -0 "$TUN_PID" 2>/dev/null; do sleep 2; done
