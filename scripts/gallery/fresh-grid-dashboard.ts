/**
 * Live results page for a project's look-development run (any project: EROS_PROJECT=<ID>).
 *
 *   EROS_OUTPUT_ROOT=outputs/fresh_grid_2026-12-22 PORT=4330 node --experimental-strip-types scripts/gallery/fresh-grid-dashboard.ts
 *
 * Character grids (design | reference views | expressions | costumes), then props, locations and scene
 * keys as single images. Every cell shows its own Opus QC verdict, criteria with evidence, repair
 * attempts and cost (generation + QC). Data is rebuilt from the run folder on each request.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { fitInsideReviewPicture } from "../../src/image/review-picture.ts";
import type { AssetRecord } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { hiddenAttempts } from "../../src/handoff/current-deliverables.ts";
import { lifetimeAttemptCap } from "../../src/workflows/run.ts";
import { getsIdentityImages } from "../../src/look/cast.ts";
import { readDesignFreeze } from "../../src/qc/prj-1147-approved-designs.ts";

const PORT = Number(process.env.PORT ?? 4330);
const config = loadConfig();
// EROS_PROJECT=<ID> for any project (a second dashboard on another PORT shows a second project).
const PROJECT = process.env.EROS_PROJECT ?? "PRJ_1147_CALL";
const store = new FileAssetStore(config.outputRoot);
const projectDir = store.projectDir(PROJECT);
const thumbDir = join(projectDir, ".thumbs");
mkdirSync(thumbDir, { recursive: true });

type Answer = { item: string; answer: string; confidence?: number; evidence?: string; mustPass?: boolean; kind?: string };
type Attempt = {
  graded?: string | boolean;
  assetId: string; revision: number; createdAt: string; qcStatus: string; workflowState?: string;
  answers: Answer[]; genUsd: number; qcUsd: number;
};
type Cell = { slot: string; label: string; group: string; status: string; attempts: Attempt[]; versionAttempts: number; current?: Attempt; genUsd: number; qcUsd: number; notes?: Array<{ note: string; reason: string; by?: string; at?: string }> };

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function costs() {
  const gen = new Map<string, number>();
  const calls = readJson<unknown>(join(projectDir, "provider_calls.json"), []);
  const list = (Array.isArray(calls) ? calls : (calls as { calls?: unknown[] }).calls ?? []) as Array<Record<string, unknown>>;
  for (const call of list) {
    const id = call.assetId as string | undefined;
    const usd = Number(call.finalUsd ?? call.finalCostUsd ?? 0);
    if (id && Number.isFinite(usd)) gen.set(id, (gen.get(id) ?? 0) + usd);
  }
  const qc = new Map<string, number>();
  const path = join(projectDir, "qc-cost-ledger.jsonl");
  if (existsSync(path)) {
    for (const line of readFileSync(path, "utf8").split("\n").filter(Boolean)) {
      try {
        const row = JSON.parse(line) as { assetId: string; usd: number };
        qc.set(row.assetId, (qc.get(row.assetId) ?? 0) + Number(row.usd || 0));
      } catch { /* skip */ }
    }
  }
  return { gen, qc };
}

function answersFor(asset: AssetRecord): Answer[] {
  const report = readJson<{ answers?: Answer[] }>(join(projectDir, "assets", asset.assetId, "qc.json"), {});
  return (report.answers ?? []).map((a) => ({ item: a.item, answer: a.answer, confidence: a.confidence, evidence: a.evidence, mustPass: a.mustPass, kind: a.kind }));
}

function statusOf(asset: AssetRecord | undefined): string {
  if (!asset) return "pending";
  // The workflow writes a fail/needs_person placeholder before QC runs; until a reviewer answer
  // exists the image is still being reviewed.
  const report = readJson<{ answers?: Array<{ source?: string }> }>(join(projectDir, "assets", asset.assetId, "qc.json"), {});
  if (!(report.answers ?? []).some((a) => a.source !== "deterministic")) return "reviewing";
  if (asset.workflowState === "needs_person") return "needs_person";
  return asset.qcStatus ?? "pending";
}

