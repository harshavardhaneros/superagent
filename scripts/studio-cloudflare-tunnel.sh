#!/usr/bin/env bash
# Expose local EROS Studio review server via Cloudflare quick tunnel (HTTPS).
set -euo pipefail
PORT="${1:-4173}"
if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Install cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
  exit 1
fi
if ! curl -sf "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then
  echo "No server on http://127.0.0.1:${PORT}/ — start Studio first:"
  echo "  EROS_DEVELOPMENT_MODE=true NANO_BANANA_ALLOW_PAID=true npm run eros -- review --fixture fixtures/the-last-letter/project.json --live --confirm-paid --port ${PORT}"
  exit 1
fi
echo "Tunneling http://127.0.0.1:${PORT} — open the trycloudflare.com URL for /the-last-letter"
exec cloudflared tunnel --url "http://127.0.0.1:${PORT}"