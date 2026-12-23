/** USD stored as an integer number of 1e-8 dollars, so token rates stay exact. */
export const USD_SCALE = 100_000_000n;

export function parseUsd(value: string): bigint {
  const trimmed = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) throw new Error(`Invalid USD amount: ${value}`);
  const negative = trimmed.startsWith("-");
  const [whole, frac = ""] = trimmed.replace("-", "").split(".");
  const units = BigInt(whole) * USD_SCALE + BigInt((frac + "00000000").slice(0, 8));
  return negative ? -units : units;
}

export function formatUsd(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / USD_SCALE;
  const frac = (absolute % USD_SCALE).toString().padStart(8, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

export function discountBps(value: string): bigint {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new Error(`Invalid discount: ${value}`);
  const [whole, frac = ""] = value.split(".");
  return BigInt(whole) * 10_000n + BigInt((frac + "0000").slice(0, 4));
}

export function applyBps(value: bigint, bps: bigint): bigint {
  return (value * bps) / 10_000n;
}

export function addUsd(values: bigint[]): bigint {
  return values.reduce((sum, value) => sum + value, 0n);
}

export function p90(values: bigint[]): bigint | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const index = Math.ceil(sorted.length * 0.9) - 1;
  return sorted[index];
}