function buildData() {
  const project = readJson<any>(join(projectDir, "project.snapshot.json"), null);
  if (!project) return { error: "Run has not started yet." };
  // Same hidden set as the hand-off (src/handoff/current-deliverables.ts): discarded runs and attempts
  // made from a superseded brief never show as the current image.
  const { discarded, superseded, all: hidden } = hiddenAttempts(projectDir);
  const allAssets = existsSync(join(projectDir, "manifest.json")) ? store.listAssets(PROJECT) : [];
  const assets = allAssets.filter((a) => !hidden.has(a.assetId));
  const { gen, qc } = costs();
  const spend = (ids: Set<string>) => [...ids].reduce((sum, id) => sum + (gen.get(id) ?? 0) + (qc.get(id) ?? 0), 0);
  const discardedUsd = spend(discarded);
  const supersededUsd = spend(superseded);
  const toAttempt = (a: AssetRecord): Attempt => ({
    assetId: a.assetId, revision: a.revision, createdAt: a.createdAt, qcStatus: statusOf(a), workflowState: a.workflowState,
    answers: answersFor(a), genUsd: gen.get(a.assetId) ?? 0, qcUsd: qc.get(a.assetId) ?? 0,
    graded: a.modelId === "low_key_grade" ? a.parentAssetId ?? true : undefined,
  });
  const frozen = new Set(Object.values(readDesignFreeze(projectDir) ?? {}));
  const cell = (slot: string, label: string, group: string, match: (a: AssetRecord) => boolean): Cell => {
    const list = assets.filter(match).sort((l, r) => l.createdAt.localeCompare(r.createdAt));
    // Shown image: the design picked for the freeze (best-of-3), else the newest QC pass, else the newest attempt.
    const chosen = list.find((a) => frozen.has(a.assetId)) ?? [...list].reverse().find((a) => statusOf(a) === "pass") ?? list.at(-1);
    const attempts = list.map(toAttempt);
    // Attempts on the current version (card + its accepted references), the count the 4-attempt cap applies to.
    // Earlier versions (a card the planner rewrote, a set fixed upstream) stay visible in the attempt strip.
    const last = list.at(-1);
    const budget = readJson<Record<string, { attempts: number; total?: number }>>(join(projectDir, "attempt-budget.json"), {});
    const entry = last ? budget[`${last.deliverableType}:${last.entityCode}:${last.view ?? ""}`] : undefined;
    const versionAttempts = entry?.attempts ?? attempts.filter((t) => !t.graded).length;
    const costumeCode = slot.includes(":costume:") ? slot.split(":costume:")[1] : undefined;
    const notes = (project.promptNotes ?? []).filter((n: any) => n.target === slot || n.target === costumeCode).map((n: any) => ({ note: n.note, reason: n.reason, by: n.addedBy, at: n.at }));
    return {
      slot, label, group, status: statusOf(chosen), attempts, versionAttempts, notes,
      current: chosen ? attempts.find((t) => t.assetId === chosen.assetId) : undefined,
      genUsd: attempts.reduce((s, t) => s + t.genUsd, 0), qcUsd: attempts.reduce((s, t) => s + t.qcUsd, 0),
    };
  };
  // Unseen voices and crowds get no identity images (src/look/cast.ts); they are listed, not counted.
  const characters = project.characters.filter((c: any) => getsIdentityImages(c)).map((c: any) => {
    const cells: Cell[] = [];
    cells.push(cell(`${c.code}:design`, "Design", "Character design", (a) => a.deliverableType === "character_design" && a.entityCode === c.code));
    for (const v of (project.referenceViews ?? ["front", "three_quarter", "profile", "back"])) {
      cells.push(cell(`${c.code}:view:${v}`, v.replace("_", "-"), "Reference views", (a) => a.deliverableType === "character_reference_sheet" && a.entityCode === c.code && a.view === v));
    }
    for (const e of (project.expressions ?? []).filter((x: any) => x.characterCode === c.code)) {
      cells.push(cell(`${c.code}:expr:${e.id}`, e.label ?? e.id, "Expressions", (a) => a.deliverableType === "expression_set" && a.entityCode === c.code && a.view === e.id));
    }
    for (const k of project.costumes.filter((x: any) => x.characterCode === c.code)) {
      cells.push(cell(`${c.code}:costume:${k.code}`, k.code, "Costumes", (a) => a.deliverableType === "costume_reference" && a.entityCode === k.code));
    }
    const variantOf = c.variantOf ? ` Younger/older self of ${c.variantOf}.` : "";
    const note = variantOf ? variantOf.trim() : undefined;
    return { code: c.code, name: c.name, age: c.ageYears, presentation: c.appearance, note, cells };
  });
  const singles = (type: string, items: any[], name: (x: any) => string) =>
    items.map((x) => cell(x.code, name(x), type, (a) => a.deliverableType === type && a.entityCode === x.code));
  const props = singles("prop_reference", project.props, (p) => p.name ?? p.code);
  const locations = singles("location_design", project.locations, (l) => l.name ?? l.code);
  const scenes = singles("scene_key", project.scenes, (s) => `${s.code} · ${s.timeOfDay}`);
  // Storyboard frames (step 7): one cell per shot the shot list marks needsImage. Counted in the totals:
  // the deliverables run from character design through storyboard frames.
  const storyboard = project.shots.filter((x: any) => x.needsImage).map((x: any) =>
    cell(x.code, `${x.code} · ${x.storyboardReason ?? ""} · ${x.shotSize}`, "storyboard_frame", (a) => a.deliverableType === "storyboard_frame" && a.entityCode === x.code));
  const lookDev = [...characters.flatMap((c: any) => c.cells), ...props, ...locations, ...scenes];
  const all = [...lookDev, ...storyboard];
  const tally = (cells: Cell[]) => ({
    total: cells.length,
    pass: cells.filter((c) => c.status === "pass").length,
    fail: cells.filter((c) => c.status === "fail" || c.status === "fix").length,
    needs_person: cells.filter((c) => c.status === "needs_person").length,
    pending: cells.filter((c) => c.status === "pending" || c.status === "reviewing").length,
    attempts: cells.reduce((s, c) => s + c.attempts.length, 0),
    genUsd: cells.reduce((s, c) => s + c.genUsd, 0),
    qcUsd: cells.reduce((s, c) => s + c.qcUsd, 0),
  });
  const logPath = join(projectDir, "fresh-grid-run.jsonl");
  const lastEvent = existsSync(logPath) ? readFileSync(logPath, "utf8").trim().split("\n").at(-1) : undefined;
  const notImaged = project.characters.filter((c: any) => !getsIdentityImages(c)).map((c: any) => `${c.name} (${c.group ? "crowd: appears as extras in frames" : "heard only"})`);
  return {
    notImaged,
    attemptCap: lifetimeAttemptCap(),
    title: project.title ?? PROJECT,
    generatedAt: new Date().toISOString(),
    running: existsSync(join(projectDir, ".live-qc.lock")),
    lastEvent: lastEvent ? JSON.parse(lastEvent) : undefined,
    totals: { ...tally(all), discardedAttempts: discarded.size, discardedUsd, supersededAttempts: superseded.size, supersededUsd },
    handoff: readJson<any>(join(projectDir, "handoff", "charith", "image-handoff.json"), null)
      ? (() => { const h = readJson<any>(join(projectDir, "handoff", "charith", "image-handoff.json"), null); return { createdAt: h.created_at, delivered: h.items.length, open: h.open_items.length }; })()
      : undefined,
    byStage: {
      "Character design": tally(all.filter((c) => c.group === "Character design")),
      "Reference views": tally(all.filter((c) => c.group === "Reference views")),
      Expressions: tally(all.filter((c) => c.group === "Expressions")),
      Costumes: tally(all.filter((c) => c.group === "Costumes")),
      Props: tally(props), Locations: tally(locations), "Scene keys": tally(scenes),
      "Storyboard frames": tally(storyboard),
    },
    lookDevTotals: tally(lookDev),
    storyboardTotals: tally(storyboard),
    characters, props, locations, scenes, storyboard,
  };
}

