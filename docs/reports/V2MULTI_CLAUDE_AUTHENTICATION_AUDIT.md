# v2multi Claude Code authentication audit

**Reference root:** `.reference/v2multi/superagent-v2multi-main/`  
**Date:** 2026-12-17  
**EROS phase:** 1 (blocking investigation)

---

## Conclusion

v2multi supports **two explicit authentication modes** for isolated Claude Code QC child sessions. **Neither is hard-coded to API-key-only or subscription-only** — the harness selects at runtime:

| Mode | Env | Child session behavior |
|------|-----|----------------------|
| **A. Anthropic Developer API key** (default for E2E) | `E2E_ANTHROPIC_API_KEY` (≥20 chars); `E2E_CLAUDE_AUTH` unset or `api-key` | Child env gets **`ANTHROPIC_API_KEY`**; optional isolated **`CLAUDE_CONFIG_DIR`**; Claude launched with **`--bare`** (does **not** read OAuth/keychain login). |
| **B. User Claude account login** | `E2E_CLAUDE_AUTH=login` | **No** `ANTHROPIC_API_KEY` injected; **`--bare` omitted** so Claude Code may use the **host's existing sign-in** and settings. |

**Production operator docs** (`production/CLAUDE.md`) also describe headless runs with **`env -u ANTHROPIC_API_KEY`** so the **interactive Claude subscription login** is used when no API key is set.

**API key is not mandatory** for v2multi if `E2E_CLAUDE_AUTH=login` (or operator headless workflow without key). **E2E default requires a key** because `--bare` cannot use subscription login.

---

## Source files (exact)

| Topic | Path |
|-------|------|
| Auth mode selection | `production/apps/production/scripts/e2e/child-session.ts` — `authMode()`, `childEnv()`, `claudeArgs()` |
| Session orchestration | `production/apps/production/scripts/e2e/run.ts` — `authMode(env)` before spawn |
| Env template | `production/.env.example` — `E2E_ANTHROPIC_API_KEY`, `E2E_CLAUDE_AUTH` |
| Runbook | `production/docs/runbook.md` — § "How the sessions sign in to Claude" |
| Operator notes | `production/CLAUDE.md` — headless without `ANTHROPIC_API_KEY` |
| Init metadata | `production/apps/production/scripts/e2e/stream-log.ts` — `apiKeySource` on `system`/`init` |
| Unit tests | `production/apps/production/test/unit/e2e-child-session.test.ts` — `childEnv`, `authMode`, API key injection |

---

## Child-process execution flow

1. **`authMode(env)`** (`child-session.ts:473-479`)
   - `E2E_CLAUDE_AUTH=login` → `{ auth: 'login', apiKey: null }`
   - Else `api-key` → requires `E2E_ANTHROPIC_API_KEY` length ≥ 20 or **`E2eRefusal`**

2. **`childEnv(parent, { token, mcp, auth, apiKey, configDir })`** (`451-466`)
   - Copies only **`ENV_ALLOW`** names from parent (PATH, HOME, etc.) — **not** a full parent inherit.
   - **Strips** harness/production secrets (DB, Studio tokens, signing keys) by omission.
   - Sets `EROS_TOKEN`, `EROS_MCP_URL` for MCP HTTP.
   - **`auth === 'api-key'`:** sets `ANTHROPIC_API_KEY` from `E2E_ANTHROPIC_API_KEY`; sets `CLAUDE_CONFIG_DIR` to empty harness folder.
   - **`auth === 'login'`:** does **not** set `ANTHROPIC_API_KEY`; no isolated config dir requirement.

3. **`claudeArgs(..., auth)`** (`375-412`)
   - **`--bare`** only when `auth === 'api-key'`.
   - Restricted settings, strict MCP config, plugin dir, `stream-json` output.
   - Optional `--model` (staged QC model override).

4. **`spawn(claude, args, { env: childEnvironment, cwd })`** — `runChild()` in same file.

5. **MCP authentication** — separate from Anthropic: Bearer **`EROS_TOKEN`** on HTTP `/mcp` (`mcp/router.ts`, `mcp/auth.ts`). Child reaches production MCP via substituted env in `mcp.json`.

---

