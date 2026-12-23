import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { readQcEvaluation } from "../qc/enforce.ts";
import { isStudioApproval, lookDevHumanGate, lookDevAssetAccepted, selectedDesign, sheetViews, readG1, readQcReport, referenceLibraryReady, referenceViewGateQualifies } from "../workflows/gates.ts";
import { g1LocksDownstreamProduction, readLookDevPackageSummary } from "../workflows/lookdev-package.ts";
import { readSupplementalVisionHint } from "../qc/promote-supplemental.ts";
import { deriveAaravReferenceStudioDisplay, isAaravReferenceSheet } from "./aarav-reference-display.ts";
import { deriveStudioAssetDisplay, humanVerificationPending } from "./studio-display.ts";
import { readLatestIdentityMarkVerification } from "./identity-mark-verification.ts";

export interface G1EligibilitySummary {
  canRecordG1: boolean;
  g1Recorded: boolean;
  expressionsReady: boolean;
  blockers: string[];
  views: Array<{ view: string; assetId: string; qcPass: boolean; studioApproved: boolean; humanVerificationPending: boolean }>;
}

export function summarizeG1Eligibility(store: FileAssetStore, project: ProjectFixture, characterCode: string): G1EligibilitySummary {
  const blockers: string[] = [];
  const design = selectedDesign(store, project.projectId, characterCode, project);
  if (!design) blockers.push(lookDevHumanGate(project) === "g1_only" ? "No QC-pass design is available." : "No QC-pass Studio-approved design is selected.");
  const views = design ? sheetViews(store, project.projectId, characterCode, design) : [];
  if (design && views.length !== 4) blockers.push("Four reference views are not all stored for the selected design.");

  const viewRows = views.map((asset) => {
    const report = readQcReport(store, asset);
    const evaluation = readQcEvaluation(store.projectDir(project.projectId), asset.assetId);
    const markVerification = readLatestIdentityMarkVerification(store.projectDir(project.projectId), asset);
    const supplementalVision = readSupplementalVisionHint(store.projectDir(project.projectId), asset.assetId);
    const aarav = isAaravReferenceSheet(project.projectId, asset);
    const display = aarav
      ? deriveAaravReferenceStudioDisplay({ asset, report, evaluation, markVerification, supplementalVision })
      : deriveStudioAssetDisplay({ asset, report, evaluation, markVerification, supplementalVision });
    const gateReady = referenceViewGateQualifies(store, project, asset);
    const studioApproved = isStudioApproval(asset);
    const humanPending = !aarav && humanVerificationPending(display);
    if (humanPending) blockers.push(`${asset.view} awaits human identity verification.`);
    else if (!gateReady) blockers.push(`${asset.view} is not ready (${display.primaryTitle}).`);
    else if (lookDevHumanGate(project) === "per_asset" && !studioApproved) blockers.push(`${asset.view} has no Studio approval.`);
    else if (lookDevHumanGate(project) === "g1_only" && !lookDevAssetAccepted(store, project, asset)) blockers.push(`${asset.view} is not QC-accepted.`);
    return {
      view: asset.view ?? "",
      assetId: asset.assetId,
      qcPass: gateReady,
      studioApproved,
      humanVerificationPending: humanPending,
    };
  });

  const g1 = readG1(store, project.projectId);
  const lib = referenceLibraryReady(store, project, characterCode);
  const expressionBlockers = lib.ready ? [] : [lib.reason];
  const packageSummary = lookDevHumanGate(project) === "g1_only" ? readLookDevPackageSummary(store, project) : undefined;
  const canRecordG1 = lookDevHumanGate(project) === "g1_only"
    ? packageSummary!.complete
    : blockers.length === 0;
  const g1Blockers = packageSummary && !packageSummary.complete ? packageSummary.blockers : [];
  return {
    canRecordG1,
    g1Recorded: g1LocksDownstreamProduction(store, project, g1),
    expressionsReady: lib.ready,
    blockers: [...new Set([...blockers, ...expressionBlockers, ...g1Blockers])],
    views: viewRows,
  };
}