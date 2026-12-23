#!/usr/bin/env bash
# Independent Quick Tunnel for TLL v2 re-QC dashboard only — does not touch 4173/4183/4185 tunnels.
set -euo pipefail
PORT="${1:-4210}"
LOG_DIR="${EROS_REPO_ROOT:-/devwork/harsha/super_agent}/logs"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/cloudflared-tll-v2-reqc-${PORT}.log"
exec cloudflared tunnel --url "http://127.0.0.1:${PORT}" --no-autoupdate 2>&1 | tee -a "$LOG"