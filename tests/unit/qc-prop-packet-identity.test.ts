import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { expect } from "../helpers/expect.ts";
import { getQcPacketForAsset } from "../../apps/production/src/qc/get-qc-packet-for-asset.ts";
import { assertPacketIdentityMatchesAsset, QcPacketIdentityError } from "../../apps/production/src/qc/qc-packet-identity-validation.ts";
import { buildImageChecklist } from "../../apps/production/src/qc/checklist-v2.ts";
import { assertSemanticFailExplanations, SemanticAnswerValidationError } from "../../apps/production/src/qc/semantic-answer-validation.ts";
import { projectFixtureSchema } from "../../apps/production/src/schemas.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

const project = projectFixtureSchema.parse(
  JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")),
);
const store = new FileAssetStore("outputs");

function propAsset(code: string) {
  const asset = store.listAssets(project.projectId).find((a) => a.entityCode === code && a.lineage === "current");
  if (!asset) throw new Error(`missing asset ${code}`);
  return asset;
}

describe("PRJ_1147 prop packet identity", needsLocalData("outputs/PRJ_1147_CALL"), () => {
  it("cassette player packet expects cassette player not laptop", () => {
    const packet = getQcPacketForAsset({ store, project, asset: propAsset("PROP_OLD_CASSETTE_PLAYER") });
    const row = packet.checklist.find((c) => c.item === "prop_object_design");
    expect(row?.checkable).toBe(true);
    expect(row?.expected.toLowerCase()).toContain("cassette");
    expect(row?.expected.toLowerCase()).not.toContain("laptop");
  });

  it("hospital bed and phone packets use correct prop codes", () => {
    for (const code of ["PROP_HOSPITAL_BED", "PROP_ANANYA_PHONE", "PROP_KITCHEN_CUPBOARD"]) {
      const packet = getQcPacketForAsset({ store, project, asset: propAsset(code) });
      expect((packet.worldBibleQc.prop as { code: string }).code).toBe(code);
      const row = packet.checklist.find((c) => c.item === "prop_object_design");
      expect(row?.source).toContain(code);
      expect(row?.expected?.toLowerCase() ?? "").not.toContain("laptop");
    }
  });

  it("laptop prop still expects laptop", () => {
    const packet = getQcPacketForAsset({ store, project, asset: propAsset("PROP_ANANYA_LAPTOP") });
    const row = packet.checklist.find((c) => c.item === "prop_object_design");
    expect(row?.expected.toLowerCase()).toContain("laptop");
  });

  it("rejects packet when checklist source disagrees with asset entity", () => {
    const asset = propAsset("PROP_OLD_CASSETTE_PLAYER");
    const checklist = buildImageChecklist({
      deliverableType: asset.deliverableType,
      project,
      entityCode: asset.entityCode,
      references: [],
    }).map((row) =>
      row.item === "prop_object_design"
        ? { ...row, source: "prop PROP_ANANYA_LAPTOP", expected: "Ananya's Laptop: laptop computer" }
        : row,
    );
    expect(() =>
      assertPacketIdentityMatchesAsset({
        asset,
        checklist,
        worldBibleQc: getQcPacketForAsset({ store, project, asset }).worldBibleQc,
      }),
    ).toThrow(QcPacketIdentityError);
  });
});

describe("costume QC explanations", () => {
  it("rejects generic fail without evidence", () => {
    const checklist = buildImageChecklist({
      deliverableType: "costume_reference",
      project,
      entityCode: "ANANYA_LOOK_01",
      references: [],
    });
    expect(() =>
      assertSemanticFailExplanations(
        [{ item: "costume_fabric_colour_garments", answer: "fail", evidence: "mismatch" }],
        checklist,
      ),
    ).toThrow(SemanticAnswerValidationError);
  });
});