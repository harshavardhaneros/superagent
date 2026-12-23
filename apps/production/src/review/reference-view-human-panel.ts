import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inspectMarkSideForReferenceView } from "../qc/mark-side-inspection.ts";
import type { ProjectFixture } from "../schemas.ts";
import type { FileAssetStore } from "../storage/fs-store.ts";
import { readEffectiveQcReport } from "../qc/authoritative-qc.ts";
import { readQcEvaluation } from "../qc/enforce.ts";
import { readSupplementalVisionHint } from "../qc/promote-supplemental.ts";
import { selectedDesign } from "../workflows/gates.ts";
import { aaravReferencePresentation, isAaravReferenceSheet } from "./aarav-reference-display.ts";

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export interface ReferenceHumanReviewBundle {
  projectId: string;
  parentDesignAssetId: string;
  supplementalSummaryPath: string;
  views: Array<{
    assetId: string;
    view: string;
    imageUrl: string;
    cropUrls: { screenLeft: string; screenRight: string } | null;
    authoritativeQc: string;
    placeholderQc: string;
    supplementalVerdict?: string;
    primaryStudioLabel: string;
    userFacingWorkflow: string;
    observation: string;
    failedMandatory: Array<{ item: string; answer: string; evidence: string }>;
    geminiMarkSide?: { answer: string; evidence: string };
    markInspection: ReturnType<typeof inspectMarkSideForReferenceView>;
  }>;
}

export function buildReferenceHumanReviewBundle(store: FileAssetStore, project: ProjectFixture): ReferenceHumanReviewBundle {
  const projectId = project.projectId;
  const design = selectedDesign(store, projectId, project.characters[0]!.code);
  const summaryPath = join(store.projectDir(projectId), "qc-vision-reference-gemini-3.1-pro-2026-12-15.json");
  const summary = existsSync(summaryPath)
    ? JSON.parse(readFileSync(summaryPath, "utf8")) as { results: Array<{ assetId: string; verdict?: string; mark_side?: { answer: string; evidence: string } }> }
    : { results: [] };
  const parentPassedMark = design ? readEffectiveQcReport(store.projectDir(projectId), design.assetId)?.report.answers.find((a) => a.item === "mark_side")?.answer === "pass" : false;
  const order = ["front", "three_quarter", "profile", "back"];
  const assets = store.listAssets(projectId).filter((a) => a.deliverableType === "character_reference_sheet" && a.lineage === "current");
  const views = assets
    .sort((a, b) => order.indexOf(a.view ?? "") - order.indexOf(b.view ?? ""))
    .map((asset) => {
      const sup = summary.results.find((r) => r.assetId === asset.assetId);
      const effective = readEffectiveQcReport(store.projectDir(projectId), asset.assetId);
      const placeholderPath = join(store.projectDir(projectId), "assets", asset.assetId, "qc.json");
      const placeholder = existsSync(placeholderPath) ? JSON.parse(readFileSync(placeholderPath, "utf8")) as { verdict: string } : { verdict: "missing" };
      const report = effective?.report;
      const failedMandatory = (report?.answers ?? []).filter((a) => a.mustPass && a.answer !== "pass");
      const rawPath = join(store.projectDir(projectId), "qc-vision-raw-reference-3.1-pro", `${asset.assetId}.json`);
      let geminiMark = sup?.mark_side;
      if (!geminiMark && existsSync(rawPath)) {
        try {
          const text = JSON.parse(readFileSync(rawPath, "utf8")).candidates[0].content.parts[0].text;
          const check = JSON.parse(text).checks.find((c: { item: string }) => c.item === "mark_side");
          if (check) geminiMark = { answer: check.answer, evidence: check.evidence };
        } catch {
          // optional
        }
      }
      const supplementalVision = readSupplementalVisionHint(store.projectDir(projectId), asset.assetId);
      const evaluation = readQcEvaluation(store.projectDir(projectId), asset.assetId);
      const presentation = isAaravReferenceSheet(projectId, asset)
        ? aaravReferencePresentation({ asset, report, evaluation, markVerification: null, supplementalVision })
        : undefined;
      const inspection = inspectMarkSideForReferenceView({
        assetId: asset.assetId,
        view: asset.view ?? "",
        targetBytes: store.readBytes(asset),
        parentDesignPassedMarkSide: parentPassedMark,
        reviewerAnswer: geminiMark?.answer as "pass" | "fail" | "not_visible" | undefined,
        reviewerEvidence: geminiMark?.evidence,
      });
      return {
        assetId: asset.assetId,
        view: asset.view ?? "",
        imageUrl: `/assets/${asset.assetId}/image.png`,
        cropUrls: {
          screenLeft: `/assets/${asset.assetId}/crops/screen-left.png`,
          screenRight: `/assets/${asset.assetId}/crops/screen-right.png`,
        },
        authoritativeQc: effective?.source ?? "none",
        placeholderQc: `placeholder verdict ${placeholder.verdict} (file preserved)`,
        supplementalVerdict: sup?.verdict,
        primaryStudioLabel: presentation?.studioDisplay.primaryTitle ?? `verdict ${placeholder.verdict}`,
        userFacingWorkflow: presentation?.userFacingWorkflow ?? asset.workflowState ?? "clear",
        observation: presentation?.observation ?? "",
        failedMandatory: failedMandatory.map((a) => ({ item: a.item, answer: a.answer, evidence: a.evidence })),
        geminiMarkSide: geminiMark,
        markInspection: inspection,
      };
    });
  return {
    projectId,
    parentDesignAssetId: design?.assetId ?? "",
    supplementalSummaryPath: summaryPath,
    views,
  };
}

