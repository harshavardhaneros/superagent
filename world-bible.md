# Stage 3a: the world bible shape

Status: drafted 18 Dec 2026, **to agree with Harsha** before anything is built on it. The world bible is the brief for every reference sheet, costume, prop sheet and scene key his stage makes. The schema is `packages/contracts/src/world.ts`; a worked example from *The Last Projection* is `packages/contracts/examples/world.the-last-projection.json`.

## The rule: every detail says where it comes from

| Source | Meaning | Carries |
|---|---|---|
| `script` | The script says it | `quote`: the script's words (the server checks they are in the script) |
| `writer` | The writer's answer to a question | `by`, `question_id` |
| `director` | A person decided it (e.g. confirmed an inferred choice) | `by`; `from_inference` when it confirms Claude's choice |
| `delegated` | A person left it to the image stage | `by` |
| `inferred` | The script doesn't say and it blocks nothing, so Claude chose the most script-consistent option | `basis`: the evidence used. Not approved |
| `open` | Nobody has said yet | `blocking` (kind and why) and `question_id` when the writer is asked |

**The rule for a missing detail** (from the module spec, changed on 18 Dec 2026, replacing "Claude suggests, the director approves"):
1. **Does it block work?** It does when it changes the plot, a line's meaning, continuity or a later scene, a must-pass QC item, or another module's ability to build the asset (`BLOCKING_KINDS`).
2. **Blocking:** Claude asks the writer ONE precise question (`ask_writer_about_world`): the scene, what is missing or conflicting, and why it blocks. Nothing is invented meanwhile. The server refuses to infer a blocking gap (`blocking_gap`) or to leave it to images. The answer lands in the details by itself, as `writer`.
3. **Not blocking:** Claude records an **inferred** choice with its evidence (`infer_world_detail`). Work goes on with it, but it is not approved:
   - people **confirm** it (it becomes theirs, marked `from_inference`) or change it, on the World page or at **G1 (Look & Voice lock)**;
   - `unconfirmed()` lists what G1 still has to confirm.
4. Script text never changes. An inference is never treated as the writer's or as approved. Only people approve.

