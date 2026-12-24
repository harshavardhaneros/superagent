/**
 * Build fixtures/<PROJECT>/project.json from a world hand-off, for any project.
 *
 *   node --experimental-strip-types scripts/production/build-fixture.ts --project <ID> --handoff <world_handoff.json>
 *        [--script <script.fountain>]   title page: genre, tone, setting, content limits
 *        [--breakdown-scenes <dir>]      breakdown scenes/SC00N.json: each scene's INT/EXT heading
 *
 * Also reads, when present (written by the agents, step by step):
 *   fixtures/<ID>/project-meta.json      project facts the hand-off lacks (overrides the title page)
 *   fixtures/<ID>/expressions.story.json  story expressions (expression-maker)
 *   fixtures/<ID>/shotlist.json           shot list (shot-planner)
 *   fixtures/<ID>/prompt-notes.json       per-picture prompt notes after QC failures (any image agent)
 * Validates the world bible and the shot list; writes nothing if either fails.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { loadWorldHandoffFromFile } from "../../src/look/world-handoff-io.ts";
import { handoffToProjectFixture, parseFountainTitlePage, type ProjectMeta } from "../../src/look/handoff-to-fixture.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { validateShotList } from "../../src/look/shot-list.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function readJson<T>(path: string): T | undefined {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : undefined;
}

export function buildFixture(input: { projectId: string; handoffPath: string; scriptPath?: string; breakdownScenesDir?: string; fixturesDir?: string }) {
  const dir = join(input.fixturesDir ?? "fixtures", input.projectId);
  const validation = loadWorldHandoffFromFile(input.handoffPath);
  if (!validation.ok || !validation.handoff) return { ok: false as const, errors: validation.errors };
  if (validation.handoff.project !== input.projectId) {
    return { ok: false as const, errors: [`Hand-off is for ${validation.handoff.project}, not ${input.projectId}.`] };
  }
  const titlePage = input.scriptPath && existsSync(input.scriptPath) ? parseFountainTitlePage(readFileSync(input.scriptPath, "utf8")) : {};
  const meta: ProjectMeta = { ...titlePage, ...readJson<ProjectMeta>(join(dir, "project-meta.json")) };
  // Scene headings (INT/EXT) from the breakdown's per-scene files, when the package has them.
  const sceneIntExt: Record<string, string> = {};
  const sceneHeadings: Record<string, string> = {};
  const screenTexts: Array<{ scene: string; text: string; where?: string }> = [];
  const scenesDir = input.breakdownScenesDir;
  if (scenesDir && existsSync(scenesDir)) {
    for (const name of readdirSync(scenesDir).filter((f) => f.endsWith(".json"))) {
      const row = JSON.parse(readFileSync(join(scenesDir, name), "utf8")) as { scene?: { code?: string; int_ext?: string; heading?: string }; breakdown?: { screen_texts?: Array<{ text?: string; where?: string }> } };
      for (const entry of row.breakdown?.screen_texts ?? []) if (row.scene?.code && entry.text) screenTexts.push({ scene: row.scene.code, text: entry.text, where: entry.where });
      if (row.scene?.code && row.scene.int_ext) sceneIntExt[row.scene.code] = row.scene.int_ext;
      if (row.scene?.code && row.scene.heading) sceneHeadings[row.scene.code] = row.scene.heading;
    }
  }
  const base = handoffToProjectFixture(validation.handoff, input.handoffPath, meta, sceneIntExt, sceneHeadings);
  const story = readJson<{ expressions: unknown[] }>(join(dir, "expressions.story.json"));
  const shotlist = readJson<{ shots: unknown[]; propPlan?: Array<{ code: string; staging?: string; home?: string }> }>(join(dir, "shotlist.json"));
  // The shot planner's prop plan: how each prop lives in the story (hand / set_dressing / set_piece) and its home.
  const plan = new Map((shotlist?.propPlan ?? []).map((entry) => [entry.code, entry]));
  base.props = base.props.map((prop) => {
    const entry = plan.get(prop.code);
    return entry ? { ...prop, ...(entry.staging ? { staging: entry.staging as never } : {}), ...(entry.home ? { home: entry.home } : {}) } : prop;
  });
  const notes = readJson<{ notes: unknown[] }>(join(dir, "prompt-notes.json"));
  const project = projectFixtureSchema.parse({
    ...base,
    ...(story ? { expressions: story.expressions } : {}),
    ...(notes?.notes.length ? { promptNotes: notes.notes } : {}),
    shots: shotlist?.shots ?? [],
  });
  const issues = validateWorldBible(project);
  if (issues.length) return { ok: false as const, errors: issues.map((i) => `${i.path}: ${i.message}`) };
  const shotReport = validateShotList(project);
  // Words the script puts on screen ([[TEXT: ...]]) each need a text-in-frame shot in their scene.
  // A title card, caption or subtitle is added in the edit, not drawn into a frame.
  for (const entry of shotlist ? screenTexts.filter((item) => !/\b(title|caption|subtitle|end card|credit|super)\b/i.test(item.where ?? "")) : []) {
    const norm = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const covered = project.shots.some((shot) => shot.sceneCode === entry.scene && shot.storyboardReason === "text_in_frame" && shot.textInFrame && norm(shot.textInFrame).includes(norm(entry.text)));
    if (!covered) {
      shotReport.errors.push({ shot: entry.scene, rule: "script_text_has_frame", message: `The script shows "${entry.text}"${entry.where ? ` (${entry.where})` : ""} in ${entry.scene}; plan a text_in_frame shot with those exact words.`, severity: "error" });
      shotReport.ok = false;
    }
  }
  for (const code of [...plan.keys()].filter((code) => !base.props.some((prop) => prop.code === code))) {
    shotReport.errors.push({ shot: code, rule: "prop_plan_code", message: `propPlan names ${code}, which is not a prop of the hand-off.`, severity: "error" });
    shotReport.ok = false;
  }
  if (shotlist && !shotReport.ok) return { ok: false as const, errors: [JSON.stringify(shotReport)] };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "project.json"), `${JSON.stringify(project, null, 2)}\n`);
  const imaged = project.characters.filter((c) => c.appears !== "unseen" && !c.group);
  return {
    ok: true as const,
    summary: {
      project: project.projectId,
      characters: imaged.map((c) => `${c.code}(${c.ageYears})`),
      groups: project.characters.filter((c) => c.group).map((c) => c.code),
      unseen: project.characters.filter((c) => c.appears === "unseen").map((c) => c.code),
      costumes: project.costumes.length,
      props: project.props.length,
      locations: project.locations.length,
      scenes: project.scenes.length,
      expressions: project.expressions?.length ?? 0,
      shots: shotlist ? shotReport.shots : 0,
      storyboardFrames: shotlist ? shotReport.storyboardFrames : 0,
      shotWarnings: shotlist ? shotReport.warnings.map((w) => `${w.shot}: ${w.message}`) : [],
      missing: [story ? "" : "expressions.story.json", shotlist ? "" : "shotlist.json"].filter(Boolean),
      noNeutralAnchor: imaged.filter((c) => !(project.expressions ?? []).some((e) => e.characterCode === c.code && e.id === "neutral")).map((c) => c.code),
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const projectId = arg("--project");
  const handoffPath = arg("--handoff");
  if (!projectId || !handoffPath) {
    console.error("usage: build-fixture.ts --project <ID> --handoff <world_handoff.json> [--script <script.fountain>]");
    process.exit(2);
  }
  const result = buildFixture({ projectId, handoffPath, scriptPath: arg("--script"), breakdownScenesDir: arg("--breakdown-scenes") });
  if (!result.ok) {
    console.error(result.errors.join("\n"));
    process.exit(1);
  }
  console.log(JSON.stringify(result.summary));
}
