import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { erosPaths } from "../paths.ts";
import type { ImageQcTaskType } from "./task-qc-registry.ts";

/**
 * Task-scoped reviewer rules delivered inside every QC packet.
 *
 * The qc-judgement skill is the source of truth, but a reviewer agent may never
 * load a skill. The server therefore sends the common rules plus ONLY the rule
 * file for this packet's task type, so the reviewer never sees another
 * task's checklist.
 */
export interface ReviewRules {
  task_type: ImageQcTaskType;
  source: string[];
  common: string;
  task: string;
}

function skillDir(): string {
  return join(erosPaths().pluginDir, "skills", "qc-judgement");
}

function stripFrontmatter(text: string): string {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
}

const cache = new Map<ImageQcTaskType, ReviewRules>();

export function reviewRulesForTask(taskType: ImageQcTaskType): ReviewRules {
  const hit = cache.get(taskType);
  if (hit) return hit;
  const dir = skillDir();
  const commonPath = join(dir, "SKILL.md");
  const taskPath = join(dir, "references", "tasks", `${taskType}.md`);
  if (!existsSync(taskPath)) {
    throw new Error(`No qc-judgement rule file for task type ${taskType} (${taskPath}).`);
  }
  const rules: ReviewRules = {
    task_type: taskType,
    source: [commonPath, taskPath],
    common: stripFrontmatter(readFileSync(commonPath, "utf8")),
    task: readFileSync(taskPath, "utf8").trim(),
  };
  cache.set(taskType, rules);
  return rules;
}

/**
 * Bump when the server's verdict logic changes (note-only rows, overrules, advisory measurements), so a re-QC
 * under new logic is a new packet with its own append-only review record.
 */
export const QC_LOGIC_VERSION = "2026-12-23.storyboard-v1";

let rulesFingerprintCache: string | undefined;
/** Hash of every qc-judgement rule file plus the verdict-logic version. Part of every packet id. */
export function qcRulesFingerprint(): string {
  if (rulesFingerprintCache) return rulesFingerprintCache;
  const dir = skillDir();
  const hash = createHash("sha256").update(QC_LOGIC_VERSION);
  const common = join(dir, "SKILL.md");
  if (existsSync(common)) hash.update(readFileSync(common));
  const tasks = join(dir, "references", "tasks");
  if (existsSync(tasks)) for (const name of readdirSync(tasks).sort()) hash.update(name).update(readFileSync(join(tasks, name)));
  rulesFingerprintCache = hash.digest("hex").slice(0, 16);
  return rulesFingerprintCache;
}
