import { mkdirSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { ledgerPolicy, loadConfig } from "../config.ts";
import { g2Allowance, openCallBook } from "../cost/ledger.ts";
import { loadPricingCatalog, quoteImageCall } from "../cost/pricing.ts";
import { parseUsd } from "../money.ts";
import { generationRows, projectReport, stepReport, toCsv } from "../cost/report.ts";
import { MockNanoBanana, NanoBananaClient } from "../providers/nano-banana.ts";
import { projectFixtureSchema } from "../schemas.ts";
import { FileAssetStore } from "../storage/fs-store.ts";
import { recordReviewDecision } from "../review/decisions.ts";
import { PaidExecutionAuthRegistry } from "../review/paid-execution-auth.ts";
import { startReviewServer } from "../review/server.ts";
import { evaluateStoredExpressions } from "../qc/evaluate.ts";
import { writeDeliverableInventory } from "../look/registry.ts";
import { advancePipeline } from "../workflows/advance.ts";
import { runKeyframeFrames, runLocationDesigns, runPropReferences, runSceneKeys, runStoryboardFrames } from "../workflows/deliverables.ts";
import { createWorkflowIndependentReviewer } from "../qc/workflow-independent-reviewer.ts";
import { createWorkflowVisionReviewer } from "../qc/workflow-vision-reviewer.ts";
import { createClaudeOpusWorkflowReviewer } from "../qc/claude-opus-workflow-reviewer.ts";
import { resolveSemanticReviewerMode, semanticReviewerConfigurationId } from "../qc/semantic-reviewer-config.ts";
import { prepareElementSources, routeDeliverable, runCharacterDesign, runCharacterRevision, runCostumeReference, runExpressions, runReferenceSheet, runRepairLadderForSlot } from "../workflows/run.ts";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function has(name: string): boolean {
  return process.argv.includes(name);
}

function fixture() {
  const path = arg("--fixture") ?? "fixtures/first-light-demo/project.json";
  return projectFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

async function main() {
  const command = process.argv[2];
  const config = loadConfig();
  const store = new FileAssetStore(config.outputRoot);
  if (command === "validate-bible") {
    const project = fixture();
    const { validateWorldBible } = await import("../look/world-bible.ts");
    const { buildImageChecklist } = await import("../qc/checklist-v2.ts");
    const issues = validateWorldBible(project);
    const sampleChecklist = buildImageChecklist({
      deliverableType: "character_design",
      project,
      entityCode: project.characters[0]?.code,
      references: [],
    });
    console.log(JSON.stringify({
      projectId: project.projectId,
      valid: issues.length === 0,
      issues,
      checklistSample: { deliverableType: "character_design", itemCount: sampleChecklist.length, items: sampleChecklist.map((i) => ({ item: i.item, checkable: i.checkable, mustPass: i.mustPass, source: i.source })) },
    }, null, 2));
    if (issues.length) process.exitCode = 1;
    return;
  }
  if (command === "doctor") {
    console.log(JSON.stringify({
      model: config.model,
      authMode: config.authMode,
      apiKeyPresent: Boolean(config.apiKey),
      allowPaid: config.allowPaid,
      maxCalls: config.maxCalls,
      imageSize: config.imageSize,
      liveCalls: "blocked until --confirm-paid and NANO_BANANA_ALLOW_PAID=true",
      accountVerified: false,
      projectBudgetUsd: config.projectBudgetUsd,
      pricing: "data/pricing/gemini-image.json",
      ledger: "local JSON provider_calls.json, not PostgreSQL",
    }, null, 2));
    return;
  }
  if (command === "costs" || command === "usage" || command === "budget" || command === "reconcile") {
    const projectId = arg("--project") ?? "FIRST_LIGHT_DEMO";
    const catalog = loadPricingCatalog();
    const book = openCallBook(config.outputRoot, projectId, ledgerPolicy(config, projectId));
    if (command === "reconcile") {
      const callId = arg("--call");
      const state = arg("--state");
      const note = arg("--note");
      if (!callId || !state || !note) throw new Error("reconcile requires --call, --state, and --note.");
      const finalUsd = arg("--final-usd");
      if (finalUsd && !has("--invoice")) throw new Error("Pass --invoice with --final-usd. That records an invoice-confirmed amount. Token math stays usage_calculated and is not an invoice.");
      const updated = await book.reconcile(callId, { state: state as "succeeded", note, finalUsd, costStatus: finalUsd ? "invoice_confirmed" : undefined });
      console.log(JSON.stringify({ id: updated.id, state: updated.state, finalCostUsd: updated.finalCostUsd, costStatus: updated.costStatus, audit: updated.audit }, null, 2));
      return;
    }
    const summary = projectReport(book, projectId, inrFromEnv());
    const steps = stepReport(book, projectId);
    const quote = quoteImageCall({ catalog, modelId: config.model, imageSize: config.imageSize, referenceImageCount: 0 });
    const g2Check = g2Allowance(book.list(), quote, parseUsd(summary.remainingUsd), { modelId: config.model, resolution: config.imageSize });
    if (command === "budget") {
      console.log(JSON.stringify({ ...summary, g2: g2Check, mock: false }, null, 2));
      return;
    }
    const rows = generationRows(book, projectId, { workflowStep: arg("--step"), modelId: arg("--model"), resolution: arg("--resolution"), state: arg("--state") });
    const payload = command === "usage" || has("--details") ? { summary, steps, generations: rows, labelled: "Ledger records only. Token fields are actual only when tokenAvailability is actual." } : { summary, steps };
    const format = arg("--export");
    if (format === "csv") {
      const csv = toCsv((has("--by-step") ? steps : rows) as Array<Record<string, unknown>>);
      const out = arg("--out");
      if (out) writeFileSync(out, csv);
      console.log(csv);
      return;
    }
    if (format === "json") {
      const body = JSON.stringify(has("--by-step") ? steps : payload, null, 2);
      const out = arg("--out");
      if (out) {
        mkdirSync(config.outputRoot, { recursive: true });
        writeFileSync(out, body);
      }
      console.log(body);
      return;
    }
    if (has("--by-step")) console.log(JSON.stringify(steps, null, 2));
    else console.log(JSON.stringify({ ...payload, g2: g2Check }, null, 2));
    return;
  }
  if (command === "qc") {
    const project = fixture();
    const assetIds = process.argv.filter((_, index, all) => all[index - 1] === "--asset");
    const referenceIds = process.argv.filter((_, index, all) => all[index - 1] === "--reference");
    if (!assetIds.length) throw new Error("Pass one --asset for each stored image. This command does not generate or approve.");
    const evaluations = await evaluateStoredExpressions(store, project.projectId, assetIds, referenceIds);
    console.log(JSON.stringify({
      mode: "evaluation",
      semanticModel: evaluations[0]?.semanticModel ?? null,
      semanticAvailable: evaluations[0]?.semanticAvailable ?? false,
      paidCalls: 0,
      approvalChanged: false,
      evaluations: evaluations.map((item) => ({
        assetId: item.assetId,
        verdict: item.verdict,
        recommendation: item.recommendation,
        approvalState: item.approvalState,
        semanticAvailable: item.semanticAvailable,
        repairPlan: item.repairPlan,
        answers: item.report.answers.map((answer) => ({ item: answer.item, answer: answer.answer, confidence: answer.confidence, evidence: answer.evidence, source: answer.source })),
      })),
    }, null, 2));
    return;
  }
  if (command === "route") {
    const deliverable = arg("--deliverable");
    if (!deliverable) throw new Error("Pass --deliverable.");
    console.log(JSON.stringify(routeDeliverable(deliverable), null, 2));
    return;
  }
  const live = has("--live");
  if (live && (command === "character" || command === "reference-sheet" || command === "expressions" || command === "costume")) {
    const projectId = arg("--ledger-project") ?? fixture().projectId;
    const book = openCallBook(config.outputRoot, projectId, ledgerPolicy(config, projectId));
    const recovered = await book.quarantineUnresolved();
    if (recovered.length) console.error(`Recovered ${recovered.length} unresolved call(s) to needs_reconcile. Reserved amounts were kept and nothing was resubmitted.`);
  }
  const provider = live
    ? new NanoBananaClient({
        modelId: config.model,
        apiKey: config.apiKey ?? "",
        apiBase: config.apiBase,
        apiVersion: config.apiVersion,
        timeoutMs: config.timeoutMs,
        allowPaid: config.allowPaid,
        confirmPaid: has("--confirm-paid"),
        estimateUsd: config.estimateUsd,
        imageSize: config.imageSize,
      })
    : new MockNanoBanana(config.model);
  const catalog = loadPricingCatalog();
  const depsFor = async (projectId: string) => {
    const ledgerProject = arg("--ledger-project") ?? projectId;
    const ledger = live ? openCallBook(config.outputRoot, ledgerProject, ledgerPolicy(config, ledgerProject)) : undefined;
    if (ledger) {
      const recovered = await ledger.quarantineUnresolved();
      if (recovered.length) console.error(`Recovered ${recovered.length} unresolved call(s) to needs_reconcile. Reserved amounts were kept and nothing was resubmitted.`);
    }
    const semanticMode = resolveSemanticReviewerMode(config, { live, confirmPaid: has("--confirm-paid") });
    const configurationId = semanticReviewerConfigurationId(semanticMode, config.visionModel);
    return {
      store,
      provider,
      imageSize: config.imageSize,
      maxPaidCalls: config.maxCalls,
      catalog,
      ledger,
      semanticReviewer: semanticMode === "paid_agent"
        ? createWorkflowVisionReviewer(store, projectId, {
          apiKey: config.apiKey,
          apiBase: config.apiBase,
          authorized: true,
          visionModel: config.visionModel,
          ledger,
        })
        : semanticMode === "local_qwen"
          ? createWorkflowIndependentReviewer(store, projectId)
          : semanticMode === "claude_code_opus"
            ? createClaudeOpusWorkflowReviewer(store)
            : undefined,
      semanticReviewerConfigurationId: configurationId,
      semanticReviewerMode: semanticMode === "paid_agent"
        ? "paid_gemini" as const
        : semanticMode === "local_qwen"
          ? "local_cpu" as const
          : semanticMode === "claude_code_opus"
            ? "claude_code_opus" as const
            : "defer_to_agent" as const,
      semanticReviewerModel: semanticMode === "paid_agent"
        ? config.visionModel
        : semanticMode === "local_qwen"
          ? "Qwen3-VL-8B-Instruct-CPU"
          : semanticMode === "claude_code_opus"
            ? (process.env.EROS_CLAUDE_QC_MODEL ?? "claude-opus-5-5")
            : undefined,
    };
  };
  if (command === "character") {
    const project = fixture();
    const result = await runCharacterDesign({ project, characterCode: arg("--character") ?? "MIRA", framing: arg("--framing") ?? "face", candidateCount: Number(arg("--candidates") ?? 3) }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, concepts: result.assets.map((asset) => ({ assetId: asset.assetId, designOptionId: asset.designOptionId, qc: asset.qcStatus, approval: asset.approval.state })), recommendation: result.comparison, gallery: store.writeGallery(fixture().projectId) }, null, 2));
    return;
  }
  if (command === "review") {
    if (live && !has("--confirm-paid")) throw new Error("Live review needs --confirm-paid so an approval can start the next images.");
    const project = fixture();
    const paidCapable = live && has("--confirm-paid");
    const paidAuth = paidCapable ? new PaidExecutionAuthRegistry((id) => store.projectDir(id)) : undefined;
    const started = await startReviewServer({
      store,
      projectId: project.projectId,
      project,
      port: Number(arg("--port") ?? 4173),
      live,
      paidExecutionCapable: paidCapable,
      paidAuth,
      onApproved: live
        ? async (asset, approvedProject) => advancePipeline(await depsFor(approvedProject.projectId), approvedProject, asset.entityCode)
        : undefined,
      onStageAction: live
        ? async ({ characterCode, project }) => advancePipeline(await depsFor(project.projectId), project, characterCode, { autoStartExpressions: true })
        : undefined,
      onRepairLadder: live
        ? async ({ project, characterCode, view }) => {
            const result = await runRepairLadderForSlot(await depsFor(project.projectId), project, characterCode, view, { authorizeRepair: true });
            return { status: result.status, message: result.message };
          }
        : undefined,
    });
    console.log(JSON.stringify({ review: started.url, studio: live, live, ledgerProject: arg("--ledger-project") ?? project.projectId }, null, 2));
    await new Promise(() => {});
  }
  if (command === "approve") {
    const project = fixture();
    const assetId = arg("--asset");
    const reviewer = arg("--reviewer");
    if (!assetId || !reviewer) throw new Error("Pass --asset and --reviewer. The visual review page is npm run eros -- review.");
    const result = recordReviewDecision(store, { projectId: project.projectId, assetId, decision: "approve", reviewer, note: arg("--note") });
    const advance = await advancePipeline(await depsFor(project.projectId), project, result.asset.entityCode);
    console.log(JSON.stringify({ approval: result.asset.approval, auditId: result.audit.id, advance, visualReview: "npm run eros -- review" }, null, 2));
    return;
  }
  if (command === "revise") {
    const assetId = arg("--asset");
    const note = arg("--note");
    if (!assetId || !note) throw new Error("revise requires --asset and --note.");
    const project = fixture();
    const result = await runCharacterRevision({ project, characterCode: arg("--character") ?? "MIRA", parentAssetId: assetId, note }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, selected: result.selected?.assetId, qc: result.selected?.qcStatus }, null, 2));
    return;
  }
  if (command === "reference-sheet") {
    const assetId = arg("--asset");
    if (!assetId) throw new Error("Pass --asset for the approved identity image.");
    const project = fixture();
    const result = await runReferenceSheet({ project, characterCode: arg("--character") ?? "MIRA", identityAssetId: assetId }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, selected: result.selected?.assetId, qc: result.selected?.qcStatus }, null, 2));
    return;
  }
  if (command === "expressions") {
    const project = fixture();
    const result = await runExpressions({ project, characterCode: arg("--character") ?? "MIRA" }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, expression: asset.view, qc: asset.qcStatus })) }, null, 2));
    return;
  }
  if (command === "costume") {
    const project = fixture();
    const result = await runCostumeReference({ project, characterCode: arg("--character") ?? "MIRA", costumeCode: arg("--costume") ?? "MIRA_DAY_01" }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, selected: result.selected?.assetId, qc: result.selected?.qcStatus }, null, 2));
    return;
  }
  if (command === "props") {
    const project = fixture();
    const result = await runPropReferences({ project, propCode: arg("--prop") }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, prop: asset.entityCode, qc: asset.qcStatus, approval: asset.approval.state })) }, null, 2));
    return;
  }
  if (command === "locations") {
    const project = fixture();
    const result = await runLocationDesigns({ project, locationCode: arg("--location") }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, location: asset.entityCode, qc: asset.qcStatus, approval: asset.approval.state })) }, null, 2));
    return;
  }
  if (command === "scene-keys") {
    const project = fixture();
    const result = await runSceneKeys({ project, sceneCode: arg("--scene") }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, scene: asset.entityCode, qc: asset.qcStatus, approval: asset.approval.state })) }, null, 2));
    return;
  }
  if (command === "storyboard") {
    const project = fixture();
    const result = await runStoryboardFrames({ project, shotCode: arg("--shot") }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, shot: asset.entityCode, qc: asset.qcStatus, approval: asset.approval.state, sources: asset.referenceAssetIds })) }, null, 2));
    return;
  }
  if (command === "keyframes") {
    const project = fixture();
    const result = await runKeyframeFrames({ project, shotCode: arg("--shot") }, await depsFor(project.projectId));
    console.log(JSON.stringify({ status: result.status, message: result.message, assets: result.assets.map((asset) => ({ assetId: asset.assetId, shot: asset.entityCode, position: asset.view, type: asset.deliverableType, qc: asset.qcStatus, approval: asset.approval.state })) }, null, 2));
    return;
  }
  if (command === "elements") {
    const project = fixture();
    const pack = prepareElementSources(store, project, arg("--character") ?? "MIRA", arg("--costume") ?? "MIRA_DAY_01");
    console.log(JSON.stringify(pack, null, 2));
    return;
  }
  if (command === "status") {
    const project = fixture();
    const book = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
    const inventory = writeDeliverableInventory(store, project.projectId);
    console.log(JSON.stringify({ assets: store.listAssets(project.projectId), inventory: inventory.rows, costs: projectReport(book, project.projectId, inrFromEnv()) }, null, 2));
    return;
  }
  console.log(`Usage:
  npm run eros -- doctor
  npm run eros -- character --character MIRA --candidates 3
  npm run eros -- review
  npm run eros -- approve --asset ast_... --reviewer "name"
  npm run eros -- revise --asset ast_... --note "Keep the same person. Only soften the light."
  npm run eros -- reference-sheet --asset ast_...
  npm run eros -- expressions --character MIRA
  npm run eros -- qc --asset ast_... --reference ast_...
  npm run eros -- costume --character MIRA --costume MIRA_DAY_01
  npm run eros -- props
  npm run eros -- locations
  npm run eros -- scene-keys
  npm run eros -- storyboard
  npm run eros -- keyframes
  npm run eros -- elements --character MIRA --costume MIRA_DAY_01
  npm run eros -- status
  npm run eros -- costs --project FIRST_LIGHT_DEMO
  npm run eros -- costs --project FIRST_LIGHT_DEMO --by-step
  npm run eros -- costs --project FIRST_LIGHT_DEMO --details
  npm run eros -- costs --project FIRST_LIGHT_DEMO --export csv
  npm run eros -- costs --project FIRST_LIGHT_DEMO --export json
  npm run eros -- usage --project FIRST_LIGHT_DEMO
  npm run eros -- budget --project FIRST_LIGHT_DEMO
  npm run eros -- reconcile --project FIRST_LIGHT_DEMO --call <id> --state succeeded --final-usd 0.03360000 --note "invoice checked"
  npm run eros -- character --live --confirm-paid   # paid; requires NANO_BANANA_ALLOW_PAID=true`);
}

function inrFromEnv(): { rate: string; source: string; asOf: string } | undefined {
  const rate = process.env.EROS_USD_INR_RATE;
  const source = process.env.EROS_USD_INR_SOURCE;
  const asOf = process.env.EROS_USD_INR_AS_OF;
  if (!rate || !source || !asOf) return undefined;
  return { rate, source, asOf };
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
