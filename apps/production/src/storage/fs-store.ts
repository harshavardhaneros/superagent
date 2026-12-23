import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { danglingReferenceIds, invalidateDependents } from "../qc/lineage.ts";
import { productionEligibility, readQcEvaluation, type QcEvaluationRecord } from "../qc/enforce.ts";
import { assetRecordSchema, type AssetRecord, type QcReport } from "../schemas.ts";

export interface SaveAssetInput {
  projectId: string;
  deliverableType: AssetRecord["deliverableType"];
  entityCode: string;
  promptVersion: string;
  recipeId: AssetRecord["recipeId"];
  modelId: string;
  referenceAssetIds: string[];
  width: number;
  height: number;
  mimeType: string;
  bytes: Buffer;
  inputsHash: string;
  qcStatus: AssetRecord["qcStatus"];
  workflowState?: AssetRecord["workflowState"];
  revision: number;
  promptText: string;
  parentAssetId?: string;
  providerCallId?: string;
  designOptionId?: string;
  view?: string;
  metadataExtra?: Record<string, unknown>;
}

export class FileAssetStore {
  readonly root: string;
  constructor(root: string) {
    this.root = root;
    mkdirSync(root, { recursive: true });
  }

  projectDir(projectId: string): string {
    const dir = join(this.root, projectId);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  private manifestPath(projectId: string): string {
    return join(this.projectDir(projectId), "manifest.json");
  }

  listAssets(projectId: string): AssetRecord[] {
    const path = this.manifestPath(projectId);
    if (!existsSync(path)) return [];
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { assets: unknown[] };
    return parsed.assets.map((asset) => assetRecordSchema.parse(asset));
  }

  getAsset(projectId: string, assetId: string): AssetRecord {
    const asset = this.listAssets(projectId).find((item) => item.assetId === assetId);
    if (!asset) throw new Error(`Asset ${assetId} was not found in ${projectId}.`);
    return asset;
  }

  readBytes(asset: AssetRecord): Buffer {
    return readFileSync(asset.filePath);
  }

  /** A current file with the same inputs. This does not make the asset production-eligible. */
  findGenerated(projectId: string, inputsHash: string, recipeId: AssetRecord["recipeId"]): AssetRecord | undefined {
    // Reuse saves a paid call only for an image that passed QC; a failed or parked image is regenerated.
    return this.listAssets(projectId).find((asset) => asset.inputsHash === inputsHash && asset.recipeId === recipeId && asset.revision > 0 && asset.lineage === "current"
      && asset.qcStatus === "pass" && asset.workflowState !== "needs_person");
  }

  findReusable(projectId: string, inputsHash: string, recipeId: AssetRecord["recipeId"]): AssetRecord | undefined {
    return this.listAssets(projectId).find((asset) => {
      if (asset.inputsHash !== inputsHash || asset.recipeId !== recipeId || asset.revision <= 0 || asset.lineage !== "current") return false;
      const evaluation = readQcEvaluation(this.projectDir(projectId), asset.assetId);
      return productionEligibility({ asset, evaluation, requireHumanApproval: false }).semanticallySelectable;
    });
  }

  /** Updates QC for the current bytes. Approval is left unchanged. */
  writeIndependentQc(projectId: string, assetId: string, report: QcReport, evaluation: QcEvaluationRecord): AssetRecord {
    if (report.assetId !== assetId || (report.reviewer !== "qc-reviewer" && report.reviewer !== "image-qc-reviewer") || report.sawGenerationPrompt !== false) {
      throw new Error(`QC for ${assetId} is not a compatible image report.`);
    }
    const current = this.getAsset(projectId, assetId);
    if (current.sha256 !== evaluation.sha256 || current.inputsHash !== evaluation.inputsHash || current.lineage !== evaluation.lineage) {
      throw new Error(`QC for ${assetId} does not match the stored asset version.`);
    }
    // Refuse a conflicting review BEFORE writing anything: the review log is append-only, and a refusal after the
    // asset's qc.json was rewritten left the asset and its review record disagreeing (2026-12-23 re-QC).
    const reviewDirEarly = join(this.projectDir(projectId), "qc-reviews");
    const reviewPathEarly = join(reviewDirEarly, `${evaluation.packetId}.json`);
    if (existsSync(reviewPathEarly)) {
      const prior = JSON.parse(readFileSync(reviewPathEarly, "utf8")) as { verdict?: string; reviewer?: string };
      if (prior.verdict !== report.verdict || prior.reviewer !== evaluation.independentReviewer) {
        throw new Error(`Packet ${evaluation.packetId} already has a different recorded review. Nothing was written.`);
      }
    }
    const updated: AssetRecord = { ...current, qcStatus: report.verdict, workflowState: report.workflowState, approval: current.approval };
    const assets = this.listAssets(projectId).map((asset) => (asset.assetId === assetId ? updated : asset));
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets }, null, 2));
    const metadataPath = join(this.projectDir(projectId), "assets", assetId, "metadata.json");
    const previous = JSON.parse(readFileSync(metadataPath, "utf8")) as Record<string, unknown>;
    writeFileSync(metadataPath, JSON.stringify({ ...previous, ...updated, approval: current.approval, qcStatus: report.verdict }, null, 2));
    writeFileSync(join(this.projectDir(projectId), "assets", assetId, "qc.json"), JSON.stringify(report, null, 2));
    const dir = join(this.projectDir(projectId), "qc-evaluations");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${assetId}.json`), JSON.stringify(evaluation, null, 2));
    const review = {
      packetId: evaluation.packetId,
      assetId,
      sha256: evaluation.sha256,
      inputsHash: evaluation.inputsHash,
      verdict: report.verdict,
      reviewer: evaluation.independentReviewer,
      approvalWritten: false as const,
    };
    const reviewDir = join(this.projectDir(projectId), "qc-reviews");
    mkdirSync(reviewDir, { recursive: true });
    const reviewPath = join(reviewDir, `${evaluation.packetId}.json`);
    if (existsSync(reviewPath)) {
      const previous = readFileSync(reviewPath, "utf8");
      if (previous !== JSON.stringify(review, null, 2)) throw new Error(`Packet ${evaluation.packetId} already has a different recorded review.`);
    } else {
      writeFileSync(reviewPath, JSON.stringify(review, null, 2));
    }
    return updated;
  }

  saveAsset(input: SaveAssetInput, qc: QcReport, executionNote: string): AssetRecord {
    const assetId = `ast_${randomUUID()}`;
    const dir = join(this.projectDir(input.projectId), "assets", assetId);
    mkdirSync(dir, { recursive: true });
    const extension = input.mimeType === "image/jpeg" ? "jpg" : "png";
    const filePath = join(dir, `image.${extension}`);
    writeFileSync(filePath, input.bytes);
    writeFileSync(join(dir, "prompt.txt"), input.promptText);
    const record = assetRecordSchema.parse({
      assetId,
      projectId: input.projectId,
      deliverableType: input.deliverableType,
      entityCode: input.entityCode,
      promptVersion: input.promptVersion,
      recipeId: input.recipeId,
      modelId: input.modelId,
      referenceAssetIds: input.referenceAssetIds,
      createdAt: new Date().toISOString(),
      width: input.width,
      height: input.height,
      mimeType: input.mimeType,
      filePath,
      byteLength: input.bytes.length,
      sha256: createHash("sha256").update(input.bytes).digest("hex"),
      inputsHash: input.inputsHash,
      qcStatus: input.qcStatus,
      workflowState: input.workflowState,
      revision: input.revision,
      approval: { state: "pending" },
      parentAssetId: input.parentAssetId,
      providerCallId: input.providerCallId,
      designOptionId: input.designOptionId,
      view: input.view,
      lineage: "current",
      reused: false,
    });
    writeFileSync(join(dir, "qc.json"), JSON.stringify({ ...qc, assetId }, null, 2));
    writeFileSync(join(dir, "metadata.json"), JSON.stringify({ ...record, ...input.metadataExtra, executionNote }, null, 2));
    const assets = [...this.listAssets(input.projectId), record];
    writeFileSync(this.manifestPath(input.projectId), JSON.stringify({ projectId: input.projectId, assets }, null, 2));
    return record;
  }

  approve(projectId: string, assetId: string, by: string, note?: string): AssetRecord {
    const assets = this.listAssets(projectId).map((asset) => {
      if (asset.assetId !== assetId) return asset;
      return {
        ...asset,
        approval: { state: "approved" as const, by, at: new Date().toISOString(), note },
      };
    });
    if (!assets.some((asset) => asset.assetId === assetId)) throw new Error(`Asset ${assetId} was not found.`);
    const approved = assets.find((asset) => asset.assetId === assetId)!;
    const settled = this.markDependentsStale(assets, approved);
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets: settled }, null, 2));
    const current = settled.find((asset) => asset.assetId === assetId)!;
    writeFileSync(join(this.projectDir(projectId), "assets", assetId, "metadata.json"), JSON.stringify(current, null, 2));
    for (const asset of settled) {
      if (asset.lineage !== "stale") continue;
      writeFileSync(join(this.projectDir(projectId), "assets", asset.assetId, "metadata.json"), JSON.stringify(asset, null, 2));
    }
    return current;
  }

  setApproval(projectId: string, assetId: string, approval: AssetRecord["approval"]): AssetRecord {
    const assets = this.listAssets(projectId).map((asset) => (asset.assetId === assetId ? { ...asset, approval } : asset));
    const updated = assets.find((asset) => asset.assetId === assetId);
    if (!updated) throw new Error(`Asset ${assetId} was not found.`);
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets }, null, 2));
    writeFileSync(join(this.projectDir(projectId), "assets", assetId, "metadata.json"), JSON.stringify(updated, null, 2));
    return updated;
  }

  /** Drops an asset from the manifest and marks anything that still names it stale. Files are left in place. */
  removeAsset(projectId: string, assetId: string): AssetRecord[] {
    const assets = this.listAssets(projectId).filter((asset) => asset.assetId !== assetId);
    if (assets.length === this.listAssets(projectId).length) throw new Error(`Asset ${assetId} was not found.`);
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets }, null, 2));
    return this.reconcileDanglingReferences(projectId);
  }

  /** Marks assets that name a missing reference, and their descendants, stale. */
  reconcileDanglingReferences(projectId: string): AssetRecord[] {
    const assets = this.listAssets(projectId);
    const dangling = danglingReferenceIds(assets);
    if (!dangling.length) return assets;
    const marked = assets.map((asset) => (dangling.includes(asset.assetId) ? { ...asset, lineage: "stale" as const } : asset));
    return this.writeLineage(projectId, invalidateDependents(marked, dangling));
  }

  invalidateDependentsOf(projectId: string, changedAssetIds: string[], exceptAssetIds: string[] = []): AssetRecord[] {
    const assets = this.listAssets(projectId);
    const next = invalidateDependents(assets, changedAssetIds, exceptAssetIds);
    return this.writeLineage(projectId, next);
  }

  private writeLineage(projectId: string, next: AssetRecord[]): AssetRecord[] {
    const previous = this.listAssets(projectId);
    const normalized = next.map((asset) => {
      const before = previous.find((item) => item.assetId === asset.assetId);
      if (before && before.lineage === "current" && asset.lineage === "stale" && asset.approval.state === "approved") {
        return { ...asset, approval: { state: "pending" as const } };
      }
      return asset;
    });
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets: normalized }, null, 2));
    for (const asset of normalized) {
      const before = previous.find((item) => item.assetId === asset.assetId);
      if (!before) continue;
      if (before.lineage !== asset.lineage || JSON.stringify(before.approval) !== JSON.stringify(asset.approval)) {
        writeFileSync(join(this.projectDir(projectId), "assets", asset.assetId, "metadata.json"), JSON.stringify(asset, null, 2));
      }
    }
    return normalized;
  }

  setWorkflowState(projectId: string, assetId: string, workflowState: AssetRecord["workflowState"]): AssetRecord {
    const assets = this.listAssets(projectId).map((asset) => (asset.assetId === assetId ? { ...asset, workflowState } : asset));
    const updated = assets.find((asset) => asset.assetId === assetId);
    if (!updated) throw new Error(`Asset ${assetId} was not found.`);
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets }, null, 2));
    writeFileSync(join(this.projectDir(projectId), "assets", assetId, "metadata.json"), JSON.stringify(updated, null, 2));
    return updated;
  }

  setLineage(projectId: string, assetId: string, lineage: AssetRecord["lineage"]): AssetRecord {
    const assets = this.listAssets(projectId).map((asset) => (asset.assetId === assetId ? { ...asset, lineage } : asset));
    const updated = assets.find((asset) => asset.assetId === assetId);
    if (!updated) throw new Error(`Asset ${assetId} was not found.`);
    writeFileSync(this.manifestPath(projectId), JSON.stringify({ projectId, assets }, null, 2));
    writeFileSync(join(this.projectDir(projectId), "assets", assetId, "metadata.json"), JSON.stringify(updated, null, 2));
    return updated;
  }

  appendReviewAudit(projectId: string, event: unknown): void {
    const path = join(this.projectDir(projectId), "review-audit.jsonl");
    writeFileSync(path, `${JSON.stringify(event)}\n`, { flag: "a" });
  }

  readReviewAudit(projectId: string): unknown[] {
    const path = join(this.projectDir(projectId), "review-audit.jsonl");
    if (!existsSync(path)) return [];
    return readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as unknown);
  }

  private markDependentsStale(assets: AssetRecord[], approved: AssetRecord): AssetRecord[] {
    if (approved.deliverableType !== "character_design") return assets;
    const downstream = new Set(["character_reference_sheet", "expression_set", "costume_reference", "costume_edit"]);
    let current = assets;
    let changed = true;
    while (changed) {
      changed = false;
      current = current.map((asset) => {
        if (asset.entityCode !== approved.entityCode || asset.assetId === approved.assetId || asset.lineage === "stale") return asset;
        if (!downstream.has(asset.deliverableType)) return asset;
        const refs = current.filter((item) => asset.referenceAssetIds.includes(item.assetId));
        const otherConcept = refs.some((item) => item.deliverableType === "character_design" && item.assetId !== approved.assetId);
        const staleRef = refs.some((item) => item.lineage === "stale");
        if (!otherConcept && !staleRef) return asset;
        changed = true;
        return { ...asset, lineage: "stale" as const };
      });
    }
    return current;
  }

  writeExecution(projectId: string, execution: unknown): void {
    const dir = join(this.projectDir(projectId), "executions");
    mkdirSync(dir, { recursive: true });
    const id = (execution as { executionId: string }).executionId;
    writeFileSync(join(dir, `${id}.json`), JSON.stringify(execution, null, 2));
  }

  ledgerCount(projectId: string): number {
    const path = join(this.projectDir(projectId), "ledger.json");
    if (!existsSync(path)) return 0;
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { calls: unknown[] };
    return parsed.calls.length;
  }

  recordCall(projectId: string, entry: Record<string, unknown>): void {
    const path = join(this.projectDir(projectId), "ledger.json");
    const calls = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as { calls: unknown[] }).calls : [];
    calls.push({ at: new Date().toISOString(), ...entry });
    writeFileSync(path, JSON.stringify({ calls }, null, 2));
  }

  writeGallery(projectId: string): string {
    const assets = this.listAssets(projectId);
    const cards = assets
      .map((asset) => {
        const relative = `assets/${asset.assetId}/${asset.mimeType === "image/jpeg" ? "image.jpg" : "image.png"}`;
        return `<figure><img src="${relative}" alt="${asset.entityCode} ${asset.deliverableType}"><figcaption><strong>${asset.entityCode}</strong> ${asset.deliverableType} rev ${asset.revision}<br>${asset.qcStatus} · ${asset.approval.state}<br><code>${asset.assetId}</code></figcaption></figure>`;
      })
      .join("\n");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${projectId} gallery</title><style>body{font-family:sans-serif;background:#111;color:#eee}figure{display:inline-block;width:280px;margin:12px;vertical-align:top}img{width:100%;background:#222}figcaption{font-size:13px}</style></head><body><h1>${projectId}</h1>${cards || "<p>No assets yet.</p>"}</body></html>`;
    const file = join(this.projectDir(projectId), "gallery.html");
    writeFileSync(file, html);
    return file;
  }
}
