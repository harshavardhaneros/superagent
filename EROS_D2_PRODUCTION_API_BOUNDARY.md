# EROS D2 — Production API boundary

**Date:** 2025-12-18  
**Target:** `apps/production/` (local stand-in for cloud Production API)

## Boundary definition

The **Production API** owns all server-side execution:

| Responsibility | Module area (`apps/production/src/`) |
| --- | --- |
| CLI & orchestration | `cli/`, `workflows/` |
| Image generation | `providers/nano-banana.ts`, `image/` |
| Prompt recipes (server) | `prompts/`, `look/` |
| QC technical + semantic | `qc/` |
| Claude Opus reviewer | `qc/claude-code/`, `qc/reqc-batch.ts` |
| MCP server | `mcp/eros-qc-mcp.ts`, `mcp/ephemeral-qc-mcp-http.ts` |
| Studio / dashboards | `review/` (default studio port **4173** — untouched) |
| Storage (working files) | `storage/fs-store.ts` → `outputs/` |
| Budget / ledger | `cost/` |
| Path resolution | `paths.ts` (`EROS_REPO_ROOT`, `EROS_SERVER_ROOT`) |
| Tools stand-in | `tools/lookdev.ts` |

The **unified plugin** (`plugin/eros/`) owns Claude-facing instructions only: agents, skills, commands, hooks, `.mcp.json` client config. **No** API keys, **no** duplicate MCP implementation.

**External Asset Manager** (permanent GCS-backed storage) is **not** deployed in this environment; persistence is local `outputs/<projectId>/assets/` with lineage metadata. Working vs permanent separation is enforced by workflow policy, not a second service yet.

## Module destination map (former root `src/`)

All former `src/**` modules now live under `apps/production/src/**` with identical relative structure. Shared types: `packages/contracts/`.

```
apps/production/
  package.json          @eros/production-api
  src/
    cli/main.ts         npm run eros
    config.ts
    schemas.ts          → @eros/contracts re-export
    paths.ts
    workflows/
    providers/
    qc/
    mcp/
    review/
    storage/
    cost/
    tools/
    image/
    look/
    prompts/
```

## Secrets isolation

- Nano Banana: `.env` / `NANO_BANANA_API_KEY` — read only in Production API (`config.ts`, `providers/`).
- Claude QC: `EROS_ANTHROPIC_API_KEY` or `EROS_CLAUDE_AUTH=login` — `qc/claude-code/auth.ts`, not in plugin.
- MCP HTTP: `EROS_TOKEN`, `EROS_MCP_URL` — client headers in `plugin/eros/.mcp.json` placeholders only.

## What is not claimed

- Cloud-hosted Production API deployment.
- Postgres production ledger (local JSON ledger remains).
- Asset Manager upload pipeline to GCS.

## Clients

| Client | How it reaches Production API |
| --- | --- |
| `npm run eros` | Direct Node import of `apps/production/src/cli/main.ts` |
| Claude plugin | HTTP MCP per `.mcp.json` (when server running) |
| Opus batch QC | Ephemeral HTTP MCP + scratch `mcp.json` (same `eros-qc-mcp.ts`) |
| Tests | `tests/**` → `../../src/...` via symlink |