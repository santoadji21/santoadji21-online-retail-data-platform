#!/usr/bin/env bash
# Sekali: URL MCP tetap untuk ChatGPT (https://<MCP_TUNNEL_HOSTNAME><MCP_TUNNEL_PATH>) lewat Cloudflare named tunnel.
# Hanya MCP yang dipublikasikan. MCP_TUNNEL_PATH acak (/mcp/<48 hex>) ditambahkan ke .env bila belum ada (tidak dicetak).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${MCP_TUNNEL_HOSTNAME:?isi MCP_TUNNEL_HOSTNAME di .env, mis. mcp-retail.catetin.ai}"
"$ROOT/scripts/cf_tunnel_setup.sh" "${MCP_TUNNEL_NAME:-retail-mcp}" "$HOST"

if ! grep -qE '^MCP_TUNNEL_PATH=.+' "$ROOT/.env"; then
  grep -q '^MCP_TUNNEL_PATH=' "$ROOT/.env" && sed -i '' '/^MCP_TUNNEL_PATH=/d' "$ROOT/.env"
  echo "MCP_TUNNEL_PATH=/mcp/$(openssl rand -hex 24)" >>"$ROOT/.env"
  echo "MCP_TUNNEL_PATH acak ditambahkan ke .env (rahasia; tidak dicetak)"
fi
echo "siap: make mcp-tunnel; URL ChatGPT tetap https://$HOST + MCP_TUNNEL_PATH"
