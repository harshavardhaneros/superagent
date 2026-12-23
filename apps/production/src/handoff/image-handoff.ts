/**
 * Package the accepted look-development pictures for video generation (Harsha → Charith hand-off,
 * assignment D.5: "Sheets, Element sources, scene keys → Charith: references for every video unit";
 * "Every picture … stored once with an asset reference; never a raw link").
 *
 * Output: <projectDir>/handoff/charith/
 *   image-handoff.json            the manifest (contract: packages/contracts image-handoff-v1)
 *   <slot-dir>/<ENTITY>/<uuid>.png one working copy per accepted picture (the future bucket path)
 *   scene-packs/<SCnnn>.json       the reference pack for each scene's video units
 *
 * Only QC-passed, non-superseded pictures are handed off; every other required slot is listed in
 * `open_items` and in the affected scene's `missing`, so video can see exactly what is not ready.
 * Reads only; no paid calls. G1 stays "pending" until a person approves it in Studio.
 */
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { imageHandoffSchema, type ImageHandoff } from "../../../../packages/contracts/src/image-handoff.ts";
import { colourStats, decodePng } from "../image/png.ts";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import { currentDeliverableSlots, type DeliverableSlot, type SlotKind } from "./current-deliverables.ts";

const SLOT_DIR: Record<SlotKind, string> = {
  character_design: "sheets",
  reference_view: "sheets",
  expression: "expressions",
  costume: "costumes",
  prop: "props",
  location: "locations",
  scene_key: "scene_keys",
  storyboard_frame: "storyboard",
};

function codeFor(slot: DeliverableSlot, revision: number): string {
  const version = `V${String(revision).padStart(3, "0")}`;
  const clean = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  switch (slot.kind) {
    case "character_design": return `${clean(slot.entityCode)}_DESIGN_${version}`;
    case "reference_view": return `${clean(slot.entityCode)}_SHEET_${clean(slot.view ?? "VIEW")}_${version}`;
    case "expression": return `${clean(slot.entityCode)}_EXPR_${clean(slot.view ?? "EXPR")}_${version}`;
    case "costume": return `${clean(slot.entityCode)}_COSTUME_${version}`;
    case "prop": return `${clean(slot.entityCode)}_${version}`;
    case "location": return `${clean(slot.entityCode)}_DESIGN_${version}`;
    case "scene_key": return `${clean(slot.entityCode)}_KEY_${version}`;
    case "storyboard_frame": return `${clean(slot.entityCode)}_BOARD_${version}`;
  }
}

function scenesFor(project: ProjectFixture, slot: DeliverableSlot): string[] {
  const scenes = project.scenes;
  switch (slot.kind) {
    case "scene_key": return [slot.entityCode];
    case "storyboard_frame": return project.shots.filter((shot) => shot.code === slot.entityCode).map((shot) => shot.sceneCode);
    case "location": return scenes.filter((s) => s.locationCode === slot.entityCode).map((s) => s.code);
    case "prop": return scenes.filter((s) => s.propCodes?.includes(slot.entityCode)).map((s) => s.code);
    case "costume": return scenes.filter((s) => s.costumeCodes?.includes(slot.entityCode)).map((s) => s.code);
    default: return scenes.filter((s) => s.characterCodes?.includes(slot.characterCode ?? slot.entityCode)).map((s) => s.code);
  }
}

function readCosts(projectDir: string): { gen: Map<string, number>; qc: Map<string, number> } {
  const gen = new Map<string, number>();
  const callsPath = join(projectDir, "provider_calls.json");
  if (existsSync(callsPath)) {
    const raw = JSON.parse(readFileSync(callsPath, "utf8")) as unknown;
    const list = (Array.isArray(raw) ? raw : (raw as { calls?: unknown[] }).calls ?? []) as Array<Record<string, unknown>>;
    for (const call of list) {
      const id = call.assetId as string | undefined;
      const usd = Number(call.finalUsd ?? call.finalCostUsd ?? 0);
      if (id && Number.isFinite(usd)) gen.set(id, (gen.get(id) ?? 0) + usd);
    }
  }
  const qc = new Map<string, number>();
  const ledger = join(projectDir, "qc-cost-ledger.jsonl");
  if (existsSync(ledger)) {
    for (const line of readFileSync(ledger, "utf8").split("\n").filter(Boolean)) {
      try {
        const row = JSON.parse(line) as { assetId: string; usd: number };
        qc.set(row.assetId, (qc.get(row.assetId) ?? 0) + Number(row.usd || 0));
      } catch { /* a torn last line is skipped */ }
    }
  }
  return { gen, qc };
}