**Already settled stays settled.** The bible carries `writer_answers` (everything the writer answered, in stage 2 or here) and `settled` (the breakdown review's decisions). Claude reads them first and never asks again. Before this, stage 3 re-raised the photo's "three men" although the writer had answered it in stage 2, for two reasons:
- the draft builder dropped the answer's fact (field `depicts`);
- stage 3 had no list of what was settled.

Now every breakdown fact lands somewhere (a test checks this), and both lists are passed on.

**Gap report.** For every detail the script doesn't give, the World page (tab *gap report*) and `view().gaps` show:
- the entry and its code;
- the field;
- blocking yes or no;
- the action (`ask_writer` or `infer_and_record`);
- the evidence or the question;
- the status;
- where it is recorded (its path).

A required detail still `open` blocks the hand-off; an inferred one does not.

## What it holds

**Characters**
- `appears`: on screen, voice only, or heard and never seen.
- Age (as said, and in years when known) and a **scale cue**: height in relation to others, so a child never reads older.
- Features: face, skin, hair, eyes, build, height.
- **Marks**: what, where, and **`own_side`**, the character's own left or right. The schema refuses screen-side words ("screen left"). The image is mirrored when they face the camera, so the screen side is worked out per set-up later, at shot planning.
- Handedness.
- **Looks:** one per costume and story day, or per age (`MAYA_SWEATER`, `MAYA_RAINCOAT`). Each lists the scenes it dresses, its costume, hair and make-up, and any condition (damp raincoat).
- An age version (Arjun at 16) is its own character with `variant_of` and what it `inherits`, never merged.
- **Voice brief** for speakers: language, accent, how old it sounds, timbre, pace.

**Locations**
- The set, its parent (the projection room inside the Aurora Cinema), INT/EXT and its scenes.
- **Floor plan:** size, and features (doors, windows, practical lights, furniture, fixtures), each placed in the room's terms ("beneath the projector").
- **Lighting for each time of day its scenes play at:** key light, practicals, colour, weather.
- A grouping location (the police station, whose corridor and evidence room are the sets) needs no plan or lighting of its own.

**Props**
- Description, **markings** exactly ("17" on the key's head) and quantity.

**Style bible**
- Aspect ratio, fps, the look in words, palette, references (never a living person), and standing rules.

**Continuity ledger**
- Per scene and character: state going in and coming out. That covers the look, what they hold, and their condition ("hair wet").
- Each entry carries the quotes that show it.

## Checks (in the contracts package, so both sides run the same ones)

`worldProblems` finds errors:
- a scene where a character is seen with no look, or with two;
- a look code that doesn't start with its character's code, or appears twice;
- unknown scenes;
- a speaker without a voice brief;
- a location missing lighting for a time of day it plays at, or with two lightings for one;
- an unknown parent, or an age version of no one;
- two continuity entries for one scene and character.

`openRequired` lists the required details still open:
- **characters seen on screen:** age, scale cue, face, hair, build, and each look's costume;
- **speakers:** voice language and timbre;
- **sets:** description and key light;
- **the film:** its look.

`handoffProblems` is both lists together: empty means ready for Harsha.

## The example, in short

*The Last Projection*, partly filled:
- **Maya:**
  - Age 29 (script).
  - Two looks: the sweater for SC001, then the raincoat for SC002–SC006, with "still damp" as a condition.
  - Face and skin left to the image stage by the director.
  - Scale cue still open. Build inferred by Claude ("slim, average height"), with its evidence, to confirm at G1.
  - Voice "sounds late twenties": inferred by Claude, confirmed by the director.
- **Father:** voice only, so no looks; his voice brief is still open.
- **Aurora Cinema:** described from the script. Night lighting has the weather from the script ("rain dripping from the broken awning"), but its key light is still open.
- **Projection room:** narrow and dusty, lit by Maya's flashlight, all from the script.
- **The key:** marked "17".
- **The style:** entirely open.
- **The ledger:** shows Maya's hair wet by the end of SC004.

It parses, has no errors, and `openRequired` lists exactly what still has to be asked.

## To agree with Harsha

1. **The fields his sheets need.** Is anything missing, such as wardrobe colour references, or the view list per sheet?
2. **Look codes.** Are `MAYA_RAINCOAT`-style codes fine as the names of his reference sheets?
3. **What counts as required** before he starts (the `openRequired` list).
4. **Hand-off format:** this JSON, read through a tool or an export from the app.

## 3b: the draft and its storage (done 18 Dec 2026)

- **Draft builder (`apps/api/src/world/build.ts`), code only, no AI.** It reads the **locked** breakdown. Only facts whose quotes were found in the script are used, so every `script` detail carries real words; all else is `open`. Facts are routed by meaning:
  - age → age;
  - hair, moustache, build and so on → the matching feature; other visual facts → the description;
  - occupation or identity → a note, not the look;
  - a fact tied to one scene ("hair is wet" in SC004) → the continuity ledger;
  - doors, windows and furnishings → the floor plan; "lit by a fluorescent tube" → practical lighting;
  - markings ("17") → the prop.
- **Looks:** one per costume. Each scene where a character is seen goes to the costume that scene records, stated or carried. A seen character with no costume in the script gets a look whose costume is open, which becomes a question.
- **Continuity:** for each scene and character, they come in as they left their last scene of the same day, and leave holding what the scene's record says.
- **Storage (migration `0011`):**
  - one bible per locked breakdown, checked whole on every change;
  - every change logged (`world_changes`);
  - director questions reuse the question loop, with `audience = director` and the detail paths they cover.
- **Paths:** every detail has a readable address (`characters/MAYA/features/build`, `locations/LOC_X/lighting/night/key`).
- **People decide** (`POST /api/app/projects/:p/world/decide`):
  - `answer`: their own value. Overriding the script keeps the script's words in a note.
  - `approve`: Claude's suggestion becomes theirs, marked as suggested.
  - `delegate`: left to the image stage.
  - `reopen`: back to open. What the script says can't be reopened, only overridden.
  - A director question closes once every detail it asked about is decided.
- **A newer bible keeps people's decisions** (after a re-read or a revised script).
- **The real one:** *The Last Projection* (`PRJ_PROJECTION_V3`) has 48 details from the script with their quotes and 132 open, 40 of them required. No errors. Maya has two looks (the sweater for SC001, the raincoat for SC002–SC006).
- **Tests:** `test/unit/world-build.test.ts` (8), `test/integration/world.test.ts` (5).

## 3c: Claude's side (done 18 Dec 2026)

- **Tools** (`apps/api/src/mcp/tools/world.ts`, rules in `src/world/service.ts`):
  - read: `get_world` (overview, every open detail with its path, whether it's required, and whether it has a suggestion or question) and `get_world_entry` (one entry in full, with the breakdown's facts);
  - write: `add_world_detail_from_script` (quote checked against the script), `suggest_world_detail` (open details only, and it decides nothing), `ask_director` (grouped; each detail in one open question; at most 15 open), `add_mark` (own side, quote), `add_plan_feature` (quote), `set_continuity` (the scene's words).
- **Claude can't decide.** A person's decision is refused (`decided_by_person`), and there is no decide, approve or delegate tool. Every change Claude makes is logged as Claude's.
- **Director questions stay separate:** they're kept out of the writer's panel, the Studio sync, and the breakdown's lock rules.
- **Plugin:**
  - the `world-bible` skill: steps, rules for good suggestions (concrete, grounded in the script, never a real person, no stereotypes, respect what the story hides), worked examples from *The Last Projection*;
  - the `world-entry` subagent: one entry at a time, in parallel;
  - `/eros:world <PROJECT>`.
- **Tests:** `test/integration/world-claude.test.ts` (6).
- **Not yet run live:** waits for the World page (3d), so the director can act on the questions in the same check.

## 3d: the World page, and the first live run (18 Dec 2026)

- **World page (`apps/web/src/pages/project/World.tsx`), step 3 in the sidebar:**
  - a Build button once the breakdown is locked;
  - a readiness bar (required details settled), with the `/eros:world` command;
  - **Questions for the director**, each listing its details;
  - tabs for characters (features, looks, voice, marks), sets (description, floor plan, lighting per time of day), props, style and continuity;
  - every detail shows its source (the script's quote, the director, left to images, open) and Claude's suggestion with its reason. An editor uses **Approve / Answer / Leave to images / Reopen**;
  - "Only what needs a decision" hides what is settled.
- **Live `/eros:world` on *The Last Projection*** (one run, $5.76, 4 min, nothing refused):
  - **added:** 7 details from the script (48 → 55), 18 set features and 21 continuity fixes, each with its quote;
  - **suggestions:** 105 of the 125 open details. It skipped on purpose what the story hides (the unseen woman's face) and what the script gives no basis for;
  - **questions:** 11 grouped ones (one per character, three for set lighting, one for style);
  - **decided nothing:** zero director or delegated details. All 105 suggestions are logged as Claude's;
  - **flagged 7 script problems** for a person, among them: the photo's "three men" against four names; Arjun called "Inspector" twenty years ago at 16; the brass key left in the drawer lock in SC003 that later comes out of Maya's pocket; the "jacket pocket" on a raincoat.

## 3e: infer or ask, as the spec says (18 Dec 2026)

- **Contracts:** sources `writer` and `inferred`; `blocking` on open details; `writer_answers` and `settled` on the bible; `confirmInferred` and `unconfirmed`.
- **Server (`src/world/service.ts`):**
  - `infer` (refused on a blocking gap, or on a script, writer or person's detail);
  - `askWriter` (one question, at most 10 open per project, never twice for the same detail; shown in the writer's Questions panel like stage 2's);
  - writer answers applied by themselves on the next read or write;
  - `refresh` (the writer's answers, the review's decisions, and script facts for still-open details, overriding nothing);
  - `adoptSuggestions` (old suggestions become inferred choices, and open director questions close, with no Claude cost);
  - `decide` gains `confirm`;
  - `view` adds `unconfirmed` and `gaps`.
- **Draft builder:** no fact is dropped any more. A prop's "depicts" goes to its description; how it is used goes to a note; a set's other facts go to a note.
- **Claude's tools:** `refresh_world`, `apply_writer_answer` (carries a writer's answer into a detail that still says otherwise, keeping the answer in the note), `infer_world_detail` and `ask_writer_about_world` replace `suggest_world_detail` and `ask_director`. The skill, subagent and `/eros:world` follow the rule above.
- **World page:**
  - inferred details show their evidence, with **Confirm / Change / Leave to images / Reopen**;
  - blocking gaps show what they block and wait for the writer;
  - a panel of what is already settled, and the gap report tab;
  - a button turns old suggestions into inferred choices.
- **Tests:** `world.test.ts` in contracts (+4), `world-build.test.ts` (no fact dropped), `world-claude.test.ts` (infer, ask the writer, the answer lands, confirm, refresh, adopt).

## 3f: flashbacks and other timelines (18 Dec 2026)

Before this, nothing in the pipeline knew what a flashback was. Present-day costumes, wet hair or a cracked watch could carry into a flashback, and a set had one description for every era.

- **Heading (2b):** words that name a timeline are kept apart from the place (`timeline_raw`), so they no longer end up in the location's name: FLASHBACK, FLASH FORWARD, DREAM SEQUENCE, a year, "25 YEARS AGO", "FLASHBACK, 22 YEARS EARLIER", "RETURN TO PRESENT". "20 YEARS LATER" stays a time jump in the present.
- **Reading (2c):** the roster lists every scene not in the present (`scene_timelines`: the kind and when it is, as the script says). A flashback scene gets its own story-day number. Someone seen at a clearly different age there is an age version (`variant_of`), even under the same name. A photo or a memory told in dialogue isn't a flashback scene.
- **Breakdown (2d):**
  - each scene may carry `timeline` (the heading's word wins; otherwise the reads' majority, queued as `timeline_inferred` for the review);
  - costumes never carry across timelines;
  - someone seen in another timeline under their present-day entry is queued as `timeline_age` (an age version?);
  - Claude corrects a timeline with `set_scene`, which needs evidence.
- **World bible:**
  - `eras` lists the other timelines (FLASHBACK_1 …), one per remembered moment;
  - a look belongs to one era: a costume the breakdown listed across eras is split, and the other era's part is left open;
  - continuity never carries across eras;
  - a set gets lighting per era and time of day (`lighting/day@FLASHBACK_1/key`), plus a description for each other era it plays in (`eras/FLASHBACK_1/description`, from that era's scene facts);
  - the style gets an entry per era (`style/timelines/FLASHBACK_1/look`).
- **New checks:**
  - `look_across_timelines`: a present-day look dressing a flashback;
  - `era_missing`: a set in another era with no description for it;
  - `unknown_era`;
  - lighting is checked per era.
  - The era description of a set is required.
- **Skills:** the review skill handles `timeline_inferred` and `timeline_age`. The world skill keeps the present out of flashbacks and records must-pass checks with their quotes.
- **Tests:** contracts (+3), structure (+8 headings), breakdown (+4), world draft (+5).
- **Live checks (18–19 Dec)**, in `runs/timeline-check/` next to the repo, with keys in `fixtures/scripts/keys/*.timelines.key.md` and scorers in `test/eval/score-*-timelines.py`:
  - *The Watchmaker's Key* (`eros_all_tools_test.fountain`): stage 2 after Claude's review and lock, plus the code-built bible, **15/15**. Its notes state the flashback, so this checks that a stated flashback flows through. Claude's review moved the flashback to "day 1" (the script's own marker for the flashback's day); keying continuity by timeline, when and day is what keeps the present out of it.
  - *The Name in the Box* (`astra_hard_b`): stage 2 (reading and code, before Claude's review) **6/6**; the code-built bible **6/6** (checked offline: `test/eval/rebuild-offline.mts`). This covers the same set used in the present and the flashback, the adult as a voice only over the flashback, and the scar only at the present age.
- **Bugs those runs found, fixed:**
  1. **An age version broke the world bible.** The breakdown names the main character ("Maya"), and the bible needs its code. So any script with a YOUNG/OLD version failed to build. It is now resolved by name, alias or code prefix.
  2. **`SCENE S3. INT. …` headings weren't recognised** (no scenes found). The structure version is now `structure-v4`.
  3. **The merge gave the adult's costumes to the child** when one read listed the adult's name as the child's alias (`IRA_SENVAR_YOUNG_OUTFIT_01` was the adult's raincoat). Now an age version drops that alias, never clusters with a main character, and a character's own name beats another's alias. Replaying The Last Projection's reading gives the same breakdown as before.
- **Still to run (they need Claude):** `/eros:world` on both scripts, and Claude's review of *The Name in the Box*.

## 3g: the hand-off to the image stage (18 Dec 2026)

- **People only.** Claude has no tool to hand off or reopen.
  - In the app: World page → **Hand off to the image stage**. Or `POST /api/app/projects/:p/world/handoff`.
  - Refused (`not_ready`, listing every reason) while any of these remain: a check fails (`worldProblems`), a required detail is open, a blocking gap waits for the writer, or a world question to the writer is unanswered. The page shows the same list.
- **On hand-off:**
  - the bible locks, so neither people nor Claude can change it (`world_locked`);
  - a frozen package is kept (migration `0012`, `@eros/contracts` `WorldHandoff`). It holds the whole bible; a key per scene (era, time of day, set, cast with the look each wears, props); the inferred choices G1 must confirm; who handed it off and when; and a sha256 of the bible.
- **Reading it:** the same package is served three ways:
  - the app (`GET …/world/handoff`, plus a download button);
  - the token API for other modules (`GET /api/world/:project/handoff`);
  - Claude's read tool `get_world_handoff`.
- **Reopening:**
  - a person, with a reason of at least 10 characters (`POST …/world/reopen`). The package is marked superseded, and reading it then answers `handoff_superseded`, quoting the reason, so the image stage builds nothing from it;
  - building a new bible from a newer locked breakdown also supersedes the old package;
  - at most one current package per project (a unique index).
- **Tests:** `test/integration/world-handoff.test.ts` (6): refused while not ready or while the writer is asked; the hand-off and lock; the same package everywhere, and it parses; reopen and supersede; no Claude tool for it.

## Next

- Agree the shape and the hand-off package with Harsha (`WorldHandoff`, `GET /api/world/:project/handoff`).
- G1 (Look & Voice lock), with the voice stage: confirm the inferred choices on the sheets.
