import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { designCandidateCount, isHeroCharacter, parseSelection, selectCharacterDesign, selectionPrompt, variantParent } from "../../src/look/design-selection.ts";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const ch = (code: string) => project.characters.find((c) => c.code === code)!;

test("hero rule: 3+ scenes and not a variant gets 3 options; others and uploads get 1", () => {
  assert.equal(isHeroCharacter(project, ch("ANANYA")), true);
  assert.equal(isHeroCharacter(project, ch("ROHAN")), true);
  assert.equal(variantParent(project, ch("ANANYA_YOUNG")), "ANANYA");
  assert.equal(isHeroCharacter(project, ch("ANANYA_YOUNG")), false);
  assert.equal(isHeroCharacter(project, ch("DOCTOR")), false);
  assert.equal(designCandidateCount(project, ch("ANANYA")), 3);
  assert.equal(designCandidateCount(project, ch("DOCTOR")), 1);
  assert.equal(designCandidateCount(project, { ...ch("DOCTOR"), hero: true }), 3);
  assert.equal(designCandidateCount(project, { ...ch("ANANYA"), uploads: [{ path: "uploads/a.jpg", view: "front" }] }), 1);
});

const options = [
  { optionId: "A", assetId: "ast_a", imagePath: "/x/A.png" },
  { optionId: "B", assetId: "ast_b", imagePath: "/x/B.png" },
];

test("selection prompt carries the card and the option files, never a generation prompt", () => {
  const prompt = selectionPrompt(ch("ANANYA"), options);
  assert.match(prompt, /CHARACTER CARD/);
  assert.match(prompt, /Ananya/);
  assert.match(prompt, /A: \/x\/A\.png/);
  assert.doesNotMatch(prompt, /portrait photograph of/i);
});

test("selection parse: the chosen option must exist and there must be 2+ reasons", () => {
  const ok = parseSelection('{"chosen":"B","reasons":["Brows straight and strong as the card says","Tired lines under the eyes fit age 34"],"perOption":[{"optionId":"A","note":"brows arched"}]}', options);
  assert.equal(ok.chosen.assetId, "ast_b");
  assert.equal(ok.perOption[0]!.note, "brows arched");
  assert.throws(() => parseSelection('{"chosen":"C","reasons":["x long reason","y long reason"]}', options), /not one of/);
  assert.throws(() => parseSelection('{"chosen":"A","reasons":["only one reason given"]}', options), /at least 2 reasons/);
  assert.throws(() => parseSelection("no json", options), /no JSON/);
});

function fakeStore(assets: Array<{ assetId: string; designOptionId?: string; qcStatus: string; createdAt: string }>) {
  const root = mkdtempSync(join(tmpdir(), "eros-select-"));
  const projectDir = join(root, project.projectId);
  for (const asset of assets) {
    mkdirSync(join(projectDir, "assets", asset.assetId), { recursive: true });
    writeFileSync(join(projectDir, "assets", asset.assetId, "image.png"), "png");
  }
  const records = assets.map((asset) => ({ ...asset, deliverableType: "character_design", entityCode: "ANANYA", lineage: "current" }));
  return { store: { listAssets: () => records, projectDir: () => projectDir } as never, projectDir };
}

test("selection writes the pick and the freeze; one passing option is taken without a model call", async () => {
  const { store, projectDir } = fakeStore([
    { assetId: "ast_1", designOptionId: "A", qcStatus: "pass", createdAt: "2026-12-23T01:00:00Z" },
    { assetId: "ast_2", designOptionId: "B", qcStatus: "pass", createdAt: "2026-12-23T01:01:00Z" },
    { assetId: "ast_3", designOptionId: "C", qcStatus: "fail", createdAt: "2026-12-23T01:02:00Z" },
  ]);
  let seen = "";
  const pick = await selectCharacterDesign({
    store, project, characterCode: "ANANYA",
    runner: async ({ prompt }) => { seen = prompt; return '{"chosen":"B","reasons":["Oval face and straight brows match the card","Shoulder-length hair tied back as written"]}'; },
  });
  assert.equal(pick.chosenAssetId, "ast_2");
  assert.equal(pick.selectedBy, "claude-opus");
  assert.doesNotMatch(seen, /\bC:/, "a failed option is never offered");
  assert.equal(JSON.parse(readFileSync(join(projectDir, "design-freeze.json"), "utf8")).designs.ANANYA, "ast_2");

  const single = fakeStore([{ assetId: "ast_9", designOptionId: "A", qcStatus: "pass", createdAt: "2026-12-23T01:00:00Z" }]);
  const only = await selectCharacterDesign({ store: single.store, project, characterCode: "ANANYA", runner: async () => { throw new Error("must not be called"); } });
  assert.equal(only.selectedBy, "only-passing-option");
});
