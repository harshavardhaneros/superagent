# Meera character workflow demonstration

Meera is a mock demonstration character. She is not a production character. Every image under `outputs/MEERA_DEMO` is a painted test PNG labelled `MOCK — NOT A REAL GENERATED IMAGE`. The run used the mock Nano Banana provider. It made 14 mock generations and zero paid calls. It does not prove visual identity, visual QC accuracy, or Nano Banana 3 image quality.

No costume, prop, location, scene key, storyboard, or keyframe was generated. `outputs/MEERA_DEMO/g1.json` was not written.

The unattended script called `recordReviewDecision` with the reviewer name `reviewer` so the sheet could be generated. That is a stored decision from the script, not a person clicking the review page. Expression approvals remain pending.

## What the mock exercised

1. Three hero design options, none selected by the generator.
2. Comparison recommendation `ast_36adbaca-3516-46a0-bf08-a3f0858079dc` (`waves-tucked-own-right`). The script selected a different option, `ast_c0777ab4-84fe-4840-8451-ea0d6e468bb1` (`off-centre-part`).
3. Front, three-quarter, back, and profile views, each referencing the selected design.
4. Element-source record with those five inputs and `g1Locked: false`.
5. Five expression ids: neutral, happy, sad, angry, surprised. Each used the four approved views as references.
6. Technical checks and an independent `qc-reviewer` packet with no generation prompt.
7. Angry was given a failed `expression_match` answer. The runner then made one same-request retry and one revised-prompt retry. The third angry asset is QC `fail` with workflow state `needs_person`. Targeted edit was not called. Another model was not called.
8. The expression manifest lists `angry` as unresolved, so the expression set is not complete.
9. The advance result is `paused_for_expression_review`. Costume was not started.

Designs and sheet views are QC `fail` with workflow state `needs_person` because required checklist items are not fully checkable on these mock pictures. Human approval of the selected design and the four views did not change those verdicts to `pass`.

## Persisted assets

| Asset | Type | QC | Workflow | Approval | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `ast_c0777ab4-84fe-4840-8451-ea0d6e468bb1` | design, selected | fail | needs_person | approved by `reviewer` | `2dc531c8696e5aa49c19e09b71f8c9dc7bf406ebfd268fc2cb3311109a68c7a8` |
| `ast_36adbaca-3516-46a0-bf08-a3f0858079dc` | design, recommended | fail | needs_person | pending | `f6f6673af444d7321276f37adba2c0bf28431a29986a92ee5eb08abf9de4a5a3` |
| `ast_f6b79421-c983-48c0-a639-e98c3dd0ecb1` | design | fail | needs_person | pending | `b06a0e6b4b8b4eebf78f22e0d12ae07440a33397a4b554c89462cb7f82099acf` |
| `ast_6c128a97-1e4f-49e2-81e4-e2b66543c1f1` | front | fail | needs_person | approved | `7e5f233048eac7f17dc801012c5b3a3c88bcf6b58a6b7eac4849b26daa08b464` |
| `ast_47acd860-daf0-46f3-a4d5-adc7e99bb1cc` | three-quarter | fail | needs_person | approved | `fd90aded5b365b9ea215f056e61d96f2b5897562068826cb03e9037511e17d2e` |
| `ast_b42fe981-ea43-4bb6-9c55-4a2fb7606e17` | back | fail | needs_person | approved | `077c3cfbb2701c893d670f9f4930ab4e0e17b3422dfd7c93f1a0c54198b67c92` |
| `ast_6953f0bd-f088-4552-8414-19e40dc2dcab` | profile | fail | needs_person | approved | `39a927ec4058cf49e68be600fe77d49724bb616003464f87fed82f95a38c6d04` |
| `ast_cc0deb0b-33df-4246-968a-1f728dc12af4` | neutral | pass | clear | pending | `6c2e309ef41b2bdc4e4de17fe2282b0a5ccc12d5b163cc3944a72a8aabd32c2b` |
| `ast_8c2c369a-e24d-4240-bdb3-75bce8319111` | happy | pass | clear | pending | `22742a00a035e9235001720054569480c4d46287472898bfda3910c33afe4d3b` |
| `ast_f9f72d40-adfe-46fa-bb70-fabcb8238410` | sad | pass | clear | pending | `4652647798d08ff81df07402170db8adde431ae35f74a05728aaf9e9cdde2d5a` |
| `ast_645cfe91-71a8-4b91-bb93-f7ddcb379135` | angry, original | fail | clear | pending | `11f9584c9614aed89e748a07e59a681a0fd07ca521cca3ec8639212818971c70` |
| `ast_17bf80c2-07d3-4568-b389-d505349ff853` | angry, same request | fail | clear | pending | `a8fcff83f0a8331a7a2c234912bc29dfb876c6cefc9219b4ee07e465a3e13e10` |
| `ast_d233b1c1-0af8-48de-9afc-e7bda3ac62ad` | angry, revised prompt | fail | needs_person | pending | `72910b893c101498da7525d1d0dc5c0575f63cab89f016b5da97270a197be471` |
| `ast_0779da77-a91d-47b7-bae3-358e38077566` | surprised | pass | clear | pending | `2421a35977a3efdb657bb515e7dddf3bc75c2d05148a7be5e1543bcc1d75920b` |

