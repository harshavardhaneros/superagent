# PRJ_1147_CALL Claude Opus QC and repair results

Generated: 2026-12-21T09:18:07.540Z · **packet fix addendum 2026-12-21T09:48Z**

## Packet-identity fix (P0)

- **Root cause:** `buildImageChecklist` called `checklistFor(..., character?.code, ...)` so prop/costume/location assets sent **`undefined` entityCode**; `checklistFor` then used **`project.props[0]` → `PROP_ANANYA_LAPTOP`**, poisoning Gemini QC and reviewer `expected` text.
- **Fix:** Pass `input.entityCode`; resolve prop/costume/location by asset entity; `assertPacketIdentityMatchesAsset` on every `getQcPacketForAsset`.
- **Active skill:** `plugin/eros/skills/qc-judgement/SKILL.md` loaded by `eros:qc-reviewer` (`apps/production/src/qc/claude-code/session-profile.ts` → `Skill(eros:qc-judgement)`).
- **Corrected batch:** `prj_1147_opus_reqc_corrected_2026-12-21_fa04e454` (`packetRevision: entity_code_fix_v1`) — 9 eligible later-stage images; run log `outputs/PRJ_1147_CALL/prj-1147-opus-reqc-corrected-run.log`.

## Authentication

- Method: **login** (`EROS_CLAUDE_AUTH=login`, no `--bare`)
- Existing VM login reused: yes (preflight passed)
- Reviewer: `eros:qc-reviewer` via staged `plugin/eros`
- Model: **claude-opus-5-5**
- Batch: `prj_1147_opus_reqc_2026-12-21_345021c2`

## Gallery

- Local: http://127.0.0.1:4210/prj1147
- Public: <tunnel-url>/prj1147

## QC execution (append-only)

- Historical Gemini `qc.json` files: **preserved** (integrity verified in preflight)
- Claude submissions: `qc-verdict-submissions/` with `reviewerMode=claude_code_opus`
- Images attempted (this batch): in progress
- Images succeeded (Claude session ok): in progress
- Claude QC cost (batch): $—
- Total provider ledger (project): $8.78419750

## Stage pass/fail (Claude submissions, this batch)

```json
{
  "character_design": {
    "pass": 4,
    "fail": 0,
    "pending": 0
  }
}
```

## Genuine failures (sample)

- (none yet or batch still running)

## Repair

- Repair ladder for Claude failures: use `scripts/production/prj-1147-opus-repair-failures.ts` after QC batch completes.
- Unresolved assets and G1 readiness tracked in `full-lookdev-summary.json` and gallery **Effective** column.

## G1 readiness

- Not auto-approved. World Bible rev **57**, checksum `d5f5cb7b9fb9aa5a7715cfee8375573198dbcc686cb9e98e579e61b08bfd674d`.
- **161** inferred decisions remain unapproved working choices until human G1.
