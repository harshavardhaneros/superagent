# EROS unified plugin — runtime map

## Assignment target (Harsha PDF §A–B, §C)

```text
┌──────────────────────┐     MCP (HTTP)      ┌─────────────────────────────┐
│  Claude Code         │ ──────────────────► │  Production API (cloud)      │
│  plugin/eros/        │                     │  vendor keys, ledger, queue  │
│  skills, agents,     │                     │  MCP tools: lookdev, prod, QC │
│  commands, hooks,    │                     │  Postgres eros_v2            │
│  .mcp.json (client)  │                     └──────────────┬──────────────┘
└──────────────────────┘                                    │
                                                            │ uploads
                                                            ▼
                                               ┌─────────────────────────────┐
                                               │  Asset Manager (GCS)         │
                                               │  permanent asset references  │
                                               └─────────────────────────────┘

packages/contracts  ◄── shared Zod (plugin skills + API + Studio)
```

Secrets and paid vendor calls exist **only** on Production API. The plugin holds **instructions** and **MCP client configuration** (URL + token placeholders), not implementation.

## Current repository (`super_agent`) — prototype mapping

```text
Claude Code (plugin-dir: plugin/eros)
    |
    +-- plugin/eros/              Claude surface (.mcp.json client, agents, skills, commands, hooks)
    |
    +-- packages/contracts/       @eros/contracts — shared Zod
    |
    +-- apps/production/src/    Production API (local stand-in)
          cli/main.ts             npm run eros
          workflows/              generation orchestration
          providers/              Nano Banana (local .env — dev only)
          qc/                     technical + semantic QC, v2_simple task checklists
          mcp/eros-qc-mcp.ts      unified QC MCP implementation
          review/                 Studio-like UI (default :4173)
          storage/fs-store.ts     EROS_OUTPUT_ROOT / outputs/
          schemas.ts              re-exports @eros/contracts
          paths.ts                EROS_REPO_ROOT / EROS_SERVER_ROOT
    |
    +-- src/ → apps/production/src   compatibility symlink for legacy imports
    fixtures/                       World Bible JSON
```

**MCP today**

| Mode | Wiring |
| --- | --- |
| Plugin install | `plugin/eros/.mcp.json` → `${EROS_MCP_URL}` / `${EROS_TOKEN}` server key `eros` |
| Opus automated QC | `ephemeral-qc-mcp-http.ts` + scratch `mcp.json` (`session-profile.ts`); `--strict-mcp-config`; server key `eros_qc` |
| Implementation | Single `mcp/eros-qc-mcp.ts` (under `apps/production/src/`) |

**Paths (D0/D3):** `paths.ts` — default `serverRoot` is `apps/production/src`; override with `EROS_SERVER_ROOT`.

**Migration reports (2025-12-18):** root `EROS_D1_*` … `EROS_D5_*`, `EROS_REPOSITORY_FINAL_ORGANISATION.md`, `EROS_TLL_25_IMAGE_OPUS_REQC_READINESS.md`.

See [../reports/EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md](../reports/EROS_HARSHA_ASSIGNMENT_ARCHITECTURE_ALIGNMENT.md) for full reconciliation and migration sequencing.

**QC skills** reference implementation paths under `apps/production/src/qc/` (skills are instructions; enforcement code lives in Production API).

**Verified image workflow (audit 2026-12-18):** [EROS_IMAGE_WORKFLOW_VERIFIED.md](./EROS_IMAGE_WORKFLOW_VERIFIED.md) and `docs/reports/EROS_FULL_*`.