Stored reviewer on these reports is `qc-reviewer`. Overall verdicts are `pass` or `fail`. The terminal angry report keeps verdict `fail` and workflow state `needs_person`.

Element sources are the selected design plus the four views, in `outputs/MEERA_DEMO/element-sources/MEERA.json`.

## Tests

`npx tsc --noEmit` completed with no errors.

`npm test` (`node --experimental-strip-types --test tests/unit/*.test.ts tests/integration/*.test.ts`) reported 135 tests, 135 passed, 0 failed.

## Real generation proposal

Do not send this. The FIRST_LIGHT_DEMO ledger has 11 succeeded calls and `maxCalls` 11. Remaining call slots are 0. Dollar headroom is about $4.59176 of $5, which is not usable while the call cap is full. `maxCalls` was not changed.

A complete Meera still set, with no repairs, would be 12 Nano Banana 3 calls at 1K:

| Call | Count | References | Estimated each | Reserve each | Estimated total | Reserve total |
| --- | --- | --- | --- | --- | --- | --- |
| Hero designs | 3 | 0 | $0.03360000 | $0.04032000 | $0.10080000 | $0.12096000 |
| Sheet views | 4 | selected design | $0.03528000 | $0.04233600 | $0.14112000 | $0.16934400 |
| Expressions | 5 | four sheet views | $0.04032000 | $0.04838400 | $0.20160000 | $0.24192000 |
| Total | 12 |  |  |  | $0.44352000 | $0.53222400 |

Expected outputs: 3 designs, 4 views, and 5 expressions. The selected design is the reference for every view. The four approved views are the references for every expression.

Independent QC, if later authorized, is a separate `gemini-3.5-flash` text review, not a Nano Banana call. Using the existing ceiling quote (3,000 text tokens and the assumed output budget):

| Packet | Images | Ceiling each | Count | Ceiling total |
| --- | --- | --- | --- | --- |
| Design | 1 | $0.029220 | 3 | $0.087660 |
| View | 2 | $0.030900 | 4 | $0.123600 |
| Expression | 5 | $0.035940 | 5 | $0.179700 |
| Total |  |  | 12 | $0.390960 |

Combined proposed spend for that successful path is about $0.834480 in estimates, of which $0.532224 must be reservable on the generation ledger before any image call. The ledger cannot reserve the first call.

If a required expression fails QC, the supported ladder can add at most two more Nano Banana calls for that expression (same request, then a revised prompt) before `needs_person`. Those calls are not included above and are not authorized.

## Blockers

- The generation ledger has no free call slot, so real Nano Banana 3 images were not requested.
- Mock QC `pass` values come from the test reviewer, not from looking at a real face.
- Targeted edit and an alternative model remain unavailable.
- G1 is not locked.
- The angry expression is unresolved, so the expression set is not complete.
- Meera is not approved as a production character.
