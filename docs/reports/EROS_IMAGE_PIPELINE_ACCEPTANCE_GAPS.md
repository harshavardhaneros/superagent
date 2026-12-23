# EROS image pipeline — acceptance gaps

**Date:** 2026-12-17 (after targeted TLL re-QC)

---

## P0 — Claude reviewer still cannot see MCP JPEG pictures (**LIVE**)

**Evidence:** Submissions `qcsub_1797505136801_ast_d305`, `qcsub_1797505171558_ast_661f` — reviewer reports images “not rendered” / “base64 text not viewable” despite 768/512 px JPEG delivery and `get_qc_picture` calls.

**Likely cause:** MCP tool returns JSON text + base64; Claude Code may not attach as vision blocks (unlike inline image content).

**Files:** `src/mcp/eros-qc-mcp.ts` (`get_qc_picture` response shape)

**Smallest fix direction:** Return MCP `content: [{ type: "image", ... }]` per SDK, or reduce pictures per turn; verify Claude Code MCP image support.

---

## P1 — QC budget cap overrun (**LIVE**)

**Evidence:** Cap USD 3.00; actual USD 3.42 after two assets.

**Files:** `src/qc/claude-code/run-opus-image-qc.ts`, `scripts/tll-arjun-kavya-reqc.ts`

**Fix:** Abort before spawn if `spent >= budget`; optional per-asset reserve from estimate; reject `--execute` when `count * estimateMax > cap`.

---

## P1 — `character_identity` not checkable on expression QC (**LIVE**)

**Evidence:** Packet snapshot shows `character_identity` with `checkable: false` and “No current approved identity reference” while four `character_reference_sheet` refs are in packet.

**Files:** `src/qc/checklist-v2.ts`, `src/qc/expression-checklist.ts` (identity reference role wiring)

**Impact:** v2_simple incomplete — only `requested_expression_present` judged.

---

## P2 — Import side effect in batch scripts (**SOURCE**, fixed)

`tll-arjun-kavya-reqc.ts` ran on import — broke dashboard start. **Fixed:** `tll-target-assets.ts` + `main()` guard.

---

## P2 — Delivery-failure vs not_visible (**SOURCE**, partial)

Reviewer wording still blends delivery failure with in-frame `not_visible`. Validation allows some “not rendered” phrasing if not caught — tighten or fix vision delivery first.

**Files:** `src/qc/verdict-evidence.ts`

---

## Not in scope / unchanged

- 74-image batch — **not executed** ✓  
- Port 4173 — **untouched** ✓  
- `qc.json` — **not overwritten** ✓  
- Nano Banana 3 model — **unchanged** ✓  