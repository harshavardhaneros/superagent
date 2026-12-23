# Claude Code — VM installation and EROS auth readiness

**Date:** 2026-12-17  
**Project:** `/devwork/harsha/super_agent`  
**Operator user:** `harsha.vardhan` (uid 1009)  
**Scope:** Install + PATH + dual auth readiness only — **no paid inference**, **no pilot**, **no login completed**.

---

## Status summary

| Item | Classification |
|------|----------------|
| Claude Code native install | **INSTALLED** |
| `claude --version` / `--help` | **VERIFIED** |
| Fresh login shell finds `claude` | **VERIFIED** |
| EROS runtime user (`harsha.vardhan`) PATH includes `~/.local/bin` | **VERIFIED** |
| Node-spawned EROS review server PATH | **VERIFIED** |
| Account login (`claude auth login`) | **READY_FOR_LOGIN** (not run) |
| API key via `EROS_ANTHROPIC_API_KEY` | **READY_FOR_API_KEY** (not configured) |
| Live Opus QC / pilot | **NOT_TESTED** (explicitly out of scope) |
| Authentication completed | **BLOCKED** until you authorize login or supply a key at runtime |

---

## 1. VM environment

| Property | Value |
|----------|--------|
| OS | Ubuntu 22.04.5 LTS (Jammy), kernel `6.8.0-1064-gcp` |
| Arch | x86_64 |
| Interactive user | `harsha.vardhan` |
| Home | `/home/harsha.vardhan` |
| Shell | `/bin/bash` |
| Node.js | v22.23.3 (nvm: `~/.nvm/versions/node/v22.23.3`) |
| npm | 10.9.9 |
| Display / GUI | `DISPLAY` unset — **headless** server |
| Service account | None observed; EROS runs as **same human user** |

### How EROS runs on this VM

Observed process (not systemd):

- `npm run eros review --fixture fixtures/the-last-letter/project.json --port 4173`
- Child: `node --experimental-strip-types src/cli/main.ts review …`

That Node process **PATH** includes `/home/harsha.vardhan/.local/bin` (npm injects it), so **`claude` is reachable without extra systemd configuration** for the current launch pattern.

---

## 2. Installation method

**Official Anthropic native installer (Linux):**

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

