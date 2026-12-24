/** PRJ_1147_CALL: the general runner (run.ts) with this project's fixture as the default. */
if (!process.argv.includes("--fixture")) process.argv.push("--fixture", "fixtures/PRJ_1147_CALL/project.json");
await import("./run.ts");
