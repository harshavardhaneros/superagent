import { describe, it } from "node:test";
import { expect } from "../helpers/expect.ts";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after } from "node:test";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { loadConfig } from "../../src/config.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { DESIGN_FREEZE_FILE, PRJ_1147_APPROVED_CHARACTER_DESIGN, prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";
import { assertPrj1147ReferenceViewIdentityReference, prj1147Stage1DesignApproved } from "../../src/qc/prj-1147-reference-view-validation.ts";
import { buildTargetedRepairPrompt } from "../../src/qc/repair-prompt.ts";
import { buildImageChecklist } from "../../src/qc/checklist-v2.ts";
import { qcApprovedReferences } from "../../src/qc/tll-canonical-design.ts";
import { planPrj1147Stage2EvidenceRepair, stage2RepairReferenceAttachments } from "../../src/qc/prj-1147-stage2-evidence-repair.ts";
import { verdictFrom, workflowStateFrom } from "../../src/qc/review.ts";
import { QcPacketIdentityError } from "../../src/qc/qc-packet-identity-validation.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const config = loadConfig();
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));

/**
 * The design freeze is data now: identity QC applies when the project folder has design-freeze.json, which the
 * design stage writes. The legacy PRJ_1147_CALL output tree predates that file (its freeze is recorded in
 * STAGE_01_CHARACTER_DESIGN_FREEZE.md). These tests read that tree through a private overlay: every entry is a
 * link to the real folder, plus a design-freeze.json holding the Stage 1 freeze. The real folder is not written.
 */
function legacyTreeWithFreeze(): FileAssetStore {
  const source = resolve(config.outputRoot, project.projectId);
  const root = mkdtempSync(join(tmpdir(), "prj1147-freeze-"));
  const projectDir = join(root, project.projectId);
  mkdirSync(projectDir);
  for (const name of readdirSync(source)) {
    if (name !== DESIGN_FREEZE_FILE) symlinkSync(join(source, name), join(projectDir, name));
  }
  writeFileSync(join(projectDir, DESIGN_FREEZE_FILE), JSON.stringify({ source: "STAGE_01_CHARACTER_DESIGN_FREEZE.md", designs: PRJ_1147_APPROVED_CHARACTER_DESIGN }, null, 2));
  return new FileAssetStore(root);
}

// Without the local PRJ_1147_CALL run every test below is skipped, so an empty store stands in.
const store = needsLocalData("outputs/PRJ_1147_CALL").skip ? new FileAssetStore(mkdtempSync(join(tmpdir(), "prj1147-freeze-"))) : legacyTreeWithFreeze();
after(() => rmSync(store.root, { recursive: true, force: true }));

