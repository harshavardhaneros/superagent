# EROS Plugin Portability Verification

## Question

Can `plugin/eros` be copied alone and used without the rest of `super_agent`?

## Answer: **No** (verified)

### Evidence

| Check | Result |
| --- | --- |
| `PLUGIN_DIR` in `session-profile.ts` | `join(process.cwd(), "plugin", "eros")` — requires repo root as CWD |
| CLI | `package.json` → `src/cli/main.ts` — not in plugin folder |
| Skills reference | `qc-judgement/SKILL.md` cites `src/qc/task-qc-registry.ts` |
| MCP server code | `src/mcp/eros-qc-mcp.ts` only |
| Storage | `outputs/` under config `outputRoot` |
| Fixtures | `fixtures/the-last-letter/project.json` etc. |

### What *is* portable

- **Claude-discovered content:** agents, skills, commands, `plugin.json` — validate with `claude plugin validate ./plugin/eros` (**passed**).
- Instructions remain useful if the operator also clones the repo and runs from root.

### What would be required for true portability

1. npm package `@eros/image-plugin` depending on `@eros/runtime` **or** vendoring `src/` under `plugin/eros/src/`.
2. `plugin/eros/.mcp.json` documenting QC server URL **or** bundling stdio MCP with documented env vars.
3. Path resolution via `import.meta.url` / package root, not `process.cwd()`.
4. Published fixtures sample or env-based `EROS_OUTPUT_ROOT`.

### Minimum safe packaging (recommended future)

- Keep **one git repo**.
- Document **required cwd** in `plugin/eros/README.md` (done).
- Optional: `eros.plugin.json` at root listing `runtimePackage: "."` for tooling.

## MCP portability

Opus QC does **not** load MCP from the plugin directory. Flow:

1. `run-opus-image-qc.ts` starts ephemeral HTTP server.
2. `prepareQcSessionDir` writes scratch `mcp.json` with `eros_qc` URL.
3. Staged mini-plugin contains only `qc-reviewer` agent + manifest copy.

Therefore installing `plugin/eros` alone does **not** register MCP tools until the TypeScript runtime runs a QC session.

## Verification commands run

```bash
claude plugin validate ./plugin/eros   # ✔ Validation passed
node --experimental-strip-types -e "import { mcpConfigJson } from './src/mcp/eros-qc-mcp.ts'"
```

No paid Claude or generation calls.