# Pipeline plan

This is the plan for the whole image pipeline in this workspace. It describes what we are building, what we refuse to build here, and the order of the work. Status of the current slice is in `docs/plan.md`.

## What this pipeline is

Harsha’s module turns a film’s written records into still images. Rishi supplies the world: characters, costumes, props, locations, scenes, and shots. Charith supplies which keyframes a shot needs. This pipeline does not invent story and does not choose a video model.

One project fixture is the input. `fixtures/first-light-demo/project.json` is the demo: character MIRA, costume `MIRA_DAY_01`, prop `PROP_OLD_PHONE`, location `LOC_SMALL_APARTMENT`, scene `SC001`. The records are fictional.

Each still is its own workflow. We do not generate the whole film in one batch.

## How one still is made

1. The coordinator receives a deliverable name and picks one agent.
2. The agent builds a versioned prompt from the fixture. The prompt names each reference image and what that image is for.
3. A live call reserves money in the cost ledger before any provider request.
4. Nano Banana returns image bytes. The mock provider does the same job in tests without a network call.
5. The filesystem store saves the image, the prompt, and the metadata.
6. QC judges the pixels. It does not see the generation prompt.
7. The verdict is `pass`, `fix`, `fail`, or `needs_person`. A person approves the image separately. Nothing auto-approves.

Repair is bounded. Character design may try one targeted correction, then stop. The hard cap is four attempts.

## Who does what

| Step | Agent | Rule |
| --- | --- | --- |
| Route the deliverable | Coordinator | Unbuilt steps return “not implemented”. They do not invent an image. |
| Face and full body | Character designer | First portrait. Approval stays pending. |
| Turnaround sheet | Reference sheet maker | Runs only after a person approves the identity image. That image is Image 1. |
| Expressions | Expression maker | Approved face is Image 1. |
| Costume | Costume designer | Approved face plus the costume record. An edit names one change. |
| Prop | Prop designer | The prop record. A sheet is a separate recipe from a single prop. |
| Empty room | Location designer | One viewpoint. No sheet, grid, or collage. |
| Same room, different light | Scene designer | Image 1 is the location. Light and time change. Layout stays. |
| Shot frame | Storyboard maker | One frame per shot that needs an image. |
| First, middle, last still | Keyframe maker | Stills only. No video model. |
| Small change to a frame | Frame patch | Image 1 is the base. One change. Everything else stays. |
| Judge the pixels | QC reviewer | Does not see the prompt. Does not approve the asset. |

Own-left and own-right are the character’s sides. On a front view, own-left appears on screen-right.

## Provider

Nano Banana only, behind one provider interface. The model id comes from `NANO_BANANA_MODEL`. The default for new work is `gemini-nano-banana-3`. The live client uses the Gemini Interactions API. Vertex mode is reserved and not implemented.

The mock provider is what tests and local runs use. A paid call needs both `NANO_BANANA_ALLOW_PAID=true` and the CLI flag `--confirm-paid`, plus a reservation that fits the budget. Those switches stay off until the key and a spend cap are approved.

## Cost

The cost tracker is frozen. Live calls reserve `estimate × 1.2` before the request. For Mira’s 1K portrait with no reference images, that estimate is $0.0336 and the reservation is $0.04032.

A full token response is `usage_calculated`. That is rate-card math, not a Google invoice. `invoice_confirmed` is written only when a person records an invoice. Missing token fields stay empty. They are not shown as zero. An unresolved call is not sent again. A failed billed call keeps its cost.

The ledger file is `outputs/<project>/provider_calls.json` on this machine. It is not a shared budget across machines. PostgreSQL is later, and the HTTP request will stay outside that database transaction. Rules: `docs/cost-tracking.md`.

## Where files live

- `src/` is the runner: workflows, prompts, provider, QC, store, cost.
- `plugin/eros/` is the agent and skill contract for the single shared `eros` plugin. There is no separate Harsha plugin.
- `outputs/<project>/` holds images, QC, the gallery, and the cost ledger.
- Approval is a field on the asset. It starts as `pending`.

## Order of work

| Milestone | Work | State |
| --- | --- | --- |
| 0 | Schemas, recipes, store, mock provider, plugin notes | Done |
| 1 | Character design through QC and a saved asset | Runner done. Live image waiting. |
| 2 | Reference sheet from an approved identity | Runner done. Live image waiting. |
| Cost | Ledger, reports, recovery, paid-call lock | Frozen |
| 3 | Expression workflow | Recipe exists. Workflow not wired. |
| 4 | Costume and prop workflows | Recipes exist. Workflows not wired. |
| 5 | Location, then a separate scene key | Recipes exist. Colour stats are not stored on the scene key yet. |
| 6 | One storyboard frame per shot that needs an image | Not wired. |
| 7 | Keyframes and frame patch | Recipes exist. Not wired. No video. |
| 8 | Merge into the shared `eros` plugin and Asset Manager | After the Production API exists. |

The next build is milestone 3, on the same runner, with mock tests. Paid images stay blocked.

## What we are not doing in this workspace

- No GPT Image, no second provider, no model router.
- No Production API, MCP, Postgres, or Asset Manager until that platform exists.
- No story changes and no video generation.
- No endless regeneration and no automatic approval.
- No change to the frozen cost tracker unless a real paid call shows a defect.