## Answers to the ten investigation questions

| # | Answer |
|---|--------|
| 1. Parent env inherit? | **Partial:** allowlist only (`ENV_ALLOW`), not full inheritance. |
| 2. Explicit `ANTHROPIC_API_KEY`? | **Yes** in `api-key` mode only. |
| 3. Remove/override auth vars? | Parent `ANTHROPIC_*` / `CLAUDE_*` **not** copied unless in allowlist (they are **not** in `ENV_ALLOW`). Child gets fresh key only in api-key mode. |
| 4. Rely on Claude login? | **Yes** when `E2E_CLAUDE_AUTH=login` and without `--bare`. |
| 5. Credential store? | Login mode uses Claude Code's normal store on the host; api-key mode uses isolated `CLAUDE_CONFIG_DIR`. |
| 6. Custom home? | **`CLAUDE_CONFIG_DIR`** for api-key sessions only. |
| 7. Share user auth state? | **Login mode:** yes (same machine sign-in). **Api-key mode:** no (bare + empty config). |
| 8. Independent auth? | **Api-key mode:** independent API credential. **Login mode:** shares operator session. |
| 9. API key setup docs? | `.env.example`, runbook, `E2E_ANTHROPIC_API_KEY`. |
| 10. Subscription auth mentioned? | **Yes** — `E2E_CLAUDE_AUTH=login`, `CLAUDE.md` unset-key headless flow. |

---

## Subscription vs API-key implications

| | API key (`api-key` + `--bare`) | Login (`login`, no `--bare`) |
|---|-------------------------------|------------------------------|
| Billing | Anthropic console / API usage | Claude subscription / account limits (product-dependent) |
| `init.apiKeySource` | Typically `ANTHROPIC_API_KEY` in fixtures | May differ (not fixture-tested here) |
| Isolation | Stronger (empty config dir) | Weaker (user settings may apply) |
| CI / agents | Preferred in v2multi E2E | Workstation with signed-in Claude |

**Do not assume subscription = zero marginal cost.** Session `total_cost_usd` in stream-json is an estimate, not an invoice.

---

## EROS machine state (Phase 2, same audit pass)

| Check | Result |
|-------|--------|
| `claude` on PATH | **Not installed** |
| `~/.claude` | **Absent** |
| `ANTHROPIC_*` / `CLAUDE_*` in environment | **Not set** (redacted scan) |
| Authenticated | **No** |
| Opus accessible | **Not verified** — blocked on CLI/auth |
| Child session can run | **No** on this host until install + login or API key |

**No credentials were printed or copied.**

---

## What we require on our machine (EROS)

1. Install **Claude Code** CLI (v2multi verified against **2.1.337**).
2. Choose auth:
   - **API:** set `EROS_ANTHROPIC_API_KEY` (EROS adapter) or `E2E_ANTHROPIC_API_KEY` (harness parity); use `--bare`-style isolation.
   - **Login:** `EROS_CLAUDE_AUTH=login` after `claude` login on the workstation.
3. Set **`EROS_SEMANTIC_REVIEWER=claude_code_opus`** and **`EROS_ALLOW_CLAUDE_CODE_QC=1`** for authorized runs.
4. Running **production MCP** or **ephemeral QC MCP** reachable from child (`EROS_MCP_URL` + bearer token).

---

## Unresolved on this host

- Live `system`/`init` `model` and `apiKeySource` for Opus (needs real session).
- Whether this org's Claude subscription includes **Opus** for Code.
- Invoice-level cost attribution for subscription mode.

---

## EROS adapter mapping

| v2multi | EROS (implemented) |
|---------|---------------------|
| `E2E_ANTHROPIC_API_KEY` | `EROS_ANTHROPIC_API_KEY` |
| `E2E_CLAUDE_AUTH` | `EROS_CLAUDE_AUTH` (`api-key` \| `login`) |
| `E2E_CLAUDE_BIN` | `EROS_CLAUDE_BIN` |
| `E2E_QC_MODEL` | `EROS_CLAUDE_QC_MODEL` (Opus only; validated on init) |

See `src/qc/claude-code/auth.ts` and `CLAUDE_OPUS_QC_IMPLEMENTATION_REPORT.md`.