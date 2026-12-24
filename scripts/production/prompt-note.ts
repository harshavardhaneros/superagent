/**
 * Add a prompt note for one picture after its QC failures (the plugin agent's lever: data, never code).
 *
 *   node --experimental-strip-types scripts/production/prompt-note.ts --project <ID> --target <slot> \
 *     --note "<concrete instruction>" --reason "<why: the failed QC rows>" [--evidence "<QC evidence>"]
 *   node --experimental-strip-types scripts/production/prompt-note.ts --project <ID> --list
 *
 * target is the slot id the results page shows: CODE:design, CODE:view:<view>, CODE:expr:<id>, a costume,
 * prop, location, scene or shot code. The runner reads fixtures/<ID>/prompt-notes.json fresh on every run.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const projectId = arg("--project");
if (!projectId) {
  console.error("usage: prompt-note.ts --project <ID> (--list | --target <slot> --note <text> --reason <text> [--evidence <text>])");
  process.exit(2);
}
const fixtureDir = join("fixtures", projectId);
const path = join(fixtureDir, "prompt-notes.json");
const file: { notes: Array<Record<string, string>> } = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { notes: [] };
if (args.includes("--list")) {
  for (const n of file.notes) console.log(`${n.target}: ${n.note}  [${n.reason}]`);
  process.exit(0);
}
const target = arg("--target");
const note = arg("--note");
const reason = arg("--reason");
if (!target || !note || note.length < 8 || !reason || reason.length < 8) {
  console.error("--target, --note (8+ chars) and --reason (8+ chars) are required.");
  process.exit(2);
}
const project = JSON.parse(readFileSync(join(fixtureDir, "project.json"), "utf8"));
const known = new Set<string>([
  ...project.characters.flatMap((c: { code: string }) => [`${c.code}:design`, ...((project.referenceViews ?? ["front", "three_quarter", "profile", "back"]) as string[]).map((v) => `${c.code}:view:${v}`)]),
  ...(project.expressions ?? []).map((e: { characterCode: string; id: string }) => `${e.characterCode}:expr:${e.id}`),
  ...project.costumes.map((c: { code: string }) => c.code),
  ...project.props.map((p: { code: string }) => p.code),
  ...project.locations.map((l: { code: string }) => l.code),
  ...project.scenes.map((s: { code: string }) => s.code),
  ...project.shots.map((s: { code: string }) => s.code),
]);
if (!known.has(target)) {
  console.error(`${target} is not a picture slot of ${projectId}.`);
  process.exit(2);
}
file.notes.push({ target, note, reason, ...(arg("--evidence") ? { evidence: arg("--evidence")! } : {}), addedBy: process.env.EROS_AGENT ?? "agent", at: new Date().toISOString() });
writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
console.log(`Added a note for ${target} (${file.notes.filter((n) => n.target === target).length} for this picture). Re-run that picture with --only ${target.split(":")[0]}.`);
