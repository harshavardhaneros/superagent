# Claude Code plugin architecture — research

**Date:** 2026-12-17  
**Project:** `/devwork/harsha/super_agent`  
**Scope:** Research only (no EROS QC code changes, no paid model calls, no new plugin installs).

Verification labels: **OFFICIAL_DOC** | **SOURCE** | **RUNTIME** | **TEST** | **UNVERIFIED**

---

## Official documentation index

| Topic | URL | Status |
|--------|-----|--------|
| Plugins overview | https://code.claude.com/docs/en/plugins | **OFFICIAL_DOC** |
| Plugin manifest reference | https://code.claude.com/docs/en/plugins-reference | **OFFICIAL_DOC** |
| Discover / install / scopes | https://code.claude.com/docs/en/discover-plugins (redirects to install content) | **OFFICIAL_DOC** |
| Plugins CLI reference | https://code.claude.com/docs/en/plugins-cli-reference | **404** — use `claude plugin --help` (**RUNTIME**) |
| Claude Desktop (Code tab) | https://code.claude.com/docs/en/desktop | **OFFICIAL_DOC** |
| Plugins in Claude (chat/Cowork) | https://support.claude.com/en/articles/13837440-use-plugins-in-claude | **OFFICIAL_DOC** |
| Install and manage plugins | https://code.claude.com/docs/en/discover-plugins | **OFFICIAL_DOC** |

---

## 1. What is a Claude Code plugin? (**OFFICIAL_DOC**)

A **plugin** is a **directory of components** (skills, agents, hooks, MCP servers, etc.) that Claude Code **installs and loads as one unit**, usually described by **`.claude-plugin/plugin.json`**.

It is **not** the same as:

- VS Code / JetBrains “Claude Code extension” (**OFFICIAL_DOC**)
- A standalone skill in `~/.claude/skills/` (**OFFICIAL_DOC**)
- A standalone MCP entry in `~/.claude.json` (**OFFICIAL_DOC**)

Use a **plugin** when you want several components versioned, installed, and updated together.

---

## 2. Standard directory structure (**OFFICIAL_DOC**)

```
my-plugin/
├── .claude-plugin/
│   └── plugin.json          # manifest (name required; version, author, mcpServers, …)
├── skills/<name>/SKILL.md
├── commands/*.md
├── agents/*.md
├── hooks/hooks.json
├── .mcp.json                # MCP servers (default location)
├── bin/                     # on PATH when plugin enabled (not on claude.ai / Cowork)
└── README.md, LICENSE      # directory submission expectations
```

**`plugin.json`:** metadata, optional inline `mcpServers`, `userConfig`, component path overrides.

**Marketplace:** separate catalog at `.claude-plugin/marketplace.json` listing plugins and `source` paths — **not** the same as claude.com/marketplace website (**OFFICIAL_DOC**).

---

## 3. Components (**OFFICIAL_DOC**)

| Component | Default path | Runtime behavior |
|-----------|--------------|------------------|
| **Skills** | `skills/` | `SKILL.md`; namespaced `plugin:skill`; context cost per turn |
| **Agents** | `agents/*.md` | Subagents as `plugin:agent-name` |
| **Commands** | `commands/*.md` | Slash commands `/plugin:command` |
| **Hooks** | `hooks/hooks.json` | Lifecycle commands / JS mods |
| **MCP** | `.mcp.json` or manifest `mcpServers` | Servers started while plugin enabled; tools `mcp__<serverKey>__<tool>` |
| **MCP bundles** | `.mcpb` / `.dxt` | Extracted under plugins root (**OFFICIAL_DOC**) |

**MCP ↔ plugin:** When a plugin defines `eros` MCP server, tools appear as `mcp__eros__get_work` (server key from JSON). Plugin does not implement MCP protocol inside `plugin.json`; Claude Code **spawns or connects** to configured servers.

---

## 4. Installation, scopes, loading (**OFFICIAL_DOC** + **RUNTIME**)

### Install scopes (**OFFICIAL_DOC**)

| Scope | Who | Typical settings |
|-------|-----|------------------|
| **user** | You, all projects on machine | User settings |
| **project** | All collaborators | Committed `.claude/settings.json` |
| **local** | You, this repo only | Local settings |

Precedence: **local > project > user** when same plugin at multiple scopes.

### Loading layers (**OFFICIAL_DOC**)

1. **Settings** — marketplaces + `enabledPlugins`
2. **Disk** — `~/.claude/plugins/` (fetched copies)
3. **Session** — load at startup or `/reload-plugins`