export function renderReferenceHumanReviewPage(bundle: ReferenceHumanReviewBundle): string {
  const parentImg = bundle.parentDesignAssetId
    ? `<figure><img src="/assets/${escapeHtml(bundle.parentDesignAssetId)}/image.png" alt="Approved design"><figcaption>Approved parent design</figcaption></figure>`
    : "<p>No QC-pass approved design found.</p>";
  const sections = bundle.views.map((view) => {
    const crops = view.cropUrls
      ? `<details class="crop-detail"><summary>Optional eyebrow detail crops (not full-frame)</summary><div class="crops">
        <figure><img src="${escapeHtml(view.cropUrls.screenLeft)}" alt="screen-left crop"><figcaption>SCREEN-LEFT eyebrow crop</figcaption></figure>
        <figure><img src="${escapeHtml(view.cropUrls.screenRight)}" alt="screen-right crop"><figcaption>SCREEN-RIGHT eyebrow crop</figcaption></figure>
      </div></details>`
      : "";
    const failed = view.failedMandatory.length
      ? `<ul>${view.failedMandatory.map((f) => `<li><strong>${escapeHtml(f.item)}</strong>: ${escapeHtml(f.answer)} — ${escapeHtml(f.evidence)}</li>`).join("")}</ul>`
      : "<p>No failed mandatory items on authoritative QC.</p>";
    const gemini = view.geminiMarkSide
      ? `<p><strong>Gemini 3.1 Pro mark_side:</strong> ${escapeHtml(view.geminiMarkSide.answer)}. ${escapeHtml(view.geminiMarkSide.evidence)}</p>`
      : "<p>No Gemini mark_side row.</p>";
    const inspect = `<p><strong>Inspection note:</strong> ${escapeHtml(view.markInspection.evidenceForHuman)}</p>
      <p>Recommended machine follow-up: <code>${escapeHtml(view.markInspection.recommendedMachineAnswer)}</code>
      ${view.markInspection.reviewerContradiction ? ' <span class="warn">Contradictory reviewer evidence flagged.</span>' : ""}</p>`;
    return `<section class="view-panel">
      <h2>${escapeHtml(view.view.replaceAll("_", " "))} <code>${escapeHtml(view.assetId)}</code></h2>
      <p class="primary-label"><strong>${escapeHtml(view.primaryStudioLabel)}</strong> · Review state: ${escapeHtml(view.userFacingWorkflow)}</p>
      <p class="observation">${escapeHtml(view.observation)}</p>
      <p>Authoritative QC source: ${escapeHtml(view.authoritativeQc)}. ${escapeHtml(view.placeholderQc)}. Supplemental verdict: ${escapeHtml(view.supplementalVerdict ?? "n/a")}.</p>
      <figure class="ref-full"><img src="${escapeHtml(view.imageUrl)}" alt="${escapeHtml(view.view)}"><figcaption>Reference view (full image)</figcaption></figure>
      ${crops}
      ${gemini}
      ${inspect}
      <h3>Failed mandatory (authoritative)</h3>
      ${failed}
      <p class="hint">Human decision required for unresolved scar or policy rows. This page does not record approvals.</p>
    </section>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Aarav reference QC — human review</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 1.5rem; max-width: 1200px; }
    img { max-width: min(100%, 480px); height: auto; border: 1px solid #ccc; object-fit: contain; }
    .ref-full img { max-width: min(100%, 560px); }
    .crop-detail .crops img { max-width: 200px; }
    .crops { display: flex; gap: 1rem; flex-wrap: wrap; }
    .view-panel { border-top: 2px solid #333; margin-top: 2rem; padding-top: 1rem; }
    .warn { color: #a40; font-weight: 600; }
    .hint { color: #444; font-style: italic; }
  </style>
</head>
<body>
  <h1>Aarav reference views — human inspection panel</h1>
  <p>Compare views to the approved design and eyebrow crops before Studio approval. Historical <code>qc.json</code> placeholders are unchanged on disk.</p>
  ${parentImg}
  ${sections}
  <p><a href="/aarav">Back to Studio review</a></p>
</body>
</html>`;
}