describe("PRJ_1147 Stage 2 reference view QC", needsLocalData("outputs/PRJ_1147_CALL"), () => {
  it("freeze mapping exists for all eight characters", () => {
    for (const character of project.characters) {
      expect(prj1147ApprovedDesignAssetId(character.code)).toBeTruthy();
    }
  });

  it("MEERA freeze design is ast_2e116728 not sheet metadata parent ast_3932818a", () => {
    const freeze = prj1147ApprovedDesignAssetId("MEERA");
    expect(freeze).toBe("ast_2e116728-6d11-494b-ad8d-652fb4419b1a");
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.deliverableType === "character_reference_sheet" && a.view === "profile");
    expect(sheet?.parentAssetId).toContain("ast_3932818a");
    expect(sheet?.parentAssetId).not.toBe(freeze);
  });

  it("canonical packet attaches frozen Stage 1 design image for MEERA profile", () => {
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.deliverableType === "character_reference_sheet" && a.view === "profile");
    expect(sheet).toBeTruthy();
    const built = getQcPacketForAsset({ store, project, asset: sheet!, semanticReviewerMode: "claude_code_opus" });
    expect(built.images.some((img) => img.assetId === prj1147ApprovedDesignAssetId("MEERA"))).toBe(true);
  });

  it("rejects wrong character design reference when canonical mode is off", () => {
    const prev = process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY;
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "0";
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.deliverableType === "character_reference_sheet" && a.view === "profile");
    expect(() => getQcPacketForAsset({ store, project, asset: sheet! })).toThrow(QcPacketIdentityError);
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = prev;
  });

  it("Stage 1 frozen designs are approved for identity anchor", () => {
    const freeze = prj1147ApprovedDesignAssetId("MEERA")!;
    expect(prj1147Stage1DesignApproved(store, project, freeze)).toBe(true);
  });

  it("orientation FAIL with identity not_visible yields overall fail and needs_person workflow", () => {
    const answers = [
      { mustPass: true, answer: "fail" as const, confidence: 0.9 },
      { mustPass: true, answer: "not_visible" as const, confidence: 0.4 },
    ];
    expect(verdictFrom(answers)).toBe("fail");
    expect(workflowStateFrom(answers)).toBe("needs_person");
  });

  it("three_quarter repair prompt does not use profile-only wording", () => {
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "DOCTOR" && a.view === "three_quarter");
    expect(sheet).toBeTruthy();
    const references = qcApprovedReferences(store, project.projectId, sheet!, project);
    const checklist = buildImageChecklist({
      deliverableType: sheet!.deliverableType,
      project,
      entityCode: sheet!.entityCode,
      referenceView: sheet!.view,
      references,
    });
    const built = buildTargetedRepairPrompt({
      project,
      asset: sheet!,
      references,
      checklist,
      report: {
        assetId: sheet!.assetId,
        verdict: "fail",
        reviewer: "qc-reviewer",
        sawGenerationPrompt: false,
        createdAt: new Date().toISOString(),
        answers: [
          {
            item: "requested_view_match",
            answer: "fail",
            mustPass: true,
            evidence: "Head yaw only ~15°, near-frontal not three-quarter.",
          },
          { item: "character_identity", answer: "pass", mustPass: true, evidence: "Matches design." },
        ],
      },
    });
    expect(built.prompt).toMatch(/three-quarter|three quarter/i);
    expect(built.prompt).not.toMatch(/true profile/i);
  });

  it("profile orientation repair prompt cites QC failure and preserves identity", () => {
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "ANANYA" && a.view === "profile" && a.deliverableType === "character_reference_sheet");
    expect(sheet).toBeTruthy();
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
    const references = qcApprovedReferences(store, project.projectId, sheet!, project);
    const checklist = buildImageChecklist({
      deliverableType: sheet!.deliverableType,
      project,
      entityCode: sheet!.entityCode,
      referenceView: sheet!.view,
      references,
    });
    const built = buildTargetedRepairPrompt({
      project,
      asset: sheet!,
      references,
      checklist,
      report: {
        assetId: sheet!.assetId,
        verdict: "fail",
        reviewer: "qc-reviewer",
        sawGenerationPrompt: false,
        createdAt: new Date().toISOString(),
        answers: [
          {
            item: "requested_view_match",
            answer: "fail",
            mustPass: true,
            evidence: "Head reads three-quarter with substantial frontal facial plane, not profile.",
          },
          { item: "character_identity", answer: "pass", mustPass: true, evidence: "Matches design." },
        ],
      },
    });
    expect(built.prompt).toMatch(/genuine side profile|far eye must not/i);
    expect(built.prompt).toMatch(/Stage 1/i);
    expect(built.failedItemIds).toEqual(["requested_view_match"]);
  });

  it("evidence repair plan skips needs_person-only failures", () => {
    const live = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.view === "back" && a.deliverableType === "character_reference_sheet");
    const plan = planPrj1147Stage2EvidenceRepair({
      store,
      project,
      failure: {
        assetId: live!.assetId,
        verdict: "fail",
        answers: [
          { item: "requested_view_match", answer: "pass", evidence: "Back view ok." },
          { item: "character_identity", answer: "pass", evidence: "Tentative card only." },
        ],
      },
    });
    expect(plan.blockedReason).toMatch(/NEEDS_PERSON|definite/i);
  });

  it("stage2 repair attachments include design bytes and failed image bytes", () => {
    process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.view === "profile");
    const design = store.getAsset(project.projectId, prj1147ApprovedDesignAssetId("MEERA")!);
    const attachments = stage2RepairReferenceAttachments({
      store,
      projectId: project.projectId,
      design,
      failed: sheet!,
      characterName: "Meera",
    });
    expect(attachments).toHaveLength(2);
    expect(attachments[0]!.role).toBe("character_identity");
    expect(attachments[1]!.role).toBe("edit_base");
    expect(attachments[0]!.bytes.length).toBeGreaterThan(1000);
    expect(attachments[1]!.bytes.length).toBeGreaterThan(1000);
  });

  it("assertPrj1147ReferenceViewIdentityReference blocks wrong metadata design", () => {
    const sheet = store
      .listAssets(project.projectId)
      .find((a) => a.entityCode === "MEERA" && a.view === "profile");
    expect(() =>
      assertPrj1147ReferenceViewIdentityReference({
        store,
        project,
        asset: sheet!,
        attachedDesignAssetId: "ast_3932818a-4f08-42fd-84fd-36cfe730dba7",
      }),
    ).toThrow(/freeze requires/);
  });
});