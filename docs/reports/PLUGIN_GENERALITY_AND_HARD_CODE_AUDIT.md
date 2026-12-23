# Plugin generality and hard-code audit

**Date:** 2026-12-17  
**Scope:** `/devwork/harsha/super_agent` (active image pipeline + `plugin/eros/`).  
**Method:** Repo-wide search, `src/` trace, fixture vs production separation. No code changes, no paid calls.

---

## Executive summary

The **core look-dev loop** (design → references → expressions → costumes → props → locations → scene keys → G1 package) is driven by **`ProjectFixture` JSON** (`src/schemas.ts`) and iterates `project.characters`, `costumes`, `props`, `locations`, `scenes`, and `project.expressions`. That is **mostly generic**.

**The Last Letter is not the only data model**, but several **production paths branch on `projectId === "THE_LAST_LETTER"`** (and Studio routes hard-code demo projects). **There is no automated “story → project” pipeline** in `src/`; new stories require a hand-built or externally generated fixture JSON.

**Readiness:** plugin framework **READY WITH GAPS** for arbitrary stories without source edits (see `NEW_STORY_READINESS_ASSESSMENT.md`).

---

## Search methodology

Patterns: `THE_LAST_LETTER`, `isLastLetterProject`, `CHAR_KAVYA`, `CHAR_ARJUN`, fixed view count `VIEWS`, demo routes in `server.ts`.

Excluded from “hard-code” findings: `fixtures/the-last-letter/**`, `tests/**` (unless imported by `src/`), `outputs/THE_LAST_LETTER/**`.

---

## Production hard-code findings (`src/`)

| Location | Finding | Classification |
|----------|---------|----------------|
| `src/workflows/gates.ts` — `isLastLetterProject()`, `recordLastLetterG1IfReady`, `referenceViewGateQualifies` → `referenceViewCountsForG1` for TLL only | Last Letter reference views use **Studio qualification** (`referenceViewStudioQualification` + `referenceViewCountsForG1`) | **Hard-coded production logic** (project-id gate) |
| `src/workflows/gates.ts` — `referenceLibraryReady` | Under `g1_only`, **all characters** must complete ref gates **only when** `isLastLetterProject` | **Hard-coded production logic** |
| `src/workflows/advance.ts` | Expression eligibility waits for **all character ref gates** only for `g1_only` **and** `isLastLetterProject` | **Hard-coded production logic** |
| `src/workflows/lookdev-package.ts` — `recordLookDevG1IfReady` | Requires `characterReferenceGateComplete` for every character **only if** `isLastLetterProject` | **Hard-coded production logic** |
| `src/workflows/stage-progress.ts` | `g1Eligible` falls back to `characterReferenceGateComplete` per character for TLL; blockers only pushed for TLL | **Hard-coded production logic** |
| `src/review/decisions.ts`, `src/review/page.ts` | Expression vision re-eval banner, stage snapshot, view layout **only for** `THE_LAST_LETTER` | **Project-specific adapter** (UI) |
| `src/review/server.ts` | Routes `/the-last-letter`, `/aarav`, `/meera`; expression-qc dashboard **hard-coded** to `THE_LAST_LETTER`; multiple API bodies accept only TLL projectId | **Hard-coded production logic** (Studio host) |
| `src/review/expression-qc-page.ts` | Title + character filter options `CHAR_KAVYA` / `CHAR_ARJUN` | **Hard-coded production logic** (UI) |
| `src/review/expression-v2-reeval-preflight.ts` | Display names Kavya/Arjun from entity code | **Hard-coded production logic** (cosmetic) |
| `src/review/expression-qc-dashboard-data.ts` | One **asset-specific** failure headline (`ast_61157af2-…`) | **Hard-coded production logic** (should be generic) |
| `src/config.ts` — `ledgerPolicy` | Special dev budget when `EROS_DEVELOPMENT_MODE` && `THE_LAST_LETTER` | **Project configuration** (env + id) |
| `src/workflows/gates.ts` — `VIEWS = 4` | Four reference views per character **globally** | **Framework assumption** (not configurable per project) |
| `src/workflows/g1-integrity.ts` — `VIEWS_PER_CHARACTER = 4` | Reference-only G1 detection assumes 4 views × character count | **Framework assumption** |
| `src/look/brief.ts` — `UNSPECIFIED` | Generic design placeholder text (not TLL names) | **Generic framework** |
| `src/schemas.ts` — `projectFixtureSchema` | Arbitrary-length arrays for entities | **Generic framework** |
| `src/workflows/lookdev-package.ts` — `summarizeLookDevPackage` | Loops fixture entities; no fixed counts | **Generic framework** |
| `src/workflows/run.ts` — `AARAV_DEMO` display helper | Aarav-specific QC display path | **Project-specific adapter** (isolated) |

