# Claude QC results dashboard — verification

**Date:** 2026-12-17

---

## Port 4173 protection (**RUNTIME**)

| Check | Before | After |
|-------|--------|-------|
| Listener | `127.0.0.1:4173` | Same |
| Process | `node` pid **2524905** | **2524905** (unchanged) |
| Action taken | Read-only `ss` / `lsof` | **No** stop/restart/config change |

---

## Dashboard port (**RUNTIME**)

| Item | Value |
|------|--------|
| Port chosen | **4183** (free at selection) |
| Bound to | `127.0.0.1:4183` |
| URL | **http://127.0.0.1:4183** |
| API | `http://127.0.0.1:4183/api/data` |

Remote access: use SSH tunnel or GCP forwarding to VM host — same port.

---

## Startup / stop

**Start:**

```bash
cd /devwork/harsha/super_agent
node --experimental-strip-types scripts/start-claude-qc-dashboard.ts \
  --port 4183 \
  --batch tll_ak_2026-12-17T10-58-13-965Z_0274da0f
```

Background example:

```bash
nohup node --experimental-strip-types scripts/start-claude-qc-dashboard.ts \
  --port 4183 --batch tll_ak_2026-12-17T10-58-13-965Z_0274da0f \
  >> outputs/claude-qc-dashboard.log 2>&1 &
```

**Stop (dashboard only):**

```bash
kill "$(node -e "console.log(JSON.parse(require('fs').readFileSync('outputs/claude-qc-dashboard.pid','utf8')).pid)")"
```

Do **not** use broad `pkill node` — that risks port 4173.

---

## Implementation (**SOURCE**)

| File | Role |
|------|------|
| `src/review/claude-qc-dashboard-data.ts` | Loads submissions + live batch costs |
| `src/review/claude-qc-dashboard-page.ts` | HTML UI |
| `src/review/claude-qc-dashboard-server.ts` | HTTP server |
| `scripts/start-claude-qc-dashboard.ts` | Entry |
| `scripts/tll-target-assets.ts` | Fixed asset IDs |

---

## Data sources (**LIVE**)

- `outputs/THE_LAST_LETTER/qc-verdict-submissions/qcsub_*.json` where `reviewerMode === claude_code_opus` and hash matches current asset
- `outputs/THE_LAST_LETTER/claude-opus-reqc/<batch>/live/*.json` for per-asset `providerReportedCostUsd`
- Images: full `assets/<id>/image.png` via `/image/...`; face crops via `/crop/...`

No hardcoded verdicts. Refresh: reload page after new submissions.

---

## Verification (**RUNTIME**)

`GET /api/data` summary after targeted run:

- reviewed: **2**
- pass: **0**
- fail: **2**
- needsPerson: **2**
- totalCostUsd: **3.4233**

**TEST:** `tests/unit/claude-qc-dashboard.test.ts`