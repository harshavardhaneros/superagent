# Claude Desktop plugin architecture — research

**Date:** 2026-12-17  
**Labels:** **OFFICIAL_DOC** | **SOURCE** | **RUNTIME** | **UNVERIFIED**

Primary sources: [Claude Desktop docs](https://code.claude.com/docs/en/desktop), [Use plugins in Claude](https://support.claude.com/en/articles/13837440-use-plugins-in-claude).

---

## 1. Surfaces inside Claude Desktop (**OFFICIAL_DOC**)

| Surface | Role |
|---------|------|
| **Chat** | Web-like conversation; plugins via Customize |
| **Cowork** | Longer agentic tasks; hooks & sub-agents run here |
| **Code** | Claude Code in Desktop (terminal-like); shares CLI plugin model |

**This research did not drive the Desktop GUI** — UI flows below are **OFFICIAL_DOC** unless noted **UNVERIFIED**.

---

## 2. Discovering & installing plugins (**OFFICIAL_DOC**)

### Chat / Cowork (claude.ai account)

1. **Customize** in sidebar (or claude.ai/customize).
2. **Plugins** tab → **Discover**.
3. **Add** on a plugin, or **upload custom plugin**.
4. Team/Enterprise: **Share**, **Publish to org**, org library.

Plugins added here are **saved to the Claude account**, not merely local disk.

### Code tab (local / SSH)

- **+ → Add plugins / Browse plugins** (same marketplaces as CLI).
- Scopes: user / project / local (**OFFICIAL_DOC** install doc).
- **SSH sessions:** plugin list and `~/.claude` are on the **remote** machine.

---

## 3. Custom plugin upload (**OFFICIAL_DOC**)

- Upload via Customize → Plugins (file upload).
- **Plugin Create** plugin helps author from templates.
- Shared plugins (Team/Enterprise): colleague shares link; appears under **Shared with you** (disabled until enabled).

**MCPB / extensions:** Claude Code plugins may bundle **`.mcpb` / `.dxt`** MCP bundles (**OFFICIAL_DOC** manifest reference). These are **MCP server packages**, not a separate “Desktop-only” plugin format name in docs.

**Desktop `claude_desktop_config.json`:** legacy/global MCP config for **Desktop app MCP connectors** — **standalone CLI does not load it**; use `claude mcp add-from-claude-desktop` on Mac/WSL (**OFFICIAL_DOC** desktop doc).

---

## 4. Component support by surface (**OFFICIAL_DOC**)

From support article (paraphrased; see full component table on claude.com docs for chat/Cowork/Code):

| Component | Chat | Cowork | Claude Code (terminal/Desktop Code) |
|-----------|------|--------|-------------------------------------|
| Skills / slash commands | Yes | Yes | Yes |
| Connectors (bundled) | Yes | Yes (cloud path) | Via MCP |
| Sub-agents | Grayed out / no | Yes | Yes |
| Hooks | No | Yes | Yes |
| Plugin MCP servers (local stdio) | No / limited | Runs **on your computer** | Runs **on your computer** |
| `bin/` executables | claude.ai won't install plugins with `bin/` | — | Yes |

**Cowork connectors:** reach services through **Anthropic cloud**, not your LAN, unless MCP tunnel / public URL (**OFFICIAL_DOC** support article).

---

## 5. Sync: Desktop ↔ Claude Code CLI (**OFFICIAL_DOC** + **RUNTIME**)

| Behavior | Detail |
|----------|--------|
| Direction | **One-way:** account → CLI; CLI never changes account plugins |
| Trigger | Claude Code **start** (v2.1.273+); optional `/login` refresh |
| Auth | Requires **Claude account login**; **not** API-key sessions |
| Same account | Required |
| Local-only CLI install | **Does not** sync to Desktop account |
| Opt out | `syncClaudeAiPlugins: false` |

**RUNTIME:** On dev VM, synced plugins visible in `claude plugin list` (see CLI architecture report).

---

## 6. MCP in Desktop vs Claude Code plugin MCP (**OFFICIAL_DOC**)

| Mechanism | Where configured | Runs on |
|-----------|------------------|---------|
| Plugin `.mcp.json` | Plugin directory | Host running Claude Code |
| MCPB bundle | Inside plugin | Extracted locally |
| Desktop connectors | Customize / account | Chat/Cowork cloud routing; local MCP in Cowork/Code on machine |
| `claude mcp add` | `~/.claude.json` / project `.mcp.json` | CLI session |

**Not interchangeable:** A Desktop **connector** is not automatically the same as a **Claude Code plugin** with the same brand name.

---

## 7. SSH / Cursor remote (**OFFICIAL_DOC**)

- Desktop **SSH Code session:** reads **remote** `~/.claude/skills/` and plugin settings on remote host.
- **Cowork/Desktop chat** customization is tied to **claude.ai account**, not remote VM disk.

**RUNTIME:** Current work on GCP VM = plugins/sync under **`harsha.vardhan` on VM**.

---

## 8. Inspection & logs (**OFFICIAL_DOC**, partly **UNVERIFIED**)

Documented approaches:

- Desktop: Customize → Plugins → manage / MCP status (UI).
- CLI on same machine: `claude mcp list`, `claude plugin list`.
- Code tab: overlapping with CLI troubleshooting → `/plugin` Errors, `claude doctor`.

**UNVERIFIED:** Exact Desktop log file paths on Linux Desktop build (not exercised here).

---

## 9. Sequence: account plugin → CLI Code session

```mermaid
sequenceDiagram
  participant User
  participant Desktop as Claude Desktop / claude.ai
  participant Account as Claude account
  participant CLI as Claude Code on VM
  participant Disk as ~/.claude/plugins/synced

  User->>Desktop: Add plugin in Customize
  Desktop->>Account: Store plugin enablement
  User->>CLI: Start claude (logged in)
  CLI->>Account: Sync plugins (read-only)
  Account-->>CLI: Plugin manifests/assets
  CLI->>Disk: Write synced copy
  CLI->>CLI: Load skills/agents/MCP for session
```

---

## 10. Implications for EROS QC on Desktop (**SOURCE** inference)

- **Full QC** needs **MCP tools** + likely **Cowork or Code**, not chat-only.
- **Remote HTTP MCP** (`eros_qc` ephemeral server) must be **reachable from the machine running Claude Code** (localhost on VM = OK for EROS on same VM).
- Uploading **only** skills without MCP will **not** replicate EROS packet/verdict flow.
- **No separate MCPB required** unless distributing a **stdio** MCP server as a bundle for offline install; EROS today uses **HTTP MCP** (**SOURCE**).