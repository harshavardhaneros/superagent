# Final independent QC

Independent visual QC did not run. Programmatic QA, the repair ladder, the packet, the validator, the gates, and the review page are in place. The three expressions stay `needs_person` and pending. Costume stays blocked.

## Assignment status

`eros_module2_image_generation_playbook.md` and `EROS_Image_Generation_Plan.md` are not in this project. `Harsha_Image_Generation.pdf` and `How Our AI Makes a Movie.pdf` are present. `pdftotext` returned no extractable text from the first PDF, so the acceptance list used here is the one in the QC completion request.

| Requirement | Status |
| --- | --- |
| Programmatic decode, size, aspect, blank, text, watermark | Implemented and measured on the three stored PNGs |
| Lab statistics and colour temperature | Measured. Colour compliance stays unavailable because no scene key exists |
| Independent visual QC | Not executed |
| Repair ladder with a hard cap and no lost-response retry | Implemented. No repair call was made |
| Seeded-flaw 85% / 15% | Not calculated. No reviewer answers exist |
| Workflow gates | A missing, stale, failed, or `needs_person` QC result does not start costume. Human approval stays separate |
| Hosted page | http://127.0.0.1:4173/ |

## Reference files

From `superagent-v2multi-main.zip`: `production/docs/qc-v2.md`, `production/apps/production/src/qc/packet.ts`, `review.ts`, `current.ts`, `production/apps/production/src/workers/qc.ts`, `production/apps/production/src/rules/qc-verdict.ts`, `production/apps/production/src/mcp/tools/qc.ts`, `production/plugin/plugins/eros/agents/qc-reviewer.md`, `production/plugin/plugins/eros/skills/qc-judgement/SKILL.md`, and `references/lessons.md`.

Film verdicts were not copied. This project keeps `pass`, `fix`, `fail`, and `needs_person`. No second MCP server was added.

## Reviewer

`plugin/eros/.claude-plugin/plugin.json` names the plugin and selects no model. `src/` has no caller that starts a plugin agent or attaches images to one. Gemini vision is a paid call and was not authorized. Ollama and llama.cpp were not used. No GPU was used.

The payload builder can attach target bytes, reference bytes, and labelled face crops. `reviewerHostStatus()` returns `reviewer_unavailable` and does not invent answers.

## Programmatic results

All three files are readable 864×1152 PNGs. Aspect ratio passes 3:4. They are not blank. Margin text and corner watermark checks pass. Colour compliance is unavailable.

| Expression | Lab L,a,b | Temperature |
| --- | --- | --- |
| Neutral | 46, 3, 4 | mixed |
| Just noticed | 46, 3, 4 | mixed |
| Looking down | 46, 3, 5 | warm |

## Packets and stored verdicts

Built from the stored files. Approval records and stored QC files were not rewritten. These are not new visual verdicts.

| Expression | Asset | Packet | Stored QC | Approval |
| --- | --- | --- | --- | --- |
| Neutral | `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5` | `2a9b74b4c477f2a06a6088f6719211126d68eb422b2761ab8d5250f85030052e` | `needs_person` | pending |
| Just noticed | `ast_23396880-3563-41c2-b7e6-8b4808f88eee` | `f594e93f85200d101a13a8727a32508567fb1611b35f1b88a27ad2afeb661c90` | `needs_person` | pending |
| Looking down | `ast_a0c87005-b086-4b34-a4ed-a724eee98587` | `cae4be9c278d7297bf6bd7e81164cf69ab5fae79a69a062bf9d4a67e887e1e97` | `needs_person` | pending |

Semantic identity, expression, and gaze were not judged from the pictures.

## Calibration

The scorer refuses to emit detection or false-failure rates unless a reviewer actually returned answers. The older pixel-drawing suite is labelled deterministic and is not the 85% semantic target. Seeded categories reserved for a real review: mirrored mark, wrong costume, older-looking child, extra person, unwanted text.

## Repair ladder

Order: repeat the same request once, revise the prompt or references, targeted edit, other model, then `needs_person`. A lost response is not retried. Edit and the other model are not configured, so the ladder stops before those calls. Nothing was generated or edited.

## Tests

`npx tsc --noEmit` passed. Focused tests passed, 44 of 44. The scorer test that feeds sample answers is a unit test of the arithmetic. It is not a visual calibration.

## Cost and hardware

Paid API calls: 0. GPU: not used. Images were not generated.

## Remaining decision

Authorize one image-capable reviewer that can receive the packet images. Until that exists, independent visual QC, the three expression verdicts, and the 85% / 15% calibration cannot be completed. Costume and later deliverables stay blocked.
