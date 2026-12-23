# EROS developer scripts

Scripts are grouped under subdirectories. **Legacy paths** at `scripts/<name>.ts` remain as thin wrappers (`_dispatch.ts` or re-exports) so older docs and commands keep working.

## Directories

| Directory | Purpose |
| --- | --- |
| `scripts/batch/` | Re-QC batch prepare & execute, TLL dry-run manifest (`npm run reqc:dry`) |
| `scripts/qc/` | QC pilots, independent re-eval, Aarav one-offs |
| `scripts/gallery/` | Static gallery export for Cloudflare |
| `scripts/dev/` | Dashboard (:4183), studio browser helpers, target asset lists |
| `scripts/validate/` | Paid/repair preflight checks |
| `scripts/migration/` | Reserved for future path migration helpers |

Shell helpers stay at `scripts/*.sh` (tmux, tunnel).

## Gallery and public hosting

| Script | Purpose |
| --- | --- |
| `gallery/export-tll-qc-gallery-cloudflare.ts` | Static QC gallery → `dist/tll-qc-gallery/` |
| `gallery/export-claude-qc-cloudflare.ts` | Claude QC dashboard static export |
| `dev/tll-cloudflare-gateway.ts` | Port 4185: gallery static + proxy to Studio 4173 |
| `tll-tmux-public-host.sh` | tmux: studio + gateway + cloudflared |
| `studio-cloudflare-tunnel.sh` | Quick tunnel to review port |

## Claude Opus QC and batches

| Script | Purpose |
| --- | --- |
| `batch/tll-v2-simple-reqc-dry-run-prepare.ts` | **New** TLL 25-image v2_simple dry-run manifest (no Opus) |
| `claude-opus-reqc-execute.ts` → `batch/` | Batch Opus re-QC driver |
| `batch/tll-full-reqc-prepare.ts` | TLL batch manifest prep |
| `tll-arjun-kavya-reqc.ts` → `batch/` | Targeted character re-QC |
| `batch/tll-reqc-arjun-kavya-continue.ts` | Continue authorized re-QC |
| `batch/tll-vision-smoke-and-reqc.ts` | Vision smoke + re-QC |
| `eros-existing-image-reqc-batch.ts` → `batch/` | Multi-project batch |
| `start-claude-qc-dashboard.ts` → `dev/` | Dashboard on 4183 (do not disrupt in prod) |

## Independent / legacy QC evaluation

Under `scripts/qc/` — `independent-qc-reeval.ts`, pilots, expression re-eval, Aarav tools.

## THE LAST LETTER studio / browser

Under `scripts/dev/` and `scripts/validate/the-last-letter-paid-preflight.ts`.  
`tll-target-assets.ts` at repo root re-exports `dev/tll-target-assets.ts`.

## Run

```bash
node --experimental-strip-types scripts/batch/tll-v2-simple-reqc-dry-run-prepare.ts
# or
npm run reqc:dry
```

Imports use `../../src/...` (symlink to `apps/production/src`).