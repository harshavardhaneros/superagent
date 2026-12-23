# EROS D4 — Unified plugin and MCP integration

**Date:** 2025-12-18  
**Plugin:** `plugin/eros/` (single EROS plugin)

## Plugin surface verified

| Item | Location | Notes |
| --- | --- | --- |
| Metadata | `.claude-plugin/plugin.json` | `eros` identity |
| Agents | `agents/` | Includes `eros:qc-reviewer` for Opus MCP QC |
| Skills | `skills/` | Task QC skills reference v2_simple where applicable |
| Commands | `commands/` | Generation/status command docs |
| Hooks | `hooks/` | Present per plugin layout |
| MCP client | `.mcp.json` | HTTP server `eros` → `${EROS_MCP_URL:-http://localhost:8820/mcp}`, `Authorization: Bearer ${EROS_TOKEN}` |

## MCP architecture (one server)

| Client mode | Configuration | Implementation |
| --- | --- | --- |
| Static plugin | `plugin/eros/.mcp.json` | Production API HTTP endpoint |
| Opus batch QC | Per-session scratch `mcp.json` (`qc/claude-code/session-profile.ts`) | `ephemeral-qc-mcp-http.ts` wrapping same tool handlers |
| Tool logic | — | `mcp/eros-qc-mcp.ts` |

**No second MCP server.** Ephemeral HTTP is a transport wrapper, not a duplicate tool schema.

## Secrets

Plugin files contain **only** env placeholders. Keys stay in host `.env` / Claude login, read by Production API auth modules.

## Opus reviewer

- Model policy: `claude-opus-5-5` via `qc/claude-code/opus-model.ts`.
- Reviewer receives QC packets only (target, references, face crops); generation prompts and generator reasoning are excluded by packet construction (`get-qc-packet-for-art.ts`, MCP payload builders).
- Paid inference **not** run during migration verification.

## Production API URL

Operators set:

- `EROS_MCP_URL` — MCP HTTP base (default local `http://localhost:8820/mcp` in `.mcp.json` template).
- `EROS_TOKEN` — bearer token for MCP HTTP.

## Gaps vs full cloud assignment

- MCP HTTP server must be started explicitly in local dev; cloud autoscaling not part of this repo state.
- Plugin portability still requires checkout of repo + running Production API (documented in D5).