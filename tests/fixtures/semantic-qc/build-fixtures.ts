import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { calibrationCases, renderCase } from "./scene.ts";

const root = dirname(fileURLToPath(import.meta.url));
const imageDir = join(root, "images");
mkdirSync(imageDir, { recursive: true });

const records = calibrationCases().map((entry) => {
  const rendered = renderCase(entry);
  writeFileSync(join(imageDir, `${entry.id}.png`), rendered.reviewed);
  writeFileSync(join(imageDir, `${entry.id}-reference.png`), rendered.reference);
  return {
    id: entry.id,
    category: entry.category,
    item: entry.item,
    question: entry.question,
    image: `images/${entry.id}.png`,
    reference: `images/${entry.id}-reference.png`,
    expected: entry.expected,
    explanation: entry.explanation,
    ambiguous: entry.ambiguous,
    escalation: entry.escalation,
  };
});

writeFileSync(join(root, "ground-truth.json"), `${JSON.stringify({ cases: records }, null, 2)}\n`);
console.log(`wrote ${records.length} calibration cases`);
