/** PRJ_1147_CALL: handoff.ts with this project as the default. */
if (!process.argv.includes("--project")) process.argv.splice(2, 0, "--project", "PRJ_1147_CALL");
await import("./handoff.ts");