### CLI commands (**RUNTIME** — `claude plugin --help`, v2.1.351)

- `claude plugin install <name>@<marketplace> [-s user|project|local]`
- `claude plugin list` | `disable` | `enable` | `uninstall` | `update`
- `claude plugin marketplace add|list|update`
- `claude plugin validate <path>` | `details` | `eval`
- **Develop without publishing:** `claude --plugin-dir /path/to/plugin` (**OFFICIAL_DOC**)

### Interactive `/plugin` (**OFFICIAL_DOC**, **UNVERIFIED** UI on this VM)

Discover, Marketplaces, Installed, Errors tabs; install with scope choice; `/reload-plugins`.

---

## 5. Authentication & claude.ai sync (**OFFICIAL_DOC** + **RUNTIME**)

| Question | Answer | Label |
|----------|--------|--------|
| Desktop/claude.ai plugins → CLI? | Yes, **one-way** sync to Claude Code when signed in with **same Claude account** | **OFFICIAL_DOC** |
| Min CLI version | **v2.1.273+** | **OFFICIAL_DOC** |
| When sync runs | Each Claude Code **start**; re-login forces sync | **OFFICIAL_DOC** |
| API-key auth | Plugins **do not sync** on API-key / Bedrock sessions | **OFFICIAL_DOC** |
| What syncs | Plugins enabled on account; read-only on CLI side | **OFFICIAL_DOC** |
| Disable sync | `syncClaudeAiPlugins: false` in settings | **OFFICIAL_DOC** |

**RUNTIME (this VM):** `claude auth status` → `loggedIn: true`, `authMethod: claude.ai`.  
`claude plugin list` shows **Synced from claude.ai:** `seedance-2-pro-director`, `remotion-mevora`, `cowork-plugin-management` under `~/.claude/plugins/synced/…`.

**EROS repo plugin** is **not** installed or synced — only exists at `plugin/eros/` in git (**SOURCE** + **RUNTIME** `validate`).

---

## 6. SSH / remote development (**OFFICIAL_DOC**)

- **Desktop Code tab over SSH:** reads **`~/.claude` on the remote host**, not the laptop (**OFFICIAL_DOC** desktop doc).
- **Local MCP servers** in plugins run **on the machine where Claude Code runs** (remote VM when SSH’d) (**OFFICIAL_DOC** support article).

This matches Cursor → GCP VM: login and plugins live under **`/home/harsha.vardhan/.claude`** (**RUNTIME**).

---

## 7. Diagnostics (**OFFICIAL_DOC** + **RUNTIME**)

| Tool | Purpose |
|------|---------|
| `claude plugin validate ./plugin` | Manifest + layout + directory rules |
| `claude plugin details <name>` | Token / component inventory |
| `/plugin` Errors tab | Load failures |
| `claude doctor` | Install health (no session) |
| `claude mcp list` | MCP server approval / health |

**RUNTIME:** `claude plugin validate plugin/eros` → **✔ Validation passed** (directory warnings: README/LICENSE/icon for marketplace submit only).

---

## 8. Versioning & updates (**OFFICIAL_DOC**)

- Marketplace plugins update via `claude plugin update <name>`; restart/reload required.
- Native Claude Code auto-updates separately from plugins.
- `plugin.json` `version` pins until changed (marketplace installs).

---

## 9. Architecture diagram — plugin load path

```mermaid
flowchart LR
  subgraph catalog [Catalog]
    MP[marketplace.json]
    P[plugin directory]
  end
  subgraph disk [~/.claude/plugins]
    INST[installed copy]
    SYNC[synced from claude.ai]
  end
  subgraph session [Claude Code session]
    SET[settings enabledPlugins]
    LOAD[load components]
    MCP[MCP servers]
    AG[agents / skills]
  end
  MP --> INST
  P -->|plugin install| INST
  SYNC --> LOAD
  INST --> LOAD
  SET --> LOAD
  LOAD --> MCP
  LOAD --> AG
```

---

## 10. Local plugin dev workflow (no marketplace) (**OFFICIAL_DOC**)

```bash
# Validate
claude plugin validate ./plugin/eros

# One session
claude --plugin-dir ./plugin/eros

# Or install from local marketplace path
claude plugin marketplace add ./path/to/marketplace-root
claude plugin install eros@<marketplace-name> -s local
```

Do **not** confuse with EROS QC runner, which uses **`--plugin-dir` on a staged scratch copy** plus **`--strict-mcp-config`** separate `mcp.json` (**SOURCE** — `session-profile.ts`).