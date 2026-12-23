# New story readiness assessment

**Date:** 2026-12-17  
**Classification:** **READY WITH GAPS** (not **READY**, not **NOT READY**)

---

## Summary

| Question | Answer |
|----------|--------|
| Can we run a new story **without changing `src/`**? | **Only if** you supply a valid `ProjectFixture` JSON and accept **framework limits** (4 ref views, no TLL-specific Studio shortcuts unless you use id `THE_LAST_LETTER`). |
| Is The Last Letter hard-coded as the only project? | **No** as data model; **yes** in several **runtime branches** and Studio routes. |
| Are skills loaded at runtime? | **No** — TypeScript enforces QC and gates. |
| Real E2E verification | **Expressions (TLL)** 🌐; earlier stages partial 🌐; costumes→scene keys mostly 🔗 mock. |

---

## Test coverage matrix

| Pipeline stage | Unit tests | Integration tests | Real provider verification | Arbitrary-story test |
|----------------|------------|-------------------|---------------------------|----------------------|
| Story intake | ❌ | ❌ | ❌ | ❌ |
| World Bible | 🧪 `world-bible`, TLL fixture | 🔗 fixture parse | ❌ | ❌ (only TLL + demos) |
| Character design | 🧪 QC/prompt | 🔗 character, meera, anaya, aarav | 🌐 TLL ledger | ❌ |
| Reference views | 🧪 view QC | 🔗 last-letter, aarav | 🌐 partial TLL | ❌ |
| Expressions | 🧪 v2_simple, dashboard | 🔗 pipeline tests | 🌐 TLL re-eval batch | ❌ |
| Costumes | 🧪 task QC | 🔗 deliverables mock, meera gates | ❓ | ❌ |
| Props | 🧪 task QC | 🔗 deliverables mock | ❓ | ❌ |
| Locations | 🧪 task QC | 🔗 deliverables mock | ❓ | ❌ |
| Scene keys | 🧪 task QC | 🔗 deliverables mock | ❓ | ❌ |
| Automatic repair | 🧪 expression repair | 🔗 last-letter-repair-ladder | 🌐 selective | ❌ |
| Complete package | 🧪 `g1-lookdev-integrity` | 🔗 (TLL policy) | ❓ | ❌ |
| G1 | 🧪 integrity | 🔗 creative-acceptance, pipeline | ❌ (no mutate in tests) | ❌ |

**Suite size (2026-12-17):** `npm test` → **277** tests, all pass (mock-heavy).

---

## Task-specific QC generality (Phase 5)

| Check | Status |
|-------|--------|
| Task from `deliverableType` | ✅ `resolveTaskQcMetadata` |
| World Bible fields dynamic | ✅ checklists read `project.characters`, costumes, etc. |
| `not_applicable` vs `not_visible` | ✅ `applicability.ts` |
| Expression v2_simple scoped | ✅ `expression-checklist.ts` only for expressions |
| Repair from failed items | ✅ targeted prompts |
| 3-attempt cap | ✅ `STILL_IMAGE_REPAIR_POLICY` (server); skill doc says 4 — drift |
| Checklist versions recorded | ✅ task metadata versions |
| Hard-coded to TLL in checklists | ❌ **No character IDs** in checklist modules |

**TLL-specific:** `referenceViewCountsForG1` gated by `isLastLetterProject` in `gates.ts`, not in checklist files.

---

## G1 arbitrary-project (Phase 6)

| Requirement | Status |
|-------------|--------|
| Package from fixture counts | ✅ `summarizeLookDevPackage` |
| No fixed 2 chars / 8 views in package math | ✅ (8 = 2×4 for TLL fixture only) |
| `g1_only` final G1 only via `recordLookDevG1IfReady` | ✅ |
| Hash-bound downstream | ✅ `g1LocksDownstreamProduction` |
| All-character ref gate before G1 | ⚠️ **Only enforced for `THE_LAST_LETTER` id** |
| Four views per character | ⚠️ **Global constant** |

---

## Minimum work before first new-story pilot (recommended)

1. **Produce `fixtures/<new-project>/project.json`** via external bible tooling (or copy schema from TLL with new ids).  
2. Run `npm run eros -- validate-bible --fixture …`.  
3. **Remove or generalize `isLastLetterProject` branches** OR use a neutral `projectId` and accept different ref-gate behavior until fixed.  
4. Mock dry run: character → sheet → expressions (`MockNanoBanana`).  
5. One live character + expressions with `--confirm-paid` and budget caps.  
6. Only then costumes→scene keys live.  
7. `recordLookDevG1IfReady` when `readLookDevPackageSummary.complete`.

---

## Gaps (exact)

1. No automated story → World Bible → fixture pipeline in repo.  
2. `isLastLetterProject` production branches (gates, advance, UI, server).  
3. Fixed four reference views not configurable per project.  
4. Plugin skills not runtime-loaded; drift vs code (repair cap, vision API).  
5. Studio multi-demo hard-coded routes.  
6. Real E2E verification stops at expressions for TLL; later stages mock-only.  
7. `recordLookDevG1IfReady` cross-character ref policy not generalized beyond TLL id.

---

## Recommended corrections (priority)

| P | Item |
|---|------|
| P0 | Fixture flags replace `isLastLetterProject` |
| P0 | Document story intake ownership (external vs plugin) |
| P1 | Configurable reference view set on fixture |
| P1 | Align plugin qc-reviewer doc with Gemini vision path |
| P2 | Generalize expression QC dashboard routes |
| P2 | Arbitrary-story integration test with minimal 1-character fixture |

---

## Readiness classification

**READY WITH GAPS**

- **Framework:** deliverable types, QC registry, G1 package math, lineage, repair policy — **ready**.  
- **Product:** new arbitrary story **without source edits** — **not ready** until P0 gaps addressed and one non-TLL pilot fixture is run.