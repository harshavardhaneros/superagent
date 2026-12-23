# EROS — THE LAST LETTER 25-image Opus v2_simple re-QC readiness

**Date:** 2025-12-18  
**Execute authorized:** **NO** (preparation only)  
**Historical batches/submissions:** Unchanged

## Inventory (post-migration, `lineage: current`)

| Stage | Count | Checklist version | Semantic items |
| --- | ---: | --- | --- |
| Character design | 6 | `character_design_v2_simple` | `design_matches_character_brief`, `no_major_visual_defects` |
| Reference views | 9 | `reference_view_v2_simple` | `requested_view_match`, `character_identity` |
| Expressions | 10 | `v2_simple` (`expression_set`) | `character_identity`, `requested_expression_present` |
| **Total** | **25** | Task-specific v2_simple family | No v1 / generic fallback |

Selection path: `resolveTaskQcMetadata` → `getQcPacketForAsset` → Opus packet (`prepareReQcEvaluation`).

## Dry-run manifest (canonical)

| Field | Value |
| --- | --- |
| Batch ID | `tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de` |
| Path | `/devwork/harsha/super_agent/outputs/THE_LAST_LETTER/claude-opus-reqc/tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de/batch-manifest.json` |
| Pointer file | `outputs/claude-opus-reqc/tll_v2_simple_reqc_dry_2026-12-18T06-54-47-074Z_fad687de-manifest-path.txt` |
| Kind | `dry_run_manifest` |
| `executeAuthorized` | `false` |

Regenerate (no paid calls):

```bash
npm run reqc:dry
```

## Packet readiness summary

| Metric | Count |
| --- | ---: |
| Assets in scope | 25 |
| `dryRunReady` (packet + images + checklist validated) | **22** |
| Blocked (technical hard gate) | **3** |
| `liveExecutionEligible` on this host | **0** (Claude runtime not ready without auth env) |

### Blocked assets (technical — `no_watermark`)

| Asset ID | Character | Stage | Deliverable |
| --- | --- | --- | --- |
| `ast_1fec3a06-8271-4556-84d4-f2dfa502a696` | Kavya Raman | design | `character_design` |
| `ast_071b82de-0812-42e6-b94a-32443c48cb05` | Kavya Raman | design | `character_design` |
| `ast_251a555c-db75-4bf3-92ce-c37c45712663` | Kavya Raman | three_quarter | `character_reference_sheet` |

These remain in the manifest with `status: blocked_technical_failure`. A live re-QC run should either repair/replace assets or explicitly waive technical gates — **out of scope for this migration task**.

### Ready assets (22)

All non-blocked assets have non-empty `packetId`, `pictureDelivery` metadata, correct checklist versions, reference hashes where required, and `expectedMcpTools`: `eros_qc_get_packet`, `eros_qc_submit_verdict`.

## Claude Opus readiness (host)

| Requirement | Status |
| --- | --- |
| `eros:qc-reviewer` agent | Present in `plugin/eros/agents/` |
| Model `claude-opus-5-5` | Configured in `qc/claude-code/opus-model.ts` |
| MCP tools | `eros-qc-mcp.ts` (packet, pictures, verdict) |
| Runtime | Set `EROS_ALLOW_CLAUDE_CODE_QC=1` and API key **or** `EROS_CLAUDE_AUTH=login` |
| Budget | Live execute requires explicit budget authorization in execute scripts (not enabled here) |
| Generation prompts to reviewer | Excluded by packet builder (verified by existing tests / packet shape) |

**No Claude Opus inference was executed** during preparation.

## Integrity

- `integrityBefore` / `integrity-after-prepare.sha256` in batch dir snapshot historical `qc.json` and submission files.
- No new submissions written; no assets marked reviewed.

## Authorization gate

System is **ready for a separately authorized live re-QC** for **22/25** images once:

1. Host Claude runtime is authenticated (`claudeOpusDryRuntime().ready === true`).
2. Operator authorizes budget for batch execute.
3. Operator decides policy for the **3** watermark-blocked Kavya assets.

Do **not** run execute until explicit authorization after this report.