let cache: { at: number; body: string } | undefined;
function dataJson(): string {
  if (!cache || Date.now() - cache.at > 5000) cache = { at: Date.now(), body: JSON.stringify(buildData()) };
  return cache.body;
}

function image(assetId: string, size: "thumb" | "full"): { bytes: Buffer; type: string } | undefined {
  if (!/^ast_[0-9a-f-]{36}$/.test(assetId)) return undefined;
  const src = join(projectDir, "assets", assetId, "image.png");
  if (!existsSync(src)) return undefined;
  const px = size === "thumb" ? 480 : 1400;
  const cached = join(thumbDir, `${assetId}-${px}.jpg`);
  if (existsSync(cached)) return { bytes: readFileSync(cached), type: "image/jpeg" };
  const out = fitInsideReviewPicture(readFileSync(src), px, "jpeg");
  if (out.mimeType === "image/jpeg") writeFileSync(cached, out.bytes);
  return { bytes: out.bytes, type: out.mimeType };
}

const PAGE = readFileSync(new URL("./fresh-grid-dashboard.html", import.meta.url), "utf8");

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  try {
    if (url.pathname === "/" || url.pathname === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(PAGE);
    }
    if (url.pathname === "/data.json") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(dataJson());
    }
    const m = /^\/img\/(thumb|full)\/(ast_[0-9a-f-]{36})\.jpg$/.exec(url.pathname);
    if (m) {
      const img = image(m[2]!, m[1] as "thumb" | "full");
      if (!img) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": img.type, "cache-control": "public, max-age=86400" });
      return res.end(img.bytes);
    }
    res.writeHead(404); res.end();
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(error instanceof Error ? error.message : "error");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`fresh grid dashboard on http://127.0.0.1:${PORT} (root ${config.outputRoot})`));
