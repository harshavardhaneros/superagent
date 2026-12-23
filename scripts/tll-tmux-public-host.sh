#!/usr/bin/env bash
# Persistent public host: Studio (4173) + gallery gateway (4185) + Cloudflare quick tunnel → 4185
# Run inside tmux so SSH disconnect does not kill processes.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SESSION="${TLL_TMUX_SESSION:-tll-public}"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"

stop_pattern() {
  local pattern="$1"
  pkill -f "$pattern" 2>/dev/null || true
}

echo "Stopping prior TLL public host processes (if any)..."
stop_pattern "cloudflared tunnel --url http://127.0.0.1:4185"
stop_pattern "cloudflared tunnel --url http://127.0.0.1:4173"
stop_pattern "scripts/tll-cloudflare-gateway.ts"
stop_pattern "src/cli/main.ts review --fixture fixtures/the-last-letter/project.json --port 4173"
sleep 2

if tmux has-session -t "$SESSION" 2>/dev/null; then
  echo "Killing existing tmux session: $SESSION"
  tmux kill-session -t "$SESSION"
fi

STUDIO_CMD="cd '$ROOT' && node --experimental-strip-types src/cli/main.ts review --fixture fixtures/the-last-letter/project.json --port 4173 2>&1 | tee -a '$LOG_DIR/tll-studio-4173.log'"
GATEWAY_CMD="cd '$ROOT' && node --experimental-strip-types scripts/tll-cloudflare-gateway.ts 2>&1 | tee -a '$LOG_DIR/tll-gateway-4185.log'"
TUNNEL_CMD="cd '$ROOT' && cloudflared tunnel --url http://127.0.0.1:4185 --no-autoupdate 2>&1 | tee -a '$LOG_DIR/cloudflared-4185.log'"

tmux new-session -d -s "$SESSION" -n studio bash -lc "$STUDIO_CMD"
tmux new-window -t "$SESSION" -n gateway bash -lc "$GATEWAY_CMD"
tmux new-window -t "$SESSION" -n tunnel bash -lc "$TUNNEL_CMD"

echo "Waiting for local services..."
for i in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:4173/the-last-letter" >/dev/null && curl -sf "http://127.0.0.1:4185/" >/dev/null; then
    break
  fi
  sleep 1
done

echo "Waiting for Cloudflare tunnel URL..."
PUBLIC_URL=""
for i in $(seq 1 45); do
  PUBLIC_URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/cloudflared-4185.log" 2>/dev/null | tail -1 || true)"
  if [[ -n "$PUBLIC_URL" ]]; then
  if curl -sf -m 20 "${PUBLIC_URL}/" >/dev/null 2>&1; then break; fi
  fi
  sleep 1
done

if [[ -z "$PUBLIC_URL" ]]; then
  PUBLIC_URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/cloudflared-4185.log" | tail -1 || echo "(pending — see logs/cloudflared-4185.log)")"
fi

cat > "$LOG_DIR/TLL_PUBLIC_URL.txt" <<EOF
tmux session: $SESSION  (attach: tmux attach -t $SESSION)
Studio local:   http://127.0.0.1:4173/the-last-letter
Gallery local:  http://127.0.0.1:4185/
Public studio:  ${PUBLIC_URL}/the-last-letter
Public gallery: ${PUBLIC_URL}/
Updated: $(date -u +"%Y-%m-%dT%H:%M:%SZ")
EOF

cp "$LOG_DIR/TLL_PUBLIC_URL.txt" "$ROOT/dist/tll-qc-gallery/CLOUDFLARE_URL.txt" 2>/dev/null || true

echo ""
echo "=== TLL public host (tmux) ==="
cat "$LOG_DIR/TLL_PUBLIC_URL.txt"
echo ""
echo "Windows: studio | gateway | tunnel"
tmux list-windows -t "$SESSION"