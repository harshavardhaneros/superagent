# THE BLUE HOUR — World Bible (fictional validation project)

**Project ID:** `THE_BLUE_HOUR`  
**Structured fixture:** `fixtures/THE_BLUE_HOUR/project.json` (authoritative for generation and QC)

## Film

- **Title:** THE BLUE HOUR  
- **Genre:** Mystery drama  
- **Setting:** Marrow Bay (fictional coastal town), present day  
- **Atmosphere:** Grounded cinematic realism; muted sea blues, weathered stone, warm tungsten interiors, soft dawn light  
- **Aspect ratio:** 16:9 (scenes); 3:4 portraits for character look-dev  
- **Avoid:** Fantasy styling, exaggerated features, glossy advertising looks  

## Characters

### Nila Varma (`CHAR_NILA`)

- 28, coastal archive assistant, slim average height  
- Oval face, defined cheekbones, dark brown wavy shoulder-length hair  
- **Mark:** crescent scar on **own-left** cheek  
- **Looks:** `NILA_ARCHIVE`, `NILA_RAIN` (wet hair/raincoat when continuity requires)

### Elias D'Souza (`CHAR_ELIAS`)

- 61, lighthouse keeper, broad stooped build, silver hair, grey moustache  
- **Feature:** notch in **own-right** eyebrow  
- **Looks:** `ELIAS_LIGHTHOUSE`, `ELIAS_COAT`

### Arun Dev (`CHAR_ARUN`)

- 34, ferry worker, athletic, short black hair  
- **Mark:** mole below **own-right** lower lip  
- **Looks:** `ARUN_FERRY`, `ARUN_NIGHT`

## Props

- **PROP_LOGBOOK** — navy cloth-bound, brass clasp, cream pages; no invented readable text unless scene requests  
- **PROP_BRASS_KEY** — single brass key; head marking **exactly `17`**

## Locations

- **LOC_ARCHIVE** — shelves, desk, sea window, tungsten desk light  
- **LOC_LIGHTHOUSE** — stone spiral stair, brass rail  
- **LOC_HARBOUR** — overcast ferry quay  

## Scenes (continuity)

| Scene | Summary | Looks | Props |
|-------|---------|-------|-------|
| SC001 | Archive discovery | NILA_ARCHIVE | logbook |
| SC002 | Rain exit | NILA_RAIN | logbook |
| SC003 | Lighthouse meeting | NILA_RAIN, ELIAS_LIGHTHOUSE | logbook, key 17 |
| SC004 | Ferry warning | ARUN_FERRY | none |

## Look development scope

- Three design options per character → automated QC selection (no per-image human pick before G1)  
- Five reference views per selected design  
- Six expressions per character (includes **fearful**)  
- Costume, prop, location, and scene-key deliverables per fixture shots  

Human approval only at **Gate 1** (`lookDevApprovalGate: g1_only`). QC pass ≠ G1 approval.