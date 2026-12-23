/** Conservative per-review USD hold until provider cost is reconciled. */
export const DEFAULT_QC_REVIEW_RESERVE_USD = 2;

export interface QcBudgetReservationSnapshot {
  capUsd: number;
  spentUsd: number;
  reservedUsd: number;
  remainingUsd: number;
}

export class QcBudgetReservationLedger {
  private spentUsd = 0;
  private reservedUsd = 0;
  private chain: Promise<void> = Promise.resolve();
  private capUsd: number;

  constructor(capUsd: number) {
    this.capUsd = capUsd;
  }

  /** Restore spend from an earlier batch leg (same cap, reservations cleared). */
  restoreSpent(spentUsd: number): void {
    this.spentUsd = Math.max(0, spentUsd);
    this.reservedUsd = 0;
  }

  snapshot(): QcBudgetReservationSnapshot {
    return {
      capUsd: this.capUsd,
      spentUsd: this.spentUsd,
      reservedUsd: this.reservedUsd,
      remainingUsd: Math.max(0, this.capUsd - this.spentUsd - this.reservedUsd),
    };
  }

  /** Serialized reservation gate — must succeed before starting a paid review. */
  async reserve(estimateUsd: number): Promise<
    | { ok: true; release: () => void; reconcile: (actualUsd: number) => void }
    | { ok: false; reason: string }
  > {
    return this.runExclusive(() => {
      const estimate = Math.max(0, estimateUsd);
      if (this.spentUsd + this.reservedUsd + estimate > this.capUsd + 1e-9) {
        return {
          ok: false as const,
          reason: `Budget cap USD ${this.capUsd} insufficient (spent ${this.spentUsd.toFixed(4)}, reserved ${this.reservedUsd.toFixed(4)}, need ${estimate.toFixed(4)}).`,
        };
      }
      this.reservedUsd += estimate;
      let settled = false;
      const release = () => {
        if (settled) return;
        settled = true;
        this.reservedUsd = Math.max(0, this.reservedUsd - estimate);
      };
      const reconcile = (actualUsd: number) => {
        if (settled) return;
        settled = true;
        this.reservedUsd = Math.max(0, this.reservedUsd - estimate);
        const actual = Math.max(0, actualUsd);
        this.spentUsd += actual > 0 ? actual : estimate;
      };
      return { ok: true as const, release, reconcile };
    });
  }

  private runExclusive<T>(fn: () => T | Promise<T>): Promise<T> {
    const next = this.chain.then(fn);
    this.chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

export function qcReviewReserveUsd(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.EROS_CLAUDE_QC_REVIEW_RESERVE_USD ?? env.EROS_CLAUDE_QC_REVIEW_ESTIMATE_USD;
  const n = raw ? Number(raw) : DEFAULT_QC_REVIEW_RESERVE_USD;
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_QC_REVIEW_RESERVE_USD;
}