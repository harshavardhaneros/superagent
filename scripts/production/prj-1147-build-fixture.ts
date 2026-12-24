/** PRJ_1147_CALL: rebuild its fixture with the general builder (Rishi's rev57 hand-off). */
import { buildFixture } from "./build-fixture.ts";

const result = buildFixture({ projectId: "PRJ_1147_CALL", handoffPath: "PRJ_1147_CALL-world-handoff-rev57.json" });
if (!result.ok) {
  console.error(result.errors.join("\n"));
  process.exit(1);
}
console.log(JSON.stringify(result.summary));
