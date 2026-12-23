import type { ProjectFixture } from "../schemas.ts";

const CANONICAL_EXPRESSIONS = ["neutral", "happy", "sad", "angry", "fearful", "surprised"] as const;

function requiredExpressionIds(project: ProjectFixture): readonly string[] {
  const used = new Set((project.expressions ?? []).map((e) => e.id));
  if (used.has("fearful")) return CANONICAL_EXPRESSIONS;
  return CANONICAL_EXPRESSIONS.filter((id) => id !== "fearful");
}

export interface WorldBibleValidationIssue {
  path: string;
  message: string;
}

/** Structural checks on a ProjectFixture World Bible before generation or QC. */
export function validateWorldBible(project: ProjectFixture): WorldBibleValidationIssue[] {
  const issues: WorldBibleValidationIssue[] = [];
  const characterCodes = new Set(project.characters.map((c) => c.code));
  const locationCodes = new Set(project.locations.map((l) => l.code));
  const propCodes = new Set(project.props.map((p) => p.code));
  const costumeCodes = new Set(project.costumes.map((c) => c.code));

  for (const character of project.characters) {
    for (const mark of character.marks) {
      if (mark.ownSide === "unspecified") {
        issues.push({ path: `characters.${character.code}.marks`, message: "Permanent marks must record character-own side, not unspecified." });
      }
    }
  }

  const byDay = new Map<string, Set<string>>();
  for (const costume of project.costumes) {
    if (!characterCodes.has(costume.characterCode)) {
      issues.push({ path: `costumes.${costume.code}`, message: `Unknown character ${costume.characterCode}.` });
    }
    const key = `${costume.characterCode}::${costume.storyDay}`;
    const set = byDay.get(key) ?? new Set();
    if (set.size > 0) {
      issues.push({ path: `costumes.${costume.code}`, message: `Duplicate story-day look for ${key}.` });
    }
    set.add(costume.code);
    byDay.set(key, set);
  }

  if (project.expressions?.length) {
    for (const character of project.characters) {
      const defs = project.expressions.filter((e) => e.characterCode === character.code);
      // Story-driven sets (every entry labelled) need only a neutral anchor; the rest come from the script.
      const storyDriven = defs.length > 0 && defs.every((d) => Boolean(d.label));
      const characterAppears = defs.length > 0 || !project.expressions.some((e) => e.label);
      if (!characterAppears) continue;
      for (const id of storyDriven ? ["neutral"] : requiredExpressionIds(project)) {
        if (!defs.some((d) => d.id === id)) {
          issues.push({ path: `expressions.${character.code}.${id}`, message: `Missing canonical expression definition ${id}.` });
        }
      }
    }
  }

  for (const scene of project.scenes) {
    if (!locationCodes.has(scene.locationCode)) {
      issues.push({ path: `scenes.${scene.code}`, message: `Unknown location ${scene.locationCode}.` });
    }
    for (const code of scene.propCodes ?? []) {
      if (!propCodes.has(code)) issues.push({ path: `scenes.${scene.code}.propCodes`, message: `Unknown prop ${code}.` });
    }
    for (const code of scene.costumeCodes ?? []) {
      if (!costumeCodes.has(code)) issues.push({ path: `scenes.${scene.code}.costumeCodes`, message: `Unknown costume ${code}.` });
    }
    for (const code of scene.characterCodes ?? []) {
      if (!characterCodes.has(code)) issues.push({ path: `scenes.${scene.code}.characterCodes`, message: `Unknown character ${code}.` });
    }
  }

  for (const shot of project.shots) {
    if (!locationCodes.has(shot.locationCode)) {
      issues.push({ path: `shots.${shot.code}`, message: `Unknown location ${shot.locationCode}.` });
    }
    for (const code of shot.characterCodes) {
      if (!characterCodes.has(code)) issues.push({ path: `shots.${shot.code}`, message: `Unknown character ${code}.` });
    }
    for (const code of shot.propCodes) {
      if (!propCodes.has(code)) issues.push({ path: `shots.${shot.code}`, message: `Unknown prop ${code}.` });
    }
    for (const code of shot.costumeCodes) {
      if (!costumeCodes.has(code)) issues.push({ path: `shots.${shot.code}`, message: `Unknown costume ${code}.` });
    }
  }

  for (const frame of project.keyframes) {
    if (!project.shots.some((s) => s.code === frame.shotCode)) {
      issues.push({ path: `keyframes.${frame.shotCode}.${frame.position}`, message: "Keyframe references unknown shot." });
    }
  }

  return issues;
}

export function assertWorldBibleValid(project: ProjectFixture): void {
  const issues = validateWorldBible(project);
  if (issues.length) {
    throw new Error(issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
  }
}