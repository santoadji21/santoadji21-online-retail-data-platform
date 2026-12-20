#!/usr/bin/env bash
# Jalankan named tunnel NAME untuk HOSTNAME -> layanan lokal SERVICE (dipanggil mcp_tunnel.sh / web_tunnel.sh).
# Config sementara milik proyek ini (~/.cloudflared/config.yml tidak dipakai). PATH_REGEX opsional: hanya path itu
# yang diteruskan, path lain dijawab 404 oleh Cloudflare. Host header ke layanan lokal = localhost (proteksi
# DNS-rebinding MCP dan pemeriksaan host Vite tetap aktif). Menulis log ke LOG; keluar 0 saat tunnel tersambung,
# PID proses tunnel di berkas PIDFILE.
# Pemakaian: scripts/cf_tunnel_run.sh <name> <hostname> <service-url> <log> <pidfile> [path-regex]
set -euo pipefail

NAME="$1"; HOST="$2"; SERVICE="$3"; LOG="$4"; PIDFILE="$5"; PATH_REGEX="${6:-}"
id="$(cloudflared tunnel list --name "$NAME" --output json 2>/dev/null \
  | python3 -c 'import json,sys; t=json.load(sys.stdin); print(t[0]["id"] if t else "")' || true)"
CRED="$HOME/.cloudflared/${id}.json"
{ [ -n "$id" ] && [ -f "$CRED" ]; } || { echo "tunnel $NAME belum siap: jalankan target setup-nya dulu" >&2; exit 1; }

CONFIG="$(dirname "$LOG")/${NAME}.yml"
{
  echo "tunnel: ${id}"
  echo "credentials-file: ${CRED}"
  echo "no-autoupdate: true"
  echo "ingress:"
  echo "  - hostname: ${HOST}"
  [ -n "$PATH_REGEX" ] && echo "    path: ${PATH_REGEX}"
  echo "    service: ${SERVICE}"
  # Bawaan: Host = localhost (proteksi DNS-rebinding MCP, cek host Vite). KEEP_HOST=1 meneruskan Host asli: konsol MinIO
  # menolak WebSocket bila Origin (hostname publik) tidak sama dengan Host ("Failed to fetch"), dan form login Airflow
  # menolak POST bila Referer tidak sama dengan Host ("The referrer does not match the host").
  if [ "${KEEP_HOST:-}" != "1" ]; then
    echo "    originRequest:"
    echo "      httpHostHeader: localhost"
  fi
  echo "  - service: http_status:404"
} >"$CONFIG"
chmod 600 "$CONFIG"

cloudflared tunnel --config "$CONFIG" run >"$LOG" 2>&1 &
echo $! >"$PIDFILE"
for _ in $(seq 1 60); do
  grep -q "Registered tunnel connection" "$LOG" && exit 0
  kill -0 "$(cat "$PIDFILE")" 2>/dev/null || { cat "$LOG" >&2; exit 1; }
  sleep 1
done
echo "tunnel $NAME tidak tersambung dalam 60 detik" >&2
exit 1
