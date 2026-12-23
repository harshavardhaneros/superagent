# Claude Code login — runtime verification

**Date:** 2026-12-17  
**Project:** `/devwork/harsha/super_agent`

## Environment (**RUNTIME**)

| Item | Value |
|------|--------|
| Host | Ubuntu 22.04 GCP VM (`ai-core-team-3`) |
| Cursor | SSH remote to VM; integrated terminal user **`harsha.vardhan`** |
| EROS processes | Same user (`npm run eros review` → `node src/cli/main.ts`) |
| Claude Code binary | `/home/harsha.vardhan/.local/bin/claude` v **2.1.351** |
| Claude config | `/home/harsha.vardhan/.claude` |
| API keys in shell | `EROS_ANTHROPIC_API_KEY` **unset**, `ANTHROPIC_API_KEY` **unset** |

## Existing login (**RUNTIME**)

`claude auth status` on the VM:

- `loggedIn: true`
- `authMethod: claude.ai` (team subscription)
- `configDirectory`: `/home/harsha.vardhan/.claude`
- Expiry present (session valid into 2027-01)

**Conclusion:** Login belongs to **`harsha.vardhan` on this VM**, not to Cursor host credentials. EROS child sessions reuse it when `EROS_CLAUDE_AUTH=login` and `HOME` is inherited.

## EROS child session (**RUNTIME**)

With `EROS_CLAUDE_AUTH=login` and **no** API key:

| Check | Label |
|-------|--------|
| `inspectClaudeAuth()` → `canStartChild: true` | **RUNTIME** |
| `childEnv()` does not set `ANTHROPIC_API_KEY` | **TEST** + **RUNTIME** |
| `spawnSync(claude, ['auth','status'], { env: childEnv })` → `loggedIn: true` | **RUNTIME** |
| Login mode omits `--bare` | **SOURCE** + **RUNTIME** (stream init `apiKeySource: none`) |
| Opus init `resolvedModelId: claude-opus-5-5` | **LIVE** (pilot streams) |

## MCP QC server (**RUNTIME**)

Ephemeral HTTP on `127.0.0.1` per child session (`startEphemeralQcMcpHttp`).

**Tools discovered** (`tools/list` and Claude `system/init`):

| Tool | Label |
|------|--------|
| `get_qc_packet` | **RUNTIME** / **LIVE** |
| `get_qc_picture` | **RUNTIME** / **LIVE** (added for Claude tool-size limits) |
| `add_qc_answers` | **RUNTIME** |
| `record_qc_verdict` | **RUNTIME** / **LIVE** |
| `record_qc_miss` | **RUNTIME** |

## Reviewer agent (**RUNTIME**)

- **Not** a separate installed marketplace package.
- **Staged copy** per session: `prepareQcSessionDir()` copies `plugin/eros/agents/qc-reviewer.md` + `.claude-plugin/plugin.json` into scratch dir; `--plugin-dir` + `--agent eros:qc-reviewer`.
- Model forced to **`claude-opus-5-5`** in staged frontmatter.

## Image delivery (**LIVE**, with caveats)

v2multi ships ~512px JPEG thumbs in one packet. Claude Code inline tool limits required EROS split:

1. `get_qc_packet` — metadata + `pictures[]` indices only (~6 KB).
2. `get_qc_picture` — one **128px** max-edge PNG per index.

**LIVE:** Reviewer invoked all tools; some assets still reported blurred/unrendered thumbs at 128px → semantic answers `not_visible` / `needs_person` (valid server outcome, not a full visual pass).

## Pilot success criteria fix (**SOURCE**)

`runOpusImageQc` now requires `mcp.verdictRecorded()` (MCP `record_qc_verdict` returned `ok: true`), not merely a tool call.

## Default production mode unchanged (**RUNTIME**)

Without `EROS_ALLOW_CLAUDE_CODE_QC=1` + live/`--confirm-paid`, `resolveSemanticReviewerMode` stays **`defer_to_agent`**.