# EROS QC plugin — implementation and test plan

**Date:** 2026-12-17  
**Status:** Plan only — **no implementation** in research task.

---

## Recommended architecture

### One plugin package (not multiple)

**Extend or split minimally:**

**Option A (recommended):** Add **`plugin/eros-qc/`** sibling package — thin QC-only plugin depending on shared `qc-judgement` skill (copy or reference `plugin/eros/skills/qc-judgement`).

**Option B:** Extend **`plugin/eros`** with `.mcp.json`, `commands/qc.md`, and `userConfig` — heavier, mixes image generation + QC.

**Do not** create a separate Desktop MCPB unless you need **stdio** MCP distribution; EROS uses **HTTP Streamable MCP** (**SOURCE**).

### Bundled components

| Component | Include? | Notes |
|-----------|----------|-------|
| `qc-reviewer` agent | **Yes** | `model: claude-opus-5-5`, tools list all MCP tools |
| `qc-judgement` skill | **Yes** | v2multi parity |
| `/eros:qc` command | **Yes** | JSON packet selector → delegate agent |
| `.mcp.json` | **Yes** | HTTP `eros_qc` or production `eros` server URL via env |
| Hooks | **Optional** | v2multi `qc-reminder` — not required for still QC |
| EROS app child runner | **No** | Stays in `src/qc/claude-code/` |

### Proposed directory layout (**plan**)

```
plugin/eros-qc/
├── .claude-plugin/
│   └── plugin.json          # name: eros-qc, userConfig: mcp_url, project_id
├── README.md
├── LICENSE                  # SPDX
├── agents/
│   └── qc-reviewer.md       # symlink or copy from eros; tools = 5 MCP names
├── commands/
│   └── qc.md                # /eros-qc:qc or namespace eros-qc:qc
├── skills/
│   └── qc-judgement/
│       └── SKILL.md
└── .mcp.json                # mcpServers.eros_qc HTTP + Bearer from userConfig

plugin/.claude-plugin/
└── marketplace.json         # optional: list eros-qc alongside eros
```

**`userConfig` (plan):** `qc_mcp_url`, `qc_bearer_token` (sensitive), `default_project_id` — **OFFICIAL_DOC** pattern.

**Application:** continues to start **ephemeral** MCP for isolated pilots; plugin MCP points to **stable** EROS review API when server exposed.

---

## Implementation phases (after approval)

| Phase | Work |
|-------|------|
| P1 | Add `eros-qc` plugin skeleton + `validate` clean |
| P2 | `.mcp.json` + document running EROS MCP endpoint |
| P3 | `commands/qc.md` + agent tool list parity |
| P4 | Local marketplace entry + `claude plugin install -s local` docs |
| P5 | Optional Desktop upload of same zip |
| P6 | Align automated `session-profile.ts` to load **same** agent file as plugin (single source) |

**Out of scope:** publishing to Anthropic directory, Cowork cloud connector for private LAN MCP.

---

## Test A — Claude Code CLI (**no paid calls in research**)

Prerequisites: `claude auth status` logged in (**RUNTIME** ✓).

```bash
cd /devwork/harsha/super_agent

# 1. Validate plugin directory
claude plugin validate ./plugin/eros-qc    # after P1

# 2. Load without install
claude --plugin-dir ./plugin/eros-qc

# 3. In session (UNVERIFIED until plugin exists):
/plugin
# Installed / Discover — confirm eros-qc components

# 4. MCP (requires EROS MCP HTTP running — integration test, not research)
claude mcp list
# Expect eros_qc connected when configured

# 5. Dry agent inventory
claude plugin details eros-qc@local   # after install -s local

# 6. Paid QC review — ONLY existing authorized pilot ($2 cap total)
# NOT part of research; see CLAUDE_OPUS_QC_PILOT_RESULTS.md
```

**Success criteria (CLI):** plugin validates; `/eros-qc:qc` visible; MCP tools listed; **live review** only when explicitly authorized.

