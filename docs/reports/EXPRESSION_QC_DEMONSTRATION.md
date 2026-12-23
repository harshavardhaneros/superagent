# Expression QC demonstration

One paid review request was sent. It did not produce a verdict. The other two expressions were not sent. Nothing was retried.

## What ran

Model: `gemini-3.5-flash`.

Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent`.

Route: global Gemini Developer API, standard tier. Not Nano Banana. Not Vertex regional pricing.

The corrected worst case before the call was $0.29088 for three requests with a 2× margin. That is under the $2 cap. The quote uses the official standard rates of $1.50 per million input tokens and $9.00 per million output tokens, including thinking. Each request was capped at 2,048 output tokens and a 512-token thinking budget. Eight images were priced at 1,120 tokens each.

The first request was the neutral expression `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5`. The HTTP call returned, and the body did not match the checklist schema. The script threw before it stored provider usage, so the billed token count is not in this repo. No QC file was rewritten. The just-noticed and looking-down requests were not sent.

## Stored state

| Expression | Asset | QC | Approval |
| --- | --- | --- | --- |
| Neutral | `ast_d7b28f9a-bf52-4640-aa68-653f84e66ba5` | `needs_person` | pending |
| Just noticed | `ast_23396880-3563-41c2-b7e6-8b4808f88eee` | `needs_person` | pending |
| Looking down | `ast_a0c87005-b086-4b34-a4ed-a724eee98587` | `needs_person` | pending |

There is no new item-level visual evidence. The earlier `not_visible` semantic answers remain. Human approval was not changed. The generation ledger `provider_calls.json` was not changed. Costume stays blocked because none of these expressions has a current QC pass plus approval.

## Parser

The raw response, usage metadata, and HTTP body were not saved. Nothing in the project or the terminal log contains them. No usage or cost has been invented.

The stack trace is enough to locate the failure. `JSON.parse` succeeded, then `parseVisionReview` rejected the object because it was not `{ checks: [{ item, answer, evidence }] }`. The failure happened before `usageMetadata` was copied. Thought text was also joined into the same string, so a thought object could be the value that failed the schema.

The adapter now stores the raw answer text and `usageMetadata` before parsing. It ignores thought parts, accepts `checks` or `answers`, and accepts `verdict` / `result` / `status` plus a numeric confidence string. A truncated body, a short evidence string, an unsupported answer, or `MAX_TOKENS` stays a rejection. None of those become a pass. The server validator is unchanged.

## Prepared retry, not sent

Neutral is prepared and not sent. Packet `2a9b74b4c477f2a06a6088f6719211126d68eb422b2761ab8d5250f85030052e`, revision 1. The request has the target, four approved views, and two face crops. Seven images. Quote **$0.0358425**. The stored expression does not list the canonical design file as a reference, so that file is not in this request. The generation prompt is not included. Sending still requires `QC_PILOT_CONFIRM=send`.

## Cost

Actual first-call cost: unknown. Held against the $2 cap at the pre-send ceiling of **$0.04848**, which is higher than the reconstructed seven-image quote. Remaining cap: **$1.95152**. The corrected neutral quote plus a 2× margin is about $0.072 and fits in that remainder.

## Tests

No-cost typecheck passed before the call. Mocked unit tests do not count as this visual review.

## Page

http://127.0.0.1:4173/ still reads the stored `needs_person` state.

## Not done

Calibration was not started. No later image stage was started. GPU was not used.
