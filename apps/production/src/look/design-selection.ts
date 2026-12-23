/**
 * Harsha doc WP2: "Best-of-N only for hero cards (N = 3); N = 1 for the rest. Design → choose (by Claude,
 * with reasons) → sheet views from the chosen design." Claude recommends; a person confirms at G1.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { DESIGN_FREEZE_FILE } from "../qc/prj-1147-approved-designs.ts";

export const HERO_DESIGN_OPTIONS = 3;
export const HERO_MIN_SCENES = 3;
const DESIGN_SELECTION_DIR = "design-selection";

type Character = ProjectFixture["characters"][number];

function sceneCount(project: ProjectFixture, code: string): number {
  return project.scenes.filter((scene) => scene.characterCodes?.includes(code)).length;
}

/** The parent of a younger/older self: `variantOf`, or a code like ANANYA_YOUNG / YOUNG_ANANYA / ANANYA_OLD when ANANYA exists. */
export function variantParent(project: ProjectFixture, character: Character): string | undefined {
  if (character.variantOf) return character.variantOf;
  const base = character.code.replace(/^(YOUNG|OLD|OLDER|YOUNGER)_|_(YOUNG|OLD|OLDER|YOUNGER|CHILD|TEEN)$/, "");
  return base !== character.code && project.characters.some((entry) => entry.code === base) ? base : undefined;
}

/** A hero is marked on the card, or is on screen in 3 or more scenes and is not a younger/older variant. */
export function isHeroCharacter(project: ProjectFixture, character: Character): boolean {
  if (character.hero !== undefined) return character.hero;
  if (variantParent(project, character)) return false;
  return sceneCount(project, character.code) >= HERO_MIN_SCENES;
}

/** Design options to generate: 3 for heroes, 1 otherwise. A character made from uploads gets 1 (the upload is the design). */
export function designCandidateCount(project: ProjectFixture, character: Character): number {
  if (character.uploads?.length) return 1;
  return isHeroCharacter(project, character) ? HERO_DESIGN_OPTIONS : 1;
}

export type DesignOption = { optionId: string; assetId: string; imagePath: string };
export type DesignSelection = {
  characterCode: string;
  chosenAssetId: string;
  chosenOptionId: string;
  reasons: string[];
  perOption: Array<{ optionId: string; assetId: string; note: string }>;
  selectedBy: "claude-opus" | "only-passing-option";
  model?: string;
  confirmedAtG1: false;
  createdAt: string;
};

/** The QC-passed, current design options of a character: the newest attempt of each option. */
export function passingDesignOptions(store: FileAssetStore, project: ProjectFixture, characterCode: string): AssetRecord[] {
  const byOption = new Map<string, AssetRecord>();
  const designs = store
    .listAssets(project.projectId)
    .filter((asset) => asset.deliverableType === "character_design" && asset.entityCode === characterCode && asset.lineage === "current" && asset.qcStatus === "pass")
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  for (const asset of designs) byOption.set(asset.designOptionId ?? asset.assetId, asset);
  return [...byOption.values()];
}

/** The card facts Claude must cite. Never the generation prompt. */
export function cardFacts(character: Character): string {
  const marks = character.marks.map((mark) => `${mark.description}, ${mark.placement}, own ${mark.ownSide} side`);
  return [
    `${character.name} (${character.code}), ${character.ageYears} years, ${character.presentation}, ${character.build}${character.heightCm ? `, ${character.heightCm} cm` : ""}.`,
    `Face: ${character.faceShape}. Eyes: ${character.eyes}. Hair: ${character.hair}. Skin: ${character.skinTone}.`,
    marks.length ? `Marks (character's own side): ${marks.join("; ")}.` : "",
    `Appearance: ${character.appearance}`,
    character.personality?.length ? `Personality: ${character.personality.join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

export function selectionPrompt(character: Character, options: DesignOption[]): string {
  return [
    `You are choosing the canonical design of a film character from ${options.length} QC-passed options. Every later picture (reference views, expressions, costumes, storyboard frames, video elements) is made from the one you choose.`,
    "Read each image file below with the Read tool, then compare them against the character card. Judge only the card: age, face shape, eyes, hair, skin, build, marks and the side they are on, and how well the face can carry the personality on screen. Do not reward polish or prettiness that the card does not ask for.",
    "",
    "CHARACTER CARD",
    cardFacts(character),
    "",
    "OPTIONS",
    ...options.map((option) => `${option.optionId}: ${option.imagePath}`),
    "",
    'Reply with only this JSON, no other text: {"chosen":"<optionId>","reasons":["<2 to 4 reasons, each naming a card fact and what you saw>"],"perOption":[{"optionId":"<id>","note":"<one line: what fits and what does not>"}]}',
  ].join("\n");
}

/** Strict parse: the chosen option must exist, and there must be at least 2 reasons. */
export function parseSelection(raw: string, options: DesignOption[]): { chosen: DesignOption; reasons: string[]; perOption: DesignSelection["perOption"] } {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Design selection reply has no JSON object.");
  const parsed = JSON.parse(match[0]) as { chosen?: string; reasons?: unknown; perOption?: Array<{ optionId?: string; note?: string }> };
  const chosen = options.find((option) => option.optionId === parsed.chosen);
  if (!chosen) throw new Error(`Design selection chose "${parsed.chosen}", which is not one of ${options.map((o) => o.optionId).join(", ")}.`);
  const reasons = Array.isArray(parsed.reasons) ? parsed.reasons.filter((reason): reason is string => typeof reason === "string" && reason.trim().length > 8) : [];
  if (reasons.length < 2) throw new Error("Design selection must give at least 2 reasons that cite the card.");
  const perOption = options.map((option) => ({
    optionId: option.optionId,
    assetId: option.assetId,
    note: parsed.perOption?.find((entry) => entry.optionId === option.optionId)?.note ?? "",
  }));
  return { chosen, reasons, perOption };
}

export type SelectionRunner = (input: { prompt: string; readDir: string; model: string }) => Promise<string>;

/** Default runner: a Claude Code session that may only Read the staged option images. */
export const claudeOpusSelectionRunner: SelectionRunner = ({ prompt, readDir, model }) =>
  new Promise((resolve, reject) => {
    const bin = (process.env.EROS_CLAUDE_BIN ?? "claude").trim() || "claude";
    const args = [
      "-p", prompt,
      "--model", model,
      "--tools", "Read",
      "--allowedTools", `Read(${readDir}/**)`,
      "--add-dir", readDir,
      "--permission-mode", "dontAsk",
      "--setting-sources", "",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--output-format", "json",
    ];
    const child = spawn(bin, args, { cwd: readDir, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString("utf8"); });
    child.stderr.on("data", () => { /* never log secrets */ });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`Design selection session exited with code ${code}.`));
      try {
        const envelope = JSON.parse(out) as { result?: string; is_error?: boolean; total_cost_usd?: number };
        if (envelope.is_error || typeof envelope.result !== "string") return reject(new Error("Design selection session returned an error."));
        resolve(envelope.result);
      } catch {
        resolve(out);
      }
    });
  });

