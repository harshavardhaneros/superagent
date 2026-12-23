/**
 * Validate Rishi hand-off JSON + HTML cross-check; emit fixture + deliverable manifest (dry-run safe).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateWorldBible } from "../../src/look/world-bible.ts";
import { buildImageDeliverableManifest, manifestSummary } from "../../src/look/handoff-manifest.ts";
import { handoffToProjectFixture } from "../../src/look/handoff-to-fixture.ts";
import {
  assertHandoffIdentity,
  crossCheckHtmlBrief,
  handoffPackageDigest,
  loadWorldHandoffFromFile,
} from "../../src/look/world-handoff-io.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";

const HANDOFF_JSON = "PRJ_1147_CALL-world-handoff-rev57.json";
const HANDOFF_HTML = "PRJ_1147_CALL-world-brief-rev57.html";
const EXPECTED = {
  handoffId: "928b7763-ce89-4104-8ec5-cc555f73b2a0",
  project: "PRJ_1147_CALL",
  bibleRev: 57,
  sha256: "d5f5cb7b9fb9aa5a7715cfee8375573198dbcc686cb9e98e579e61b08bfd674d",
};

const dryRunOnly = !process.argv.includes("--write-fixture");

const validation = loadWorldHandoffFromFile(HANDOFF_JSON);
const html = readFileSync(HANDOFF_HTML, "utf8");

const report: Record<string, unknown> = {
  validatedAt: new Date().toISOString(),
  dryRunOnly,
  contract: "world-handoff-v1 / WorldHandoff",
  jsonPath: HANDOFF_JSON,
  htmlPath: HANDOFF_HTML,
};

if (!validation.ok || !validation.handoff) {
  report.passed = false;
  report.errors = validation.errors;
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

const handoff = validation.handoff;
const idErrors = assertHandoffIdentity(handoff, EXPECTED);
const htmlIssues = crossCheckHtmlBrief(html, handoff);
const localDigest = handoffPackageDigest(handoff);

const project = handoffToProjectFixture(handoff, HANDOFF_JSON);
const fixtureIssues = validateWorldBible(project);
let fixtureParsed;
try {
  fixtureParsed = projectFixtureSchema.parse(project);
} catch (error) {
  report.fixtureSchemaError = error instanceof Error ? error.message : String(error);
}

const manifest = buildImageDeliverableManifest(handoff, project, HANDOFF_JSON);
const summary = manifestSummary(manifest);

report.passed = idErrors.length === 0 && htmlIssues.length === 0 && fixtureIssues.length === 0 && Boolean(fixtureParsed);
report.identityCheck = { errors: idErrors, htmlIssues };
report.sha256Note = {
  packageSha256: handoff.sha256,
  localWorldObjectDigest: localDigest,
  matchesLocalDigest: localDigest === handoff.sha256,
  note: "Package sha256 is recorded by the world stage; local digest is diagnostic only.",
};
report.fixtureValidation = fixtureIssues;
report.manifestSummary = summary;
report.expressionsIncluded = false;
report.expressionReason = "Hand-off brief lists reference sheets, costumes, props, scene keys only — no expression set.";
report.totalDeliverables = manifest.length;
report.designOptionsPerCharacter = 3;
report.estimatedGenerationImagesIfThreeOptions = {
  design_candidates: onScreenCount(handoff) * 3,
  canonical_after_ranking: onScreenCount(handoff),
  reference_views: summary.B_reference_view ?? 0,
  costumes: summary.C_costume ?? 0,
  props: summary.D_prop ?? 0,
  locations: summary.E_location ?? 0,
  scene_keys: summary.F_scene_key ?? 0,
};

function onScreenCount(h: typeof handoff): number {
  return (h.world.characters as Record<string, unknown>[]).filter((c) => c.appears === "on_screen").length;
}

const mdLines = [
  "# PRJ_1147_CALL — image deliverable manifest",
  "",
  `**Generated:** ${report.validatedAt}`,
  `**Source:** \`${HANDOFF_JSON}\` (rev **${handoff.bible_rev}**, handoff \`${handoff.handoff_id}\`)`,
  `**Contract validation:** ${report.passed ? "PASS" : "FAIL"}`,
  "",
  "## Scope",
  "",
  "- Expression sets: **excluded** (not in hand-off brief).",
  `- Reference views: **${(manifestSummary(manifest).B_reference_view ?? 0) / onScreenCount(handoff)}** per on-screen character (module default four-view set).`,
  `- G1 inferred confirmations preserved: **${handoff.to_confirm_at_g1.length}**`,
  "",
  "## Counts by stage",
  "",
  "| Stage | Deliverables |",
  "| --- | ---: |",
  ...Object.entries(summary).map(([k, v]) => `| ${k} | ${v} |`),
  "",
  "| **Total manifest rows** | **" + manifest.length + "** |",
  "",
  "## Deliverables",
  "",
  "| ID | Stage | Entity | Look/View/Scene | QC | Depends on |",
  "| --- | --- | --- | --- | --- | --- |",
  ...manifest.map(
    (r) =>
      `| ${r.deliverableId} | ${r.stage} | ${r.entityCode} | ${r.lookOrViewOrScene} | ${r.qcCategory} | ${r.referenceDependencies.slice(0, 3).join(", ")}${r.referenceDependencies.length > 3 ? "…" : ""} |`,
  ),
  "",
  "## Character / era notes",
  "",
  "- `ANANYA` vs `ANANYA_YOUNG`: separate identity assets; flashback looks must not use present-day `ANANYA_LOOK_01`.",
  "- `VOICE` vs `YOUNG_RAHUL`: distinct codes; young variant inherits voice lineage but separate design.",
  "- `ANANYA_YOUNG_OUTFIT_01` (soaked SC007) vs `ANANYA_YOUNG_LOOK_01` (SC004/SC009): two costume rows.",
  "",
];

mkdirSync("docs/reports", { recursive: true });
mkdirSync(join("outputs", "PRJ_1147_CALL"), { recursive: true });
writeFileSync("docs/reports/PRJ_1147_CALL_IMAGE_DELIVERABLE_MANIFEST.md", mdLines.join("\n"));
writeFileSync(
  join("outputs", "PRJ_1147_CALL", "deliverable-manifest.json"),
  JSON.stringify({ manifest, summary, report }, null, 2),
);

if (!dryRunOnly && fixtureParsed) {
  mkdirSync("fixtures/PRJ_1147_CALL", { recursive: true });
  writeFileSync("fixtures/PRJ_1147_CALL/project.json", JSON.stringify(fixtureParsed, null, 2));
}

console.log(JSON.stringify(report, null, 2));
process.exit(report.passed ? 0 : 1);