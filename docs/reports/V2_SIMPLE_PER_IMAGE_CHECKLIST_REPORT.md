# Per-image expression QC — checklist detail report

**Policy checklist:** `v2_simple`
**Semantic (mandatory):** `character_identity`, `requested_expression_present`
**Technical (CPU + vision):** `image_readable`, `aspect_ratio`, `not_blank`, `no_unwanted_text`, `no_watermark`
**Batch:** evq_2026-12-16T11-29-27-967Z_6b7ed433
**Model:** gemini-3.1-pro-preview
**Authoritative qc.json:** unchanged on disk

## Arjun — sad

- **Asset:** `ast_240b11ee-f2ad-40b7-841f-20f6bbf351c6`
- **SHA-256:** `48a9f4985308ef32186d4dd17a9b989d68bcb594a3cece86f4cf633dc0565ff4`
- **v1 batch verdict:** fail
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `e445a650-20eb-4f0a-9e3e-b1422ae1acbd`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1691389 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 71.04. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | The subject matches the reference design for Arjun Dev, including the softly angular face, short textured black hair, and the required mole on screen-left (his own-right). |
| requested_expression_present | yes | **pass** | The subject's expression appears slightly downturned and solemn, which reads as a subtle sad emotion. |

## Kavya — angry

- **Asset:** `ast_2c00cc9d-0ad4-4728-83f3-2f3209354c11`
- **SHA-256:** `20750f5b3080ec39d3dfbc3bdc3f9409e5c38f7d51eb593062cd40a5cbb87d2f`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `dd23cbb1-b8ac-43f0-a3e0-4d37952c6a77`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1802711 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 71.01. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | The target clearly depicts Kavya Raman, matching the reference parent designs closely in face shape and hair. |
| requested_expression_present | yes | **pass** | The character exhibits furrowed brows and a tightened jaw, clearly conveying an angry expression. |

## Kavya — neutral

- **Asset:** `ast_3f877a06-1e63-48ad-bc2b-3c1eedafb263`
- **SHA-256:** `d3c400fc6487bf539c5b81dd9619135d82be5aee9f5f26a36cd27f31e8805985`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `812197e5-174d-440d-959a-a0dad64348d6`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1921804 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.98. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | The subject matches Kavya Raman's identity traits (Indian woman, oval face, dark eyes, long wavy black hair). The small scar on her own-left cheek (screen-right) is visible. |
| requested_expression_present | yes | **pass** | The character displays a neutral expression with relaxed facial features. |

## Kavya — sad

- **Asset:** `ast_61157af2-b41d-4777-a079-5cdf3a4bb28a`
- **SHA-256:** `e06f33eb5e1006d1b9674e6775bf8d44c484fca4344fe2a282aa7f791d8822f4`
- **v1 batch verdict:** fail
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `56f468cb-f39e-4498-a2a0-50fea3ab161b`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1889094 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.84. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Character matches the provided reference identity. |
| requested_expression_present | yes | **pass** | The face visibly reads as sad, matching the assigned expression. |

## Arjun — surprised

- **Asset:** `ast_661fe2ff-ef24-4483-9c14-6c78bb9073df`
- **SHA-256:** `8f74905a45df124ce4cac4aa82ad9c8881861df0090dc89934a646c65ecc7611`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `330356c1-28d5-4124-a0e6-f213f8b01754`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1766943 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.90. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Character identity aligns with Arjun Dev. |
| requested_expression_present | yes | **pass** | Expression reads as surprised. |

## Arjun — neutral

- **Asset:** `ast_69d860f8-43c8-4a42-8188-2dd8d3473939`
- **SHA-256:** `3e6d3046951358ed114abe674402aa369b58807ec42371a2a7f60e3b98bec76c`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `ee8e1a9c-1a78-408a-81bf-74c76534376d`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1807353 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.74. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Target matches the reference identity for Arjun Dev. |
| requested_expression_present | yes | **pass** | Expression reads as neutral. |

## Arjun — angry

- **Asset:** `ast_a934f737-cff0-46b3-82d9-8bdece571817`
- **SHA-256:** `9eecf4eee99178e51c2c54f395e0832a0e42ccb09f414c2adda0ca3580f5b703`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `e61ce382-6805-4c95-bb79-b63c44568153`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1766177 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.76. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Matches the reference character well. |
| requested_expression_present | yes | **pass** | The face clearly reads as angry. |

## Kavya — surprised

- **Asset:** `ast_d305f93e-4899-4778-bc07-140cd6f2294b`
- **SHA-256:** `8ca6283fa6f8cf616bfba9b09ef4a046668360c873b78d3f3a36d7b34bb5ac39`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `8304d920-730c-48a6-93c0-0e3b9199e3ee`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1927002 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.64. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Matches the approved reference identity for Kavya Raman. |
| requested_expression_present | yes | **pass** | The character has a surprised expression. |

## Arjun — happy

- **Asset:** `ast_f7179a14-9c13-4ca6-ad00-791eb46b7ea4`
- **SHA-256:** `fa59c2471b8f1f993689d11d1df7cc4ac87fb318c02980f9ad6cde2279c6f335`
- **v1 batch verdict:** pass
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `c2a00dc5-3d19-4904-bc7f-aa8ca5034818`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1692677 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 71.00. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | The target image accurately reflects the reference identity of Arjun Dev, showing an Indian man with short dark hair and correct facial features. |
| requested_expression_present | yes | **pass** | The character is displaying a broad, natural smile, conveying a clear happy expression. |

## Kavya — happy

- **Asset:** `ast_ffbca5fd-ae3c-4730-ae1a-bc824689465f`
- **SHA-256:** `9877dc685fc05671093555685bc49a9fea651bf6fe431c85836f3afffe5d7598`
- **v1 batch verdict:** fail
- **v2_simple verdict:** **pass**
- **Checklist version:** v2_simple
- **Provider call:** `e2c300c9-c6b8-4bd6-b756-a884959cfc83`

| Check | Must pass | Answer | Evidence |
|-------|-----------|--------|----------|
| image_readable | yes | **pass** | Decoded 864x1152 image/png, 1890177 bytes. |
| aspect_ratio | yes | **pass** | 864x1152 against 3:4. |
| not_blank | yes | **pass** | Luminance standard deviation is 70.87. |
| no_unwanted_text | yes | **pass** | No margin text band was measured. |
| no_watermark | yes | **pass** | The corners match the surrounding background. |
| character_identity | yes | **pass** | Subject matches the reference character Kavya Raman. |
| requested_expression_present | yes | **pass** | Subject has a clear smile and looks happy. |