export function readDesignSelection(projectDir: string, characterCode: string): DesignSelection | undefined {
  const path = join(projectDir, DESIGN_SELECTION_DIR, `${characterCode}.json`);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as DesignSelection) : undefined;
}

function writeFreezeEntry(projectDir: string, characterCode: string, assetId: string): void {
  const path = join(projectDir, DESIGN_FREEZE_FILE);
  const current = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as { designs?: Record<string, string> } & Record<string, unknown>) : {};
  const designs = { ...(current.designs ?? {}), [characterCode]: assetId };
  writeFileSync(path, JSON.stringify({ ...current, designs, updatedAt: new Date().toISOString() }, null, 2));
}

/**
 * Choose one design for a character from its QC-passed options and freeze it. One passing option is taken
 * as is (recorded as such). Two or more go to Claude Opus, which must cite the card. A person confirms at G1.
 */
export async function selectCharacterDesign(input: {
  store: FileAssetStore;
  project: ProjectFixture;
  characterCode: string;
  runner?: SelectionRunner;
  model?: string;
}): Promise<DesignSelection> {
  const character = input.project.characters.find((entry) => entry.code === input.characterCode);
  if (!character) throw new Error(`${input.characterCode} is not a character in the project.`);
  const projectDir = input.store.projectDir(input.project.projectId);
  const passing = passingDesignOptions(input.store, input.project, character.code);
  if (!passing.length) throw new Error(`${character.code} has no QC-passed design option to choose from.`);
  const model = input.model ?? process.env.EROS_CLAUDE_QC_MODEL ?? "claude-opus-5-5";
  let selection: DesignSelection;
  if (passing.length === 1) {
    selection = {
      characterCode: character.code,
      chosenAssetId: passing[0]!.assetId,
      chosenOptionId: passing[0]!.designOptionId ?? "option_1",
      reasons: ["Only one design option passed QC; it is taken as the design. A person confirms it at G1."],
      perOption: [{ optionId: passing[0]!.designOptionId ?? "option_1", assetId: passing[0]!.assetId, note: "QC-passed." }],
      selectedBy: "only-passing-option",
      confirmedAtG1: false,
      createdAt: new Date().toISOString(),
    };
  } else {
    const stage = mkdtempSync(join(tmpdir(), "eros-design-select-"));
    try {
      const options: DesignOption[] = passing.map((asset, index) => {
        const optionId = asset.designOptionId ?? `option_${index + 1}`;
        const imagePath = join(stage, `${optionId}.png`);
        copyFileSync(join(projectDir, "assets", asset.assetId, "image.png"), imagePath);
        return { optionId, assetId: asset.assetId, imagePath };
      });
      const raw = await (input.runner ?? claudeOpusSelectionRunner)({ prompt: selectionPrompt(character, options), readDir: stage, model });
      const parsed = parseSelection(raw, options);
      selection = {
        characterCode: character.code,
        chosenAssetId: parsed.chosen.assetId,
        chosenOptionId: parsed.chosen.optionId,
        reasons: parsed.reasons,
        perOption: parsed.perOption,
        selectedBy: "claude-opus",
        model,
        confirmedAtG1: false,
        createdAt: new Date().toISOString(),
      };
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
  mkdirSync(join(projectDir, DESIGN_SELECTION_DIR), { recursive: true });
  writeFileSync(join(projectDir, DESIGN_SELECTION_DIR, `${character.code}.json`), JSON.stringify(selection, null, 2));
  writeFreezeEntry(projectDir, character.code, selection.chosenAssetId);
  return selection;
}
