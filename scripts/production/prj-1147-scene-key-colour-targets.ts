/**
 * Store each accepted scene key's colour statistics (Lab and colour temperature) as the grading target
 * for video (assignment WP3: "One scene key per scene; its colour statistics (Lab and colour
 * temperature) are stored for Charith's grading").
 *
 * Usage: node --experimental-strip-types scripts/production/prj-1147-scene-key-colour-targets.ts <projectDir>
 * Writes <projectDir>/scene-key-colour-targets.json. Reads only; no paid calls.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { colourStats, decodePng } from "../../src/image/png.ts";

const projectDir = process.argv[2];
if (!projectDir) throw new Error("Pass the project output folder.");
const discarded = new Set<string>(existsSync(join(projectDir, "discarded-attempts.json"))
  ? (JSON.parse(readFileSync(join(projectDir, "discarded-attempts.json"), "utf8")) as { assetIds?: string[] }).assetIds ?? []
  : []);

type Meta = { assetId: string; deliverableType: string; entityCode: string; createdAt: string; qcStatus?: string; lineage?: string };
const byScene = new Map<string, Meta>();
for (const id of readdirSync(join(projectDir, "assets"))) {
  const metaPath = join(projectDir, "assets", id, "metadata.json");
  if (!existsSync(metaPath) || discarded.has(id)) continue;
  const meta = JSON.parse(readFileSync(metaPath, "utf8")) as Meta;
  if (meta.deliverableType !== "scene_key" || meta.qcStatus !== "pass") continue;
  const current = byScene.get(meta.entityCode);
  if (!current || current.createdAt < meta.createdAt) byScene.set(meta.entityCode, meta);
}

const targets = [...byScene.values()].sort((a, b) => a.entityCode.localeCompare(b.entityCode)).map((meta) => {
  const stats = colourStats(decodePng(readFileSync(join(projectDir, "assets", meta.assetId, "image.png"))));
  return {
    sceneCode: meta.entityCode,
    assetId: meta.assetId,
    lab: { L: +stats.lab.L.toFixed(2), a: +stats.lab.a.toFixed(2), b: +stats.lab.b.toFixed(2) },
    colourTemperature: stats.colourTemperature,
    meanRgb: [stats.meanR, stats.meanG, stats.meanB].map((v) => +v.toFixed(1)),
    luminanceStdDev: +stats.luminanceStdDev.toFixed(2),
  };
});
writeFileSync(join(projectDir, "scene-key-colour-targets.json"), `${JSON.stringify({ writtenAt: new Date().toISOString(), targets }, null, 2)}\n`);
console.log(JSON.stringify(targets.map((t) => `${t.sceneCode} L${t.lab.L} a${t.lab.a} b${t.lab.b} ${t.colourTemperature}`)));