**No production `src/` references** to `CHAR_KAVYA`, `KAVYA_DAY_01`, etc. (only tests, fixtures, outputs, UI filters).

---

## Legitimate fixture / test data

| Path | Role |
|------|------|
| `fixtures/the-last-letter/project.json` | Validation exemplar (2 chars, expressions bible, costumes, props, locations, scenes) |
| `fixtures/first-light-demo/`, `aarav/`, `meera/` | Other project shapes |
| `tests/integration/last-letter-*.test.ts` | Integration against TLL fixture |
| `outputs/THE_LAST_LETTER/` | Real run artifacts (not imported by `src/`) |

---

## Arbitrary-story capability matrix

| Capability | Supported from fixture? | Blocker if missing |
|------------|-------------------------|-------------------|
| N characters | Yes (`characters[]`) | None (≥1) |
| N expressions | Yes (`expressions[]` or shot inference in `requiredExpressions`) | Inference is coarse without bible rows |
| N costumes / props / locations / scenes | Yes | None |
| Different aspect ratios | Partial (`BuiltPrompt.aspectRatio`; not per-project schema field) | Defaults in recipes |
| Different reference-view count | **No** | Hard-coded 4 views in `gates.ts`, `sheetViews`, `runReferenceSheet` |
| Different QC per task | Yes (`resolveTaskQcMetadata`, task checklists) | |
| `g1_only` vs `per_asset` | Yes (`lookDevApprovalGate` on fixture) | TLL-specific branches still apply to TLL id |
| Story text → fixture | **No** in `src/` | External tooling or manual JSON |

**Fixed assumptions that would break or skew a new story:**

1. **Four reference views** (`front`, `three_quarter`, `back`, `profile`) — not derived from project config.  
2. **`THE_LAST_LETTER` id** triggers different ref-gate, Studio qualification, advance, and UI behavior.  
3. **No story intake** — `npm run eros --` commands take `--fixture path/to/project.json` only (`src/cli/main.ts`).  
4. **`recordLookDevG1IfReady`** does not require all-character ref gates for non–Last Letter projects (only TLL check) — arbitrary multi-character projects may record G1 without cross-character ref policy unless extended.  
5. **Studio server** assumes a small set of known demo slugs unless started with a single fixture.

There is **no minimum of two characters** in G1 package math; “eight views” is **2 × 4** for the Last Letter fixture only.

---

## Runtime configuration

| Mechanism | Generic? |
|-----------|----------|
| `EROS_OUTPUT_ROOT` | Yes |
| `lookDevApprovalGate` on fixture | Yes |
| `ledgerPolicy` + `THE_LAST_LETTER` | Special case |
| Demo URL → projectId map in `server.ts` | Not generic |

---

## Recommended corrections (audit only; not implemented)

1. Replace `isLastLetterProject` branches with **fixture flags** (e.g. `referenceApprovalMode`, `expressionGatePolicy`).  
2. Make **reference view set** configurable on `ProjectFixture` (default 4).  
3. Generalize Studio routes: `/{projectSlug}` from config, not hard-coded TLL dashboard.  
4. Remove asset-id-specific dashboard copy in `expression-qc-dashboard-data.ts`.  
5. Add **story → fixture** tool or document that Rishi/Charith fixtures remain out-of-band (per `docs/architecture.md`).

---

## Evidence index

- Generic package: `summarizeLookDevPackage` — `src/workflows/lookdev-package.ts`  
- TLL gate: `isLastLetterProject` — `src/workflows/gates.ts:12–13`  
- No skill loading in Node: zero `SKILL.md` imports under `src/` (grep 2026-12-17)