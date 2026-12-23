# EROS QC vs Claude plugin architecture — gap analysis

**Date:** 2026-12-17

---

## Executive classification

What EROS has today for **semantic Opus QC** is **D — a combination**, not a single installable Claude Code plugin product:

| Piece | What it is | Plugin? |
|-------|------------|---------|
| **A** | `plugin/eros/` tree with valid `plugin.json`, agents, skills, commands | **Partial plugin directory** — **not installed** on VM (**RUNTIME**) |
| **B** | `qc-reviewer` agent markdown + staging in `prepareQcSessionDir` | **Agent definition** loaded via **`--plugin-dir` scratch copy** (**SOURCE**) |
| **C** | Ephemeral `eros_qc` HTTP MCP in `src/mcp/` | **Application MCP server**, wired by **`--mcp-config`**, not plugin `.mcp.json` (**SOURCE**) |
| **D** | `runOpusImageQc` child-session harness | **v2multi-style E2E profile**, not marketplace install (**SOURCE**) |

**Do not call the current QC path “an installed Claude Code plugin.”** It is **programmatic Claude Code orchestration** with a **minimal staged plugin slice**.

---

## Comparison matrix

| Capability | Official plugin pattern | v2multi QC | EROS QC today | Gap |
|------------|-------------------------|------------|---------------|-----|
| `plugin.json` manifest | Required for identity | Yes (`plugins/eros`) | Yes (`plugin/eros`) — image module | **Match** (manifest) |
| Marketplace | `.claude-plugin/marketplace.json` | Yes (`plugin/`) | **No** marketplace in repo | **Missing** for distrib |
| Plugin MCP in `.mcp.json` | Bundled with plugin | Yes → production API | **No** in EROS `plugin/eros` | **Gap** |
| MCP tool prefix | `mcp__<server>__*` | `mcp__plugin_eros_eros__*` | `mcp__eros_qc__*` (ephemeral) | **Different server key** |
| QC tools count | N/A | 4 production QC tools | **5** (`get_qc_picture` added) | **EROS adaptation** |
| Install scope | user/project/local | Dev: staged copy | N/A (app-spawned) | **Not install-based** |
| `/eros:qc` command | Plugin command | `commands/qc.md` | **No** `qc.md` in EROS plugin | **Gap** |
| Hooks | Optional | `qc-reminder.js` | **None** in EROS plugin | Optional |
| Child session | Plugin + strict MCP | `child-session.ts` | `session-profile.ts` | **Equivalent pattern** |
| Auth | User login or API key | E2E env | `EROS_CLAUDE_AUTH=login` | **Match intent** |
| Opus model | Agent frontmatter | `fable` in v2multi agent | `claude-opus-5-5` | **Intentional** |
| Verdict path | MCP `record_qc_verdict` | DB `qc_reviews` | File submissions + optional `qc.json` | **Equivalent role** |

---

## EROS repository audit (**SOURCE**)

### Plugin-shaped content (`plugin/eros/`)

- **`.claude-plugin/plugin.json`** — name `eros`, v0.3.0-image (**RUNTIME** `validate` lists 11 skills, 8 commands, 10 agents including `qc-reviewer`).
- **No `.mcp.json`** in EROS image plugin (**SOURCE** glob).
- **Agents:** `qc-reviewer.md`, `image-qc-reviewer.md`, …
- **Skills:** `qc-judgement`, `image-qa`, …
- **Commands:** generate-* , `image-status` — **no dedicated `/eros:qc`**.

### QC runtime (`src/qc/claude-code/`)

- **`prepareQcSessionDir`:** copies **only** staged `qc-reviewer.md` + minimal `plugin.json` to temp; **does not** copy full `plugin/eros` tree.
- **`--strict-mcp-config` + `mcp.json`:** points to **`eros_qc`** ephemeral HTTP (**SOURCE** `eros-qc-mcp.ts`).
- **`--plugin-dir`:** temp plugin with **one agent**; skills/commands from repo **not** loaded in QC child session.
- **Login mode:** no `--bare`; no `ANTHROPIC_API_KEY` in child env (**SOURCE** `auth.ts`).

### MCP tools (**SOURCE**)

| Tool | Purpose |
|------|---------|
| `get_qc_packet` | Metadata + picture indices |
| `get_qc_picture` | Per-image thumb (Claude size limit) |
| `add_qc_answers` | Draft answers |
| `record_qc_verdict` | Validated persist |
| `record_qc_miss` | Human-found misses |

User task referenced **four** tools; EROS now has **five** with **`get_qc_picture`** (documented honestly).

### Application integration

- **Not** using `claude plugin install eros@…` for QC.
- **Uses** `spawn(claude, claudeQcArgs(...))` from Node (**SOURCE** `run-opus-image-qc.ts`).

---

## v2multi QC plugin audit (**SOURCE**)

Path: `.reference/v2multi/.../production/plugin/`

| Item | v2multi |
|------|---------|
| Marketplace | `plugin/.claude-plugin/marketplace.json` → `plugins/eros` |
| Plugin MCP | `plugins/eros/.mcp.json` → HTTP `${EROS_MCP_URL}` / `${EROS_TOKEN}` |
| Agent | `agents/qc-reviewer.md` (`model: fable`) |
| Command | `commands/qc.md` → delegates to `eros:qc-reviewer` |
| E2E child | **Stages** plugin **without** `.mcp.json`; harness `mcp.json` only |
| Production MCP tools | `get_qc_packet`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss` |

**Conclusion:** v2multi **is** a real Claude Code **plugin + marketplace** for production, but **automated QC child sessions intentionally use a sanitized staged copy** + **external MCP config** — same architectural split as EROS.

---

## What to preserve from v2multi (**SOURCE**)

1. Independent **`qc-reviewer`** agent with MCP-only evidence.
2. **Strict single MCP server** in automated QC sessions.
3. **Packet / verdict** separation with server validation.
4. **Child-session hardening** (deny Bash/Write, `dontAsk`, staged plugin).
5. **`/eros:qc` command** pattern for human-driven CLI QC.

---

## What to add for a “proper” installable plugin

1. **`.mcp.json`** (or manifest `mcpServers`) documenting QC server — likely **HTTP** to EROS API or documented localhost URL.
2. **`commands/qc.md`** (or `qc-image.md`) for manual CLI QC.
3. **Optional `eros-qc` sub-plugin** or **`userConfig`** for `EROS_MCP_URL` / project id (mirror v2multi `EROS_TOKEN`).
4. **Local marketplace** or documented `claude plugin marketplace add` from monorepo.
5. **README + LICENSE** for directory submit (validator already warns — **RUNTIME**).
6. **Do not bundle** Opus child-session runner inside plugin — stays in EROS app.

---

## Diagram: current EROS QC vs target plugin

```mermaid
flowchart TB
  subgraph today [EROS today]
    APP[EROS Node app]
    STG[Staged plugin-dir scratch]
    MCP[Ephemeral eros_qc HTTP]
    CC[claude -p --agent eros:qc-reviewer]
    APP --> CC
    APP --> MCP
    CC --> STG
    CC --> MCP
  end
  subgraph target [Target installable plugin]
    PLG[plugin/eros-qc or extended eros]
    MCPJ[.mcp.json userConfig]
    CMD[commands/qc.md]
    AGT[agents/qc-reviewer.md]
    PLG --> MCPJ
    PLG --> CMD
    PLG --> AGT
  end
  target -.->|manual CLI| CC2[claude /eros:qc]
  today -.->|automated| CC
```