# Image pipeline architecture

Independent local pipeline for Harsha’s image module. It does not call the Eros Production API, Asset Manager, or a database. The plugin definitions live under `plugin/eros/` so they can later merge into the single shared `eros` plugin.

## What this process owns

Rishi’s fixtures supply character, costume, prop, location, scene, and shot facts. Charith’s fixtures supply keyframe requirements. This pipeline turns those records into still images, QC reports, and asset manifests. It does not invent story decisions or video-model choices.

## Components

```mermaid
flowchart LR
  fixture[Project fixture JSON] --> coordinator[Image production coordinator]
  coordinator --> designer[Character designer]
  coordinator --> sheet[Reference sheet maker]
  designer --> prompts[Prompt recipes]
  sheet --> prompts
  prompts --> provider[Nano Banana provider]
  provider --> store[Filesystem asset store]
  store --> qc[Image QC reviewer]
  qc --> store
  store --> gallery[Gallery and handoff JSON]
```

The coordinator chooses a deliverable workflow. Each workflow builds a versioned prompt, calls the provider, stores bytes and metadata, then asks QC to judge the pixels. QC does not receive the generation prompt.

Agents are typed workflows with a role, a schema, and tools. There is no extra agent framework. Claude plugin markdown in `plugin/eros/` is the behaviour contract for the later shared plugin. The TypeScript in `src/` is the deterministic runner for this prototype.

## Provider

`ImageProvider` has one implementation, Nano Banana, plus a mock. The live client uses the Interactions API. See `docs/providers/nano-banana.md`.

## Storage

`outputs/<projectId>/` holds:

- `manifest.json` — asset index
- `ledger.json` — paid-call count
- `assets/<assetId>/image.png`, `prompt.txt`, `metadata.json`, `qc.json`
- `executions/*.json`
- `gallery.html`

Asset records include id, project, deliverable, entity code, prompt version, model id, reference asset ids, time, dimensions, MIME type, path, QC status, and revision. Approval is a separate field and starts as `pending`.

## QC

Deterministic checks read pixels: file decode, dimensions, aspect ratio, and near-blank detection. Burned-in text is reported as not measurable in this build.

Visual checks are a separate inspector. The default inspector does not pretend it can see identity; those items return `not_visible` and the verdict is `needs_person`. Tests inject an inspector that looks at pixels. A person approves the canonical identity with `npm run eros -- approve` before a reference sheet can be made.

Repair is bounded by `STILL_IMAGE_REPAIR_POLICY.maxAttempts` (default **3** total generations: initial + up to two targeted regenerations). `buildTargetedRepairPrompt` builds the correction; identical prompt retry is disabled (`targetedRegenOnly`).

## Cost ledger

Live calls reserve budget in `outputs/<project>/provider_calls.json` before the provider request. Prices come from `data/pricing/gemini-image.json`. Estimates, confirmed charges, and unknown bills stay in different fields. This JSON book is the local stand-in for `eros_v2.provider_calls`. It is not the production database. Details are in `docs/cost-tracking.md`.

## Stack

TypeScript on Node 22, Zod, the filesystem, and `fetch`. No image-generation SDK was added, so the HTTP contract stays aligned with the docs read on 14 December 2026.
