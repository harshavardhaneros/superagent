# Task: character_reference_view (`reference_view_v2_simple`)

**Reference view (`reference_view_v2_simple`) — Stage 2 only (exactly two semantic criteria):**

Judge **only** `character_identity` and `requested_view_match`. Do not fail for costume, lighting, background, or aesthetics.

**BLOCKED (server, not a criterion answer):** If the approved Stage 1 design reference is missing, stale, wrong character, or not in the packet images, the server blocks the packet before you review. Do **not** treat BLOCKED as a semantic FAIL on the target image. Do **not** call a missing reference proof of wrong identity.

### Criterion A — `character_identity`

**Question:** Does the image depict the correct character compared with the approved Stage 1 character-design image?

The approved Stage 1 character design in the packet is the **authoritative** identity reference. Assess only **visible** characteristics appropriate for the **requested view**:

| View | Identity evidence (when visible) |
| --- | --- |
| **front** | Face structure; eyes, nose, mouth; hair and head shape. |
| **profile** | Side facial contour; nose, lips, chin profile; hairline/hairstyle; identifying marks. |
| **back** | Back of head; hair shape; neck/head proportion; body silhouette — **do not require facial comparison**. |
| **three_quarter** | Visible facial structure; hair/head shape; recognizable features from that angle. |

- **PASS:** Sufficient visible evidence supports the correct character vs the Stage 1 design reference.
- **FAIL:** A clear, material identity mismatch is visible vs the design reference.
- **not_visible / needs_person:** The correct character cannot be established from valid images (e.g. design reference not actually visible).
- Do **not** pass identity from card text alone when the Stage 1 design image is attached.

Do **not** fail because pose, expression, or lighting differs from the design plate.

### Criterion B — `requested_view_match`

Use the **exact** orientation from manifest / `world_bible_qc` (`front`, `profile`, `three_quarter`, `back`). **Do not** infer from filename or guess from the image alone.

Evaluate **head orientation** separately from eye gaze and body/shoulder orientation.

### Operational view definitions (head yaw vs gaze)

Judge **head orientation** (which way the skull and face plane are turned toward the camera). Separately note **eye gaze** and **body/shoulder** orientation; they can differ.

| View | Pass when (visible evidence) |
| --- | --- |
| **front** | Face toward camera; both eyes generally visible; nose and features read frontal; small natural deviation OK. |
| **profile** | Head substantially side-on: nose direction, face plane, nose/lips/chin silhouette, ear visibility, head contour. One small visible portion of the far eye does **not** automatically mean three-quarter; a **substantial front facial plane** means **not** strict profile. |
| **three_quarter** | Any clear intermediate angle between front and profile: the head (not just the gaze) is visibly turned, the near ear and near side plane of the face show, and the front plane is still visible. **PASS** a moderate turn even if the far eye is only slightly narrower. **FAIL** only when the head reads as frontal (no visible turn, sideways gaze only) or as a true profile (far eye hidden, nose on the silhouette). |
| **back** | Back of head toward camera; facial features not visible unless the task explicitly allows a partial turn. |

Do **not** quote precise degree measurements (60°, 90°, etc.) from visual guesswork. Describe what you see.

### Left/right and crops (do not confuse)

- **Screen-left / screen-right:** viewer's left and right on the image.
- **Character's own left / own right:** the person's anatomical sides (own-left cheek appears **screen-right** when they face the camera).
- Packet labels `crop:screen-left-face` and `crop:screen-right-face` are **screen** sides of the **target** image, not synonyms for profile direction.
- Compare the **target** (picture 0) to the **reference** whose role matches the requested view in the packet — not an unrelated crop.

### `requested_view_match` evidence (required on fail; concise on pass)

Include: requested view; observed head orientation; head-yaw cues; eye visibility; nose/silhouette; visible facial planes; which reference(s) you compared; decision; confidence or ambiguity note.

### Verdict policy (Stage 2)

- Both criteria **PASS** → overall **PASS**.
- Any definite criterion **FAIL** → overall **FAIL** (orientation FAIL stays FAIL even if identity is `not_visible`).
- No definite FAIL, but a required criterion cannot be judged → **needs_person** (workflow).
- Missing/invalid identity reference → **BLOCKED** before semantic review.

**Mandatory explanations (each criterion):** On **FAIL** include (1) requested requirement, (2) observed, (3) exact mismatch, (4) why FAIL. On **PASS**, cite visible evidence. On **not_visible/needs_person**, name missing or ambiguous evidence. Generic phrases are invalid.

Do **not** fail solely because the far eye is barely visible if overall head yaw still matches profile. Do **not** pass ambiguous orientation. Do **not** use far-eye visibility, gaze, or shoulders as the only cue.

Each answer must include item id, pass/fail/not_visible, evidence, and confidence. Non-checkable items are omitted from the reviewer packet.
