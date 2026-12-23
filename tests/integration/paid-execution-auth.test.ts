import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PAID_CONFIRM_PHRASES, PaidExecutionAuthRegistry } from "../../src/review/paid-execution-auth.ts";
import { startReviewServer } from "../../src/review/server.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { readFileSync } from "node:fs";

const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));

test("POST /api/repair-ladder without grant returns 403 and does not run repair", async () => {
  let repairCalls = 0;
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "paid-auth-")));
  const paidAuth = new PaidExecutionAuthRegistry((id) => store.projectDir(id));
  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    paidExecutionCapable: true,
    paidAuth,
    onRepairLadder: async () => {
      repairCalls += 1;
      return { status: "completed", message: "should not run" };
    },
  });
  try {
    const response = await fetch(new URL("/api/repair-ladder", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
        reviewer: "alice",
        operatorAck: true,
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(repairCalls, 0);
  } finally {
    started.server.close();
  }
});

test("authorized repair grant allows one run; reuse returns 403", async () => {
  let repairCalls = 0;
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "paid-auth-")));
  const paidAuth = new PaidExecutionAuthRegistry((id) => store.projectDir(id));
  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    paidExecutionCapable: true,
    paidAuth,
    onRepairLadder: async () => {
      repairCalls += 1;
      return { status: "completed", message: "mock repair" };
    },
  });
  try {
    const auth = await fetch(new URL("/api/paid-execution/authorize", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        reviewer: "alice",
        scope: "repair",
        confirmPhrase: PAID_CONFIRM_PHRASES.repair,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
      }),
    });
    assert.equal(auth.status, 200);
    const { grantId } = (await auth.json()) as { grantId: string };
    const run = await fetch(new URL("/api/repair-ladder", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
        reviewer: "alice",
        grantId,
        operatorAck: true,
      }),
    });
    assert.equal(run.status, 200);
    assert.equal(repairCalls, 1);
    const replay = await fetch(new URL("/api/repair-ladder", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
        reviewer: "alice",
        grantId,
        operatorAck: true,
      }),
    });
    assert.equal(replay.status, 403);
    assert.equal(repairCalls, 1);
  } finally {
    started.server.close();
  }
});

test("POST /api/advance without grant on paid-capable server returns 403", async () => {
  let advanced = 0;
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "paid-auth-")));
  const paidAuth = new PaidExecutionAuthRegistry((id) => store.projectDir(id));
  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    paidExecutionCapable: true,
    paidAuth,
    onApproved: async () => {
      advanced += 1;
      return { stage: "reference_sheet", message: "should not run", generated: [] };
    },
  });
  try {
    const response = await fetch(new URL("/api/advance", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: project.projectId, reviewer: "alice" }),
    });
    assert.equal(response.status, 403);
    assert.equal(advanced, 0);
  } finally {
    started.server.close();
  }
});

test("concurrent repair for same slot is refused while one is in flight", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "paid-auth-")));
  const paidAuth = new PaidExecutionAuthRegistry((id) => store.projectDir(id));
  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    paidExecutionCapable: true,
    paidAuth,
    onRepairLadder: async () => {
      await gate;
      return { status: "completed", message: "mock repair" };
    },
  });
  try {
    const authBody = {
      projectId: project.projectId,
      reviewer: "alice",
      scope: "repair" as const,
      confirmPhrase: PAID_CONFIRM_PHRASES.repair,
      characterCode: "CHAR_KAVYA",
      view: "three_quarter",
    };
    const firstAuth = await fetch(new URL("/api/paid-execution/authorize", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(authBody),
    });
    const secondAuth = await fetch(new URL("/api/paid-execution/authorize", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(authBody),
    });
    const { grantId: grant1 } = (await firstAuth.json()) as { grantId: string };
    const { grantId: grant2 } = (await secondAuth.json()) as { grantId: string };
    const run1 = fetch(new URL("/api/repair-ladder", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
        reviewer: "alice",
        grantId: grant1,
        operatorAck: true,
      }),
    });
    await new Promise((r) => setTimeout(r, 30));
    const run2 = await fetch(new URL("/api/repair-ladder", started.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        projectId: project.projectId,
        characterCode: "CHAR_KAVYA",
        view: "three_quarter",
        reviewer: "alice",
        grantId: grant2,
        operatorAck: true,
      }),
    });
    assert.equal(run2.status, 403);
    release();
    assert.equal((await run1).status, 200);
  } finally {
    started.server.close();
  }
});

test("GET repair preflight is dry-run only", async () => {
  const store = new FileAssetStore(mkdtempSync(join(tmpdir(), "paid-auth-")));
  const paidAuth = new PaidExecutionAuthRegistry((id) => store.projectDir(id));
  const started = await startReviewServer({
    store,
    projectId: project.projectId,
    project,
    port: 0,
    live: true,
    paidExecutionCapable: true,
    paidAuth,
    onRepairLadder: async () => {
      throw new Error("preflight must not invoke repair");
    },
  });
  try {
    const url = new URL("/api/repair-ladder/preflight", started.url);
    url.searchParams.set("projectId", project.projectId);
    url.searchParams.set("characterCode", "CHAR_KAVYA");
    url.searchParams.set("view", "three_quarter");
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { dryRun: boolean; paidExecutionRequired: boolean };
    assert.equal(body.dryRun, true);
    assert.equal(body.paidExecutionRequired, true);
  } finally {
    started.server.close();
  }
});