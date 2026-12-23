# The Last Letter — Stage 2 Design Execution Report

**Date:** 2026-12-16  
**Batch:** Paid character design (6 concepts) + Gemini 3.1 Pro Preview vision QC  

---

## Phase 1 — Preflight

- Ran `node --experimental-strip-types scripts/the-last-letter-paid-preflight.ts` → `readyForPaidRun: true`.
- **Credentials:** `gemini-nano-banana-3`, `gemini-3.1-pro-preview`, API key present, `NANO_BANANA_ALLOW_PAID=true`.
- **Ledger:** `outputs/THE_LAST_LETTER/provider_calls.json` (created by batch); reservation via `executePaidCall` / `executeVisionPaidCall`.
- **Development policy:** Batch ran with `EROS_DEVELOPMENT_MODE=true` (200 calls / $50 cap). Default preflight without that flag showed 11-call cap — **not** used for execution.
- **Stage 2-only scope:** 6× Nano Banana `character_design` + 6× `vision_qc` (no reference views, repairs, or downstream).

---

## Phase 2 — Paid design batch

**Command:**

```bash
EROS_DEVELOPMENT_MODE=true NANO_BANANA_ALLOW_PAID=true \
  node --experimental-strip-types scripts/the-last-letter-design-phase.ts --confirm-paid
```

**Result:** Completed for both characters. No `needs_reconcile` rows. No automatic design selection.

### Designs generated

| Character | Option | Asset ID | QC | Unresolved mandatory |
| --- | --- | --- | --- | --- |
| Kavya | off-centre-part | `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` | fail | `no_watermark` (fail) |
| Kavya | waves-tucked-own-right | `ast_071b82de-0812-42e6-b94a-32443c48cb05` | fail | `no_watermark` (fail) |
| Kavya | looser-wave-ends | `ast_0c19519e-2b15-4ce3-856c-702e3e5f3847` | **pass** | — |
| Arjun | off-centre-part | `ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709` | **pass** | — |
| Arjun | waves-tucked-own-right | `ast_860f31c6-7367-4af0-8751-16f5d96c0112` | **pass** | — |
| Arjun | looser-wave-ends | `ast_75b64bae-4332-4aa8-9e7d-1f1a57a315b0` | **pass** | — |

**Images:** `outputs/THE_LAST_LETTER/assets/<assetId>/image.png`  
**Informational rank (not approval):** Kavya → `ast_0c19519e-…`; Arjun → `ast_7fc24432-…`

### Ledger (12 calls, all `succeeded`, `usage_calculated`)

- **Nano Banana:** 6× `character_design`, model `gemini-nano-banana-3`
- **Gemini vision:** 6× `vision_qc`, model `gemini-3.1-pro-preview`
- **Pending reconciliation:** $0.00
- **Usage-calculated total (final):** ~**$0.35136400** USD (reserved estimates ~$0.43913400)

Each design has `providerCallId` (image) and `visionProviderCallId` on `qc-evaluations/<assetId>.json`.

---

## Phase 3 — Studio

**URL:** [http://127.0.0.1:4173/the-last-letter](http://127.0.0.1:4173/the-last-letter)

**Server (live approvals → reference generation on approve):**

```bash
EROS_DEVELOPMENT_MODE=true NANO_BANANA_ALLOW_PAID=true \
  npm run eros -- review --fixture fixtures/the-last-letter/project.json --live --confirm-paid --port 4173
```

> `--live` is required for `onApproved` → `advancePipeline`. `--confirm-paid` alone serves the page only.

**Verified (HTTP):** status 200; **6** concept cards (`/api/review-state`: 3 Kavya, 3 Arjun); stage workflow panel; `overflow-x: hidden`; per-card QC and approve actions.

**Approval policy:** Hash-bound Studio approval (`approvedSha256`). Failed QC designs may show in Studio but must not be treated as canonical parents; server should refuse or block downstream use per gate rules.

---

## Phase 4 — STOP

**Waiting for human Studio approval:**

1. One **Kavya** design (QC-pass recommended: `ast_0c19519e-…`; two Kavya options failed watermark check).
2. One **Arjun** design (all three passed QC).

No reference views or downstream generation until those approvals. G1 remains blocked until eight reference views are Studio-approved.

---

## Historical data

No changes to Aarav/Meera/Mira outputs or ledgers. Only `outputs/THE_LAST_LETTER/` was written for this batch.