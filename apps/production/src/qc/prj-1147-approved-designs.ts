import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
/**
 * Stage 1–frozen approved character designs for PRJ_1147_CALL reference-view identity QC.
 * Source: STAGE_01_CHARACTER_DESIGN_FREEZE.md (Opus stage batch a7acfd35).
 */
export const PRJ_1147_APPROVED_CHARACTER_DESIGN: Record<string, string> = {
  ANANYA: "ast_8865dbf6-19a0-4aa0-9581-750bd113640d",
  ANANYA_YOUNG: "ast_3ec77bd2-8156-42a2-900c-57dc39ba75ef",
  DOCTOR: "ast_852dbac3-ffce-47a0-906a-a55d17ebb333",
  MEERA: "ast_2e116728-6d11-494b-ad8d-652fb4419b1a",
  ROHAN: "ast_3467a8c8-d163-4068-92a2-515675225457",
  VIKRAM: "ast_4c127e57-5643-4a50-9a72-4f7cc57625ac",
  YOUNG_RAHUL: "ast_d5db54f8-2246-4d08-95c9-05f2447a5945",
  VOICE: "ast_4c244b9d-762b-43c6-b302-45921e8cf3dd",
};

export function prj1147ApprovedDesignAssetId(entityCode: string): string | undefined {
  return PRJ_1147_APPROVED_CHARACTER_DESIGN[entityCode];
}
/**
 * Design freeze as data, not code: `<projectDir>/design-freeze.json` maps character code → approved
 * character_design asset id. Written after the design stage passes QC. The constant above is only a
 * fallback for the legacy output tree where those exact assets exist, so a fresh run is never
 * blocked by ids from an older run.
 */
export const DESIGN_FREEZE_FILE = "design-freeze.json";

export function readDesignFreeze(projectDir: string): Record<string, string> | undefined {
  const path = join(projectDir, DESIGN_FREEZE_FILE);
  if (!existsSync(path)) return undefined;
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { designs?: Record<string, string> };
  return parsed.designs ?? {};
}

export function frozenDesignAssetId(entityCode: string, projectDir?: string): string | undefined {
  if (projectDir) {
    const freeze = readDesignFreeze(projectDir);
    if (freeze) return freeze[entityCode];
    const legacy = PRJ_1147_APPROVED_CHARACTER_DESIGN[entityCode];
    return legacy && existsSync(join(projectDir, "assets", legacy)) ? legacy : undefined;
  }
  return PRJ_1147_APPROVED_CHARACTER_DESIGN[entityCode];
}