Source: [Claude Code setup](https://code.claude.com/docs/en/setup).

- **Not** installed inside any Python/conda venv or EROS project tree.
- **No** unofficial binaries.
- **No** prior installation found before this run (no existing `claude` on PATH).

### Install artifact locations

| Component | Path |
|-----------|------|
| Launcher (symlink) | `/home/harsha.vardhan/.local/bin/claude` |
| Version binary | `/home/harsha.vardhan/.local/share/claude/versions/2.1.351` |
| Config (created by CLI) | `/home/harsha.vardhan/.claude` |

The native installer did **not** modify `~/.bashrc` (no `claude` lines added). `~/.profile` already prepends `~/.local/bin` to PATH for login shells (lines 25–26).

---

## 3. CLI verification (**VERIFIED**, no model calls)

```bash
command -v claude
# → /home/harsha.vardhan/.local/bin/claude

claude --version
# → 2.1.351 (Claude Code)

claude --help
# → exits 0 (usage text)
```

| Check | Result |
|-------|--------|
| Executable exists | Yes |
| Version reported | `2.1.351` |
| Help runs | Yes |
| `claude doctor` | **VERIFIED** — install healthy; **not signed in**; API reachable (HTTP checks only) |
| Inference / Opus call | **Not run** |

Fresh shell:

```bash
bash -lc 'command -v claude && claude --version'
```

**VERIFIED** — same path and version.

Node (same as EROS):

```text
inspectClaudeAuth({ EROS_CLAUDE_AUTH: 'login' }) → canStartChild: true
spawnSync('claude', ['--version']) → success
```

---

## 4. Login authentication (**READY_FOR_LOGIN**)

### CLI command

Anthropic’s supported sign-in subcommand (there is no top-level `claude login`):

```bash
claude auth login
```

Options include `--claudeai` (subscription, default), `--console` (Console/API billing account), `--email`, `--sso`.

Current status (**VERIFIED**, read-only):

```bash
claude auth status
# loggedIn: false, authMethod: "none"
```

### Headless VM procedure

This VM has **no display**. Typical flow when **you** authorize login:

1. SSH to the VM as `harsha.vardhan` (or use a terminal in Cursor on the VM).
2. Run `claude auth login` (add `--claudeai` or `--console` as needed).
3. The CLI prints a **browser URL** (and often a code). Open that URL on **your laptop/phone browser** — not assumed to be Cursor’s host account.
4. Complete sign-in in the browser; return to the VM terminal until the CLI confirms success.
5. Confirm with `claude auth status` → `loggedIn: true`.

Do **not** copy `~/.claude` credential trees from another machine or user.

**Not done in this task:** login was **not** started (per your instruction).

---

## 5. API-key authentication (**READY_FOR_API_KEY**)

### EROS mapping (inspected `src/qc/claude-code/auth.ts`)

| Variable | Role |
|----------|------|
| `EROS_CLAUDE_AUTH` | `api-key` (default) or `login` |
| `EROS_ANTHROPIC_API_KEY` | Primary key for EROS api-key mode |
| `ANTHROPIC_API_KEY` | Fallback read for **detection only** in parent env (`resolveAnthropicApiKey`) |
| `EROS_CLAUDE_BIN` | Optional path to CLI (default `claude`) |

**api-key mode:**

1. `authModeFromEnv()` requires a key length ≥ 20 from `EROS_ANTHROPIC_API_KEY` → `E2E_ANTHROPIC_API_KEY` → `ANTHROPIC_API_KEY`.
2. `childEnv()` sets **`ANTHROPIC_API_KEY`** on the **child only** (not copied from arbitrary parent keys via allowlist).
3. Isolated **`CLAUDE_CONFIG_DIR`** under the QC session scratch dir (per run).
4. `claudeQcArgs()` adds **`--bare`** only for api-key mode (`session-profile.ts`).

**login mode:**

1. `authModeFromEnv()` returns `apiKey: null` — **no key required** in env checks.
2. `childEnv()` does **not** set `ANTHROPIC_API_KEY` or `CLAUDE_CONFIG_DIR`.
3. **`--bare` is omitted** — child uses Claude Code sign-in under `~/.claude` via inherited `HOME`.
4. Parent `EROS_ANTHROPIC_API_KEY` is **not** leaked to child (`ANTHROPIC_API_KEY` ∉ `ENV_ALLOW`).

**Precedence:** `EROS_CLAUDE_AUTH=login` wins over api-key detection; login does **not** silently fall back to env API key in the child.

### Secure way to supply the key later

- Export only in the **shell or process manager** that starts EROS — **not** in Git, not in committed `.env`.
- Prefer **short-lived export** or a secrets manager → env injection at runtime.
- This task did **not** write any key, placeholder, or `.env` change.
- Repository `.env` may exist locally; do not commit API keys (ensure `.env` stays gitignored).

---

## 6. EROS semantic QC settings (prepared, not activated)

Default unchanged (**VERIFIED** in `semantic-reviewer-config.ts`):

```bash
# default when unset
EROS_SEMANTIC_REVIEWER=defer_to_agent
```

To **prepare** Opus QC later (still requires live/`--confirm-paid` + `EROS_ALLOW_CLAUDE_CODE_QC=1`):

```bash
export EROS_ALLOW_CLAUDE_CODE_QC=1
export EROS_SEMANTIC_REVIEWER=claude_code_opus
export EROS_CLAUDE_QC_MODEL=claude-opus-5-5
```

Opus enforcement (**VERIFIED** in code/tests):

- Requested model default `claude-opus-5-5` (`opus-model.ts`).
- `assertOpusResolvedModel()` rejects non-Opus resolved IDs after init.
- No silent fallback to Fable/Sonnet/Gemini in `claude_code_opus` path.

---

## 7. Child-process compatibility checklist

| # | Requirement | Status |
|---|-------------|--------|
| 1 | `EROS_CLAUDE_AUTH=login` uses account login | **VERIFIED** (code + CLI present) |
| 2 | API-key mode uses configured key | **VERIFIED** (code) |
| 3 | Both modes use installed `claude` | **VERIFIED** (`spawnSync` + live review PATH) |
| 4 | Correct child env | **VERIFIED** + **TEST** |
| 5 | Secrets not in logs | **VERIFIED** (`auth.ts` comment; blockers omit key values) |
| 6 | Model `claude-opus-5-5` | **VERIFIED** |
| 7 | Reject non-Opus resolution | **VERIFIED** (`assertOpusResolvedModel`) |
| 8 | No silent model fallback | **VERIFIED** |
| 9 | `--bare` only api-key | **VERIFIED** (`session-profile.ts`) |
| 10 | Login not over-restricted by `--bare` | **VERIFIED** |

No application logic changes were required for install compatibility beyond one **unit test** strengthening login child-env isolation.

---

## 8. Tests executed (**VERIFIED**, mocks / no inference)

```bash
node --experimental-strip-types --test tests/unit/claude-code-auth.test.ts
# 5/5 pass (includes login child env does not inject ANTHROPIC_API_KEY)

node --experimental-strip-types --test tests/unit/claude-opus-model.test.ts
# (included in full suite)

npm test
# 304/304 pass (full suite after new test)
```

**Not run:** `scripts/claude-opus-qc-pilot.ts --execute`, any `claude -p` QC prompt, Opus semantic review.

---

## 9. Security checks

| Check | Result |
|-------|--------|
| Secrets printed in this report | None |
| Credentials committed to Git | None by this task |
| Existing user auth overwritten | No — `loggedIn: false` before/after |
| Duplicate Claude installs | Single native install |
| EROS QC/history/G1/cost records | Unchanged |
| Paid model calls | **None** |

---

## 10. Commands for you — choose authentication

### Option A — Claude account login (subscription)

```bash
# One-time sign-in on this VM (you must authorize)
claude auth login
# optional: claude auth login --console

# Verify
claude auth status

# EROS child sessions (when you later enable Opus QC)
export EROS_CLAUDE_AUTH=login
export EROS_ALLOW_CLAUDE_CODE_QC=1
export EROS_SEMANTIC_REVIEWER=claude_code_opus
export EROS_CLAUDE_QC_MODEL=claude-opus-5-5
# still need live/confirm-paid gates when actually running QC
```

### Option B — Anthropic API key

```bash
# In the same shell that will run EROS (do not commit this)
export EROS_CLAUDE_AUTH=api-key
export EROS_ANTHROPIC_API_KEY='…your key…'

# Optional override if claude is not on PATH (not needed on this VM now)
# export EROS_CLAUDE_BIN=/home/harsha.vardhan/.local/bin/claude

export EROS_ALLOW_CLAUDE_CODE_QC=1
export EROS_SEMANTIC_REVIEWER=claude_code_opus
export EROS_CLAUDE_QC_MODEL=claude-opus-5-5
```

**Do not set both** `EROS_CLAUDE_AUTH=login` and api-key mode expecting the key to drive the child — login mode intentionally ignores injecting `ANTHROPIC_API_KEY` into the child.

### After auth (still requires your approval)

- Live 3-image pilot: `node --experimental-strip-types scripts/claude-opus-qc-pilot.ts --execute` (≤ USD 2).
- **Not started** by this task.

---

## 11. Remaining manual actions

1. **You:** Run `claude auth login` **or** export `EROS_ANTHROPIC_API_KEY` securely.
2. **You:** Confirm `claude auth status` (login) or `inspectClaudeAuth` / studio status (api-key) before any paid QC.
3. **You:** Approve pilot execution separately (explicit `--execute` + budget cap).
4. **Optional:** If EROS is ever started from a context **without** `~/.local/bin` on PATH, set `EROS_CLAUDE_BIN` to `/home/harsha.vardhan/.local/bin/claude`.

---

## 12. Code change in this task

- Added unit test: login `childEnv` does not inject `ANTHROPIC_API_KEY` when parent has a key (`tests/unit/claude-code-auth.test.ts`).

No changes to default `defer_to_agent`, generation, or QC history.