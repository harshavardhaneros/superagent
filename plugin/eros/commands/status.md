---
description: Shared status for one project - each stage's passed, failed and blocked deliverables, the gate state (G1/G2/G3), and the spend so far. Read-only. Usage /eros:status <PROJECT>
argument-hint: <PROJECT>
---

# /eros:status

Show where `$ARGUMENTS` is, without making anything.

1. `npm run eros -- status` gives the saved assets per deliverable type, with QC and lineage.
2. `npm run eros -- costs` gives the paid-call ledger and the QC ledger.
3. Report per stage, in pipeline order:
   - look dev: designs, views, expressions, costumes, props, locations, scene keys;
   - storyboard frames;
   - keyframes.
   For each stage, give accepted (QC pass and current) / failed / stale / blocked counts.
4. Report the gate state (G1 locked or not), and what the next stage is waiting for.

This command only reads. It never generates, approves or retries.