export function buildImageHandoff(input: {
  project: ProjectFixture;
  assets: AssetRecord[];
  projectDir: string;
  imagePath: (asset: AssetRecord) => string;
  generationModel: string;
  qcModel: string;
  now?: Date;
}): { handoff: ImageHandoff; files: Array<{ from: string; to: string }> } {
  const { project, projectDir } = input;
  const slots = currentDeliverableSlots(project, input.assets, projectDir);
  const { gen, qc } = readCosts(projectDir);
  const files: Array<{ from: string; to: string }> = [];
  const items: ImageHandoff["items"] = [];
  const openItems: ImageHandoff["open_items"] = [];
  const codeBySlot = new Map<string, string>();

  for (const slot of slots) {
    const asset = slot.accepted;
    if (!asset) {
      const last = slot.attempts.at(-1);
      openItems.push({
        slot: slot.slot,
        kind: slot.kind,
        reason: last ? `No attempt passed QC (${slot.attempts.length} attempt(s); latest ${last.qcStatus ?? "unknown"}).` : "Not generated yet.",
      });
      continue;
    }
    const source = input.imagePath(asset);
    const bytes = readFileSync(source);
    const uuid = asset.assetId.replace(/^ast_/, "");
    const slotDir = SLOT_DIR[slot.kind];
    const relative = `${slotDir}/${slot.entityCode}/${uuid}.png`;
    const report = JSON.parse(readFileSync(join(projectDir, "assets", asset.assetId, "qc.json"), "utf8")) as {
      verdict?: string; reviewer?: string; answers?: Array<{ mustPass?: boolean; answer: string }>;
    };
    const mustPass = (report.answers ?? []).filter((a) => a.mustPass);
    const code = codeFor(slot, asset.revision ?? 1);
    codeBySlot.set(slot.slot, code);
    let colourTarget: ImageHandoff["items"][number]["colour_target"];
    if (slot.kind === "scene_key") {
      const stats = colourStats(decodePng(bytes));
      colourTarget = {
        lab: { L: +stats.lab.L.toFixed(2), a: +stats.lab.a.toFixed(2), b: +stats.lab.b.toFixed(2) },
        colour_temperature: stats.colourTemperature,
        mean_rgb: [+stats.meanR.toFixed(1), +stats.meanG.toFixed(1), +stats.meanB.toFixed(1)],
      };
    }
    items.push({
      slot: slot.slot,
      kind: slot.kind,
      entity_code: slot.entityCode,
      ...(slot.characterCode ? { character_code: slot.characterCode } : {}),
      ...(slot.view ? { view: slot.view } : {}),
      label: slot.label,
      scenes: scenesFor(project, slot),
      asset: {
        asset_id: uuid,
        code,
        kind: "image",
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        gcs_path: `super-agent/${project.projectId}/${slotDir}/${slot.entityCode}/${uuid}.png`,
        local_path: relative,
      },
      qc: {
        level: "frame",
        target_id: code,
        verdict: "pass",
        reviewer: report.reviewer ?? "qc-reviewer",
        must_pass_items: mustPass.length,
        must_pass_failed: mustPass.filter((a) => a.answer === "fail" || a.answer === "not_visible").length,
      },
      attempts: slot.attempts.length,
      ...(colourTarget ? { colour_target: colourTarget } : {}),
    });
    files.push({ from: source, to: relative });
  }

  const accepted = (slotId: string) => codeBySlot.get(slotId) ?? null;
  const scenes: ImageHandoff["scenes"] = project.scenes.map((scene) => {
    const missing: string[] = [];
    const need = (slotId: string) => {
      const code = accepted(slotId);
      if (!code) missing.push(slotId);
      return code;
    };
    const cast = (scene.characterCodes ?? []).map((characterCode, index) => {
      const lookCode = scene.costumeCodes?.[index] ?? null;
      const sheet = ["front", "three_quarter", "profile", "back"]
        .map((view) => need(`${characterCode}:view:${view}`))
        .filter((code): code is string => Boolean(code));
      return {
        character_code: characterCode,
        look_code: lookCode,
        sheet,
        costume: lookCode ? need(`${characterCode}:costume:${lookCode}`) : null,
      };
    });
    return {
      scene_code: scene.code,
      scene_key: need(scene.code),
      location: need(scene.locationCode),
      cast,
      props: (scene.propCodes ?? []).map((code) => need(code)).filter((code): code is string => Boolean(code)),
      storyboard_frames: project.shots.filter((shot) => shot.sceneCode === scene.code && shot.needsImage)
        .map((shot) => accepted(`board:${shot.code}`)).filter((code): code is string => Boolean(code)),
      missing,
    };
  });

  const spend = (map: Map<string, number>) => +[...map.values()].reduce((sum, usd) => sum + usd, 0).toFixed(4);
  const handoff = imageHandoffSchema.parse({
    version: "image-handoff-v1",
    handoff_id: randomUUID(),
    project: project.projectId,
    from_module: "image-generation",
    to_module: "video-generation",
    created_at: (input.now ?? new Date()).toISOString(),
    gate: { name: "G1", state: "pending" },
    models: { generation: input.generationModel, qc: input.qcModel },
    items,
    scenes,
    open_items: openItems,
    spend_usd: { generation: spend(gen), qc: spend(qc) },
  });
  return { handoff, files };
}

/** Write the package folder; replaces any earlier package for this project. */
export function writeImageHandoff(projectDir: string, built: ReturnType<typeof buildImageHandoff>): string {
  const root = join(projectDir, "handoff", "charith");
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, "scene-packs"), { recursive: true });
  for (const file of built.files) {
    const target = join(root, file.to);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file.from, target);
  }
  for (const pack of built.handoff.scenes) {
    writeFileSync(join(root, "scene-packs", `${pack.scene_code}.json`), `${JSON.stringify(pack, null, 2)}\n`);
  }
  writeFileSync(join(root, "image-handoff.json"), `${JSON.stringify(built.handoff, null, 2)}\n`);
  return root;
}