---

## Test B — Claude Desktop

**OFFICIAL_DOC** flow:

1. Customize → Plugins → Discover or **Upload** custom plugin (zip of `eros-qc`).
2. Enable plugin; configure **userConfig** / MCP if prompted.
3. **Code tab** (SSH to VM): same as CLI on remote `~/.claude`.
4. **Cowork:** run `/eros-qc:qc` if command synced; verify **hooks/agents** availability per support table.
5. **Chat:** expect skills only; MCP-local QC **likely unsupported** — document gap.

**Success criteria (Desktop):** plugin visible on account; Code SSH session sees synced or local install; MCP reaches **VM-local** EROS endpoint.

**Known limitation:** Cowork cloud connectors cannot hit private VM MCP without tunnel/public URL (**OFFICIAL_DOC**).

---

## Test C — EROS application (existing; **TEST** / **LIVE**)

Already partially proven (`CLAUDE_CODE_LOGIN_RUNTIME_VERIFICATION.md`, pilot results):

| Check | Method |
|-------|--------|
| Invoke reviewer | `runOpusImageQc` / pilot script |
| Login child | `EROS_CLAUDE_AUTH=login` |
| Opus | `resolvedModelId: claude-opus-5-5` |
| MCP tools | `get_qc_packet`, `get_qc_picture`, `add_qc_answers`, `record_qc_verdict`, `record_qc_miss` |
| Verdict | `qc-verdict-submissions/*.json`, `verdictRecorded()` |
| No `qc.json` overwrite | `persistAssetQc: false` in pilot |
| Cost | `total_cost_usd` in stream-json |

**Regression suite:** `npm test` — auth, MCP payload, opus model (**TEST**).

---

## Sequence: target manual CLI QC (post-plugin)

```mermaid
sequenceDiagram
  participant User
  participant CC as Claude Code CLI
  participant PLG as eros-qc plugin
  participant MCP as eros_qc MCP HTTP
  participant EROS as EROS file store / validate

  User->>CC: /eros-qc:qc THE_LAST_LETTER ast_xxx
  CC->>PLG: command delegates qc-reviewer
  PLG->>MCP: get_qc_packet
  MCP->>EROS: build packet
  PLG->>MCP: get_qc_picture (each index)
  PLG->>MCP: record_qc_verdict
  MCP->>EROS: validate + append submission
```

---

## Blockers & limitations

| Item | Label |
|------|--------|
| `plugins-cli-reference` URL 404 | Use `claude plugin --help` (**RUNTIME**) |
| Interactive `/plugin` UI not scripted | **UNVERIFIED** |
| Image thumb size vs Claude tool limits | **LIVE** issue — needs crop/JPEG (**pilot**) |
| Cumulative pilot spend ~$2 | Further **LIVE** tests need re-approval |
| EROS plugin not installed on VM | **RUNTIME** |
| Desktop Chat full QC parity | **OFFICIAL_DOC** — unlikely without Code/Cowork |

---

## Manager summary

1. **Claude Code plugins** are versioned **component bundles** (manifest + skills/agents/MCP/hooks), installed via **marketplace** or **`--plugin-dir`**, scoped **user/project/local**.
2. **Claude Desktop** stores plugins on the **account**; they **sync one-way** to CLI (**v2.1.273+**, login only).
3. **EROS today:** valid **`plugin/eros` directory** for image workflows, but **Opus QC uses a staged mini-plugin + app-owned ephemeral MCP** — **not** an installed QC plugin.
4. **v2multi:** full **plugin + marketplace + `.mcp.json`**, with **E2E child sessions** using the same **staged-plugin + external MCP** split.
5. **Next step:** implement **`eros-qc`** plugin package + marketplace entry; keep EROS app runner; test CLI → Desktop Code (SSH) → app integration; **no paid pilot** until thumbs fixed and budget approved.