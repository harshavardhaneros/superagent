# Look development gaps

The local runner now builds Mira's design options, separate views, script expressions, one costume reference, and a Kling Element source list. It is not the production server.

`eros_module2_image_generation_playbook.md` was not in this workspace or in the two uploaded repositories, so it was not used.

## What production has that this runner does not

- Studio is the approval UI. This runner has a local review page at `npm run eros -- review`. It is labelled as not Studio. Decisions are written to the local asset manifest and `review-audit.jsonl`.
- Production API holds vendor keys, the pay-once ledger, and the job queue. This runner keeps a local JSON ledger and refuses a paid call until `NANO_BANANA_ALLOW_PAID` and `--confirm-paid` are set.
- Production image handoff is an MCP tool on the existing production server (`set_reference_handoffs`, `reserve_external_image`, `verify_card_image`). This runner does not call that server and does not add a second one.
- Checkpoint 1 in production covers characters, costumes, props, locations, and voices. This runner can approve character views and the Day 1 costume. Props, locations, and voices are not generated here.
- Asset Manager storage is Google Cloud Storage with signed links. Files here stay under the local output directory.
- ViMax selects a candidate with a vision model. This runner recommends from QC status and the readable-mole rule, then waits for a person.

## ViMax patterns used

- A character record is split into fixed facts, unspecified design, costume, and story changes.
- Front is generated from the approved concept. Three-quarter, back, and profile also receive that front image.
- `character_portraits_registry.json` records the current assets. Approving a different concept marks the old views, expressions, and costume stale.
- Best-of-three recommends one option and does not approve it.
- One provider request is still one planned image. Extra image blocks in a response are saved, but the request does not ask for a count.
