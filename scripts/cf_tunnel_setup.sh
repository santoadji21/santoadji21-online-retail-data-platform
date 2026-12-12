#!/usr/bin/env bash
# Sekali per tunnel: buat Cloudflare named tunnel NAME (bila belum ada) dan arahkan DNS HOSTNAME ke tunnel itu.
# Idempotent. Syarat: `cloudflared tunnel login` (cert.pem untuk zona domain HOSTNAME).
# Kredensial tunnel di ~/.cloudflared/<id>.json (tidak di repo); ~/.cloudflared/config.yml tidak dibaca maupun diubah.
# Pemakaian: scripts/cf_tunnel_setup.sh <name> <hostname>
set -euo pipefail

NAME="${1:?nama tunnel}"
HOST="${2:?hostname}"
CERT="${TUNNEL_ORIGIN_CERT:-$HOME/.cloudflared/cert.pem}"

command -v cloudflared >/dev/null || { echo "cloudflared tidak ditemukan (brew install cloudflared)" >&2; exit 1; }
[ -f "$CERT" ] || { echo "belum login Cloudflare: jalankan 'cloudflared tunnel login' dan pilih zona domain $HOST" >&2; exit 1; }
export TUNNEL_ORIGIN_CERT="$CERT"

tunnel_id() {
  cloudflared tunnel list --name "$NAME" --output json 2>/dev/null \
    | python3 -c 'import json,sys; t=json.load(sys.stdin); print(t[0]["id"] if t else "")'
}
id="$(tunnel_id)"
if [ -z "$id" ]; then
  cloudflared tunnel create "$NAME" >/dev/null
  id="$(tunnel_id)"
  echo "tunnel $NAME dibuat"
else
  echo "tunnel $NAME sudah ada"
fi
[ -f "$HOME/.cloudflared/$id.json" ] \
  || { echo "kredensial ~/.cloudflared/$id.json tidak ada (tunnel dibuat di mesin lain?); hapus tunnel $NAME lalu ulangi" >&2; exit 1; }

# --overwrite-dns: aman diulang; hanya menyentuh record HOST ini.
cloudflared tunnel route dns --overwrite-dns "$NAME" "$HOST" >/dev/null
echo "DNS $HOST -> tunnel $NAME"
