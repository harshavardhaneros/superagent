import assert from "node:assert/strict";
import test from "node:test";
import { QcBudgetReservationLedger } from "../../src/qc/claude-code/qc-budget-reservation.ts";

test("reservation blocks second review when cap cannot cover estimate (simulated)", async () => {
  const ledger = new QcBudgetReservationLedger(3);
  const first = await ledger.reserve(2);
  assert.equal(first.ok, true);
  const second = await ledger.reserve(2);
  assert.equal(second.ok, false);
  if (first.ok) first.release();
  assert.equal(ledger.snapshot().reservedUsd, 0);
});

test("reconcile records spend and frees reservation", async () => {
  const ledger = new QcBudgetReservationLedger(3);
  const hold = await ledger.reserve(2);
  assert.equal(hold.ok, true);
  if (hold.ok) {
    hold.reconcile(1.92);
    const snap = ledger.snapshot();
    assert.ok(Math.abs(snap.spentUsd - 1.92) < 1e-6);
    assert.equal(snap.reservedUsd, 0);
    const blocked = await ledger.reserve(2);
    assert.equal(blocked.ok, false);
  }
});

test("concurrent reserves cannot oversubscribe cap", async () => {
  const ledger = new QcBudgetReservationLedger(3);
  const results = await Promise.all([ledger.reserve(2), ledger.reserve(2)]);
  const okCount = results.filter((r) => r.ok).length;
  assert.equal(okCount, 1);
  for (const r of results) {
    if (r.ok) r.release();
  }
});

test("release after provider failure before billing", async () => {
  const ledger = new QcBudgetReservationLedger(3);
  const hold = await ledger.reserve(2);
  assert.equal(hold.ok, true);
  if (hold.ok) {
    hold.release();
    const again = await ledger.reserve(2);
    assert.equal(again.ok, true);
    if (again.ok) again.release();
  }
  assert.equal(ledger.snapshot().spentUsd, 0);
});