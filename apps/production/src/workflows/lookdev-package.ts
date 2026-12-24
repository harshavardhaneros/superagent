import { imagedCharacters } from "../look/cast.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { readQcEvaluation } from "../qc/enforce.ts";
import type { AssetRecord, ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { requiredExpressions } from "../look/brief.ts";
import {
  characterReferenceGateComplete,
  isLastLetterProject,
  lookDevHumanGate,
  lookDevAssetAccepted,
  qcQualifies,
  readG1,
  referenceViewGateQualifies,
  referenceViewsForProject,
  selectedDesign,
  sheetViews,
  type G1Record,
} from "./gates.ts";
import { archiveReferenceOnlyG1IfPresent, g1AssetHashBound, g1LocksDownstreamProduction } from "./g1-integrity.ts";

export interface LookDevPackageStatus {
  complete: boolean;
  blockers: string[];
  assetIds: string[];
  needsPerson: string[];
}

function newestQcPassing(store: FileAssetStore, project: ProjectFixture, filter: (asset: AssetRecord) => boolean): AssetRecord | undefined {
  return store
    .listAssets(project.projectId)
    .filter((asset) => filter(asset) && asset.lineage === "current")
    .filter((asset) => packageAssetQualifiesForProject(store, project, asset))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

function packageAssetQualifiesForProject(store: FileAssetStore, project: ProjectFixture, asset: AssetRecord): boolean {
  if (asset.lineage !== "current" || asset.workflowState === "needs_person") return false;
  if (!lookDevAssetAccepted(store, project, asset)) return false;
  if (!qcQualifies(store, asset)) return false;
  return qcEvaluationMatchesAsset(store, project.projectId, asset);
}

export function qcEvaluationMatchesAsset(store: FileAssetStore, projectId: string, asset: AssetRecord): boolean {
  const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
  if (evaluation) {
    return evaluation.lineage === "current" && evaluation.sha256 === asset.sha256 && evaluation.verdict === "pass";
  }
  const report = readEffectiveQcReport(store.projectDir(projectId), asset.assetId)?.report;
  return report?.verdict === "pass";
}

/** Enumerate look-development assets required before G1 (QC pass; Studio approval only when per_asset). */
export function summarizeLookDevPackage(store: FileAssetStore, project: ProjectFixture): LookDevPackageStatus {
  const blockers: string[] = [];
  const needsPerson: string[] = [];
  const assetIds: string[] = [];

  for (const character of imagedCharacters(project)) {
    const design = selectedDesign(store, project.projectId, character.code, project);
    if (!design || !packageAssetQualifiesForProject(store, project, design)) {
      blockers.push(`${character.code}: missing QC-pass character design.`);
      continue;
    }
    assetIds.push(design.assetId);

    const requiredViews = referenceViewsForProject(project);
    const views = sheetViews(store, project.projectId, character.code, design, project);
    if (views.length !== requiredViews.length) {
      blockers.push(`${character.code}: reference views incomplete (${views.length}/${requiredViews.length}).`);
    } else {
      for (const view of views) {
        assetIds.push(view.assetId);
        if (!packageAssetQualifiesForProject(store, project, view) || !referenceViewGateQualifies(store, project, view)) {
          blockers.push(`${character.code} ${view.view}: reference view not accepted.`);
        }
      }
    }

    if (!(project.worldHandoffBinding && !(project.expressions?.length))) {
    for (const expression of requiredExpressions(project, character)) {
      const asset = newestQcPassing(
        store,
        project,
        (row) => row.deliverableType === "expression_set" && row.entityCode === character.code && row.view === expression.id,
      );
      if (!asset) {
        blockers.push(`${character.code} expression ${expression.id}: not QC-pass.`);
      } else {
        assetIds.push(asset.assetId);
      }
    }
    }

    for (const costume of project.costumes.filter((row) => row.characterCode === character.code)) {
      const asset = newestQcPassing(store, project, (row) => row.deliverableType === "costume_reference" && row.entityCode === costume.code);
      if (!asset) {
        blockers.push(`Costume ${costume.code}: not QC-pass.`);
      } else {
        assetIds.push(asset.assetId);
      }
    }
  }

  for (const prop of project.props) {
    const asset = newestQcPassing(
      store,
      project,
      (row) => (row.deliverableType === "prop_reference" || row.deliverableType === "prop_reference_sheet") && row.entityCode === prop.code,
    );
    if (!asset) {
      blockers.push(`Prop ${prop.code}: not QC-pass.`);
    } else {
      assetIds.push(asset.assetId);
    }
  }

  for (const location of project.locations) {
    const asset = newestQcPassing(
      store,
      project,
      (row) => (row.deliverableType === "location_design" || row.deliverableType === "location_reference_sheet") && row.entityCode === location.code,
    );
    if (!asset) {
      blockers.push(`Location ${location.code}: not QC-pass.`);
    } else {
      assetIds.push(asset.assetId);
    }
  }

  for (const scene of project.scenes) {
    const asset = newestQcPassing(
      store,
      project,
      (row) => row.deliverableType === "scene_key" && (row.entityCode === scene.code || row.view === scene.code),
    );
    if (!asset) {
      blockers.push(`Scene key ${scene.code}: not QC-pass.`);
    } else {
      assetIds.push(asset.assetId);
    }
  }

  if (needsPerson.length) {
    blockers.push(`${needsPerson.length} asset(s) require human review (needs_person).`);
  }

  return { complete: blockers.length === 0, blockers, assetIds: [...new Set(assetIds)], needsPerson };
}

/**
 * When g1_only and the full look-dev package QC-passes, write g1.json (hash-bound downstream).
 * This is the only code path that may create the final look-development G1 for g1_only projects.
 */
export function recordLookDevG1IfReady(store: FileAssetStore, project: ProjectFixture, reviewer: string): boolean {
  if (lookDevHumanGate(project) !== "g1_only") return false;
  const trimmed = reviewer.trim();
  if (trimmed.length < 2) return false;
  if (isLastLetterProject(project.projectId)) {
    if (imagedCharacters(project).some((character) => !characterReferenceGateComplete(store, project, character.code))) return false;
  }
  const pkg = summarizeLookDevPackage(store, project);
  if (!pkg.complete) return false;
  const existing = readG1(store, project.projectId);
  if (existing && g1LocksDownstreamProduction(store, project, existing)) {
    const set = new Set(existing.assetIds);
    return pkg.assetIds.length === existing.assetIds.length && pkg.assetIds.every((id) => set.has(id));
  }
  if (existing) {
    archiveReferenceOnlyG1IfPresent(store, project.projectId, project, existing);
  }
  const record: G1Record = { locked: true, channel: "studio", by: trimmed, assetIds: pkg.assetIds, qcChanged: false };
  writeFileSync(join(store.projectDir(project.projectId), "g1.json"), JSON.stringify(record, null, 2));
  return true;
}

export { g1LocksDownstreamProduction } from "./g1-integrity.ts";

export function readLookDevPackageSummary(store: FileAssetStore, project: ProjectFixture): LookDevPackageStatus {
  return summarizeLookDevPackage(store, project);
}