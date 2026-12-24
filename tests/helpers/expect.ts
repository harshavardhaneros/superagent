/**
 * Minimal `expect` for node:test files that were written in vitest style. The repo runs tests with
 * `node --test`, and vitest is not a dependency, so these matchers wrap node:assert.
 */
import assert from "node:assert/strict";

type ErrorMatcher = (new (...args: never[]) => Error) | RegExp | string;

function matchers(actual: unknown, negate: boolean) {
  const check = (ok: boolean, message: string) => {
    if (negate ? ok : !ok) assert.fail(negate ? `Expected not: ${message}` : `Expected: ${message}`);
  };
  return {
    toBe(expected: unknown) {
      if (negate) assert.notStrictEqual(actual, expected);
      else assert.strictEqual(actual, expected);
    },
    toEqual(expected: unknown) {
      if (negate) assert.notDeepStrictEqual(actual, expected);
      else assert.deepStrictEqual(actual, expected);
    },
    toBeTruthy() {
      check(Boolean(actual), `${String(actual)} to be truthy`);
    },
    toContain(expected: unknown) {
      const ok = typeof actual === "string" ? actual.includes(String(expected)) : Array.isArray(actual) && actual.includes(expected);
      check(ok, `${JSON.stringify(actual)} to contain ${JSON.stringify(expected)}`);
    },
    toMatch(expected: RegExp | string) {
      const text = String(actual);
      const ok = typeof expected === "string" ? text.includes(expected) : expected.test(text);
      check(ok, `${JSON.stringify(text.slice(0, 400))} to match ${String(expected)}`);
    },
    toHaveLength(expected: number) {
      const length = (actual as { length?: number } | null | undefined)?.length;
      check(length === expected, `length ${String(length)} to be ${expected}`);
    },
    toBeGreaterThan(expected: number) {
      check(typeof actual === "number" && actual > expected, `${String(actual)} > ${expected}`);
    },
    toThrow(expected?: ErrorMatcher) {
      assert.equal(typeof actual, "function", "toThrow needs a function");
      let thrown: unknown;
      let didThrow = false;
      try {
        (actual as () => unknown)();
      } catch (error) {
        didThrow = true;
        thrown = error;
      }
      if (negate) {
        check(didThrow, "function to throw");
        return;
      }
      assert.ok(didThrow, "Expected function to throw");
      if (expected === undefined) return;
      const message = thrown instanceof Error ? thrown.message : String(thrown);
      if (typeof expected === "string") assert.ok(message.includes(expected), `Error "${message}" should include "${expected}"`);
      else if (expected instanceof RegExp) assert.match(message, expected);
      else assert.ok(thrown instanceof expected, `Expected ${expected.name}, got ${thrown instanceof Error ? thrown.name : typeof thrown}: ${message}`);
    },
  };
}

export function expect(actual: unknown) {
  return { ...matchers(actual, false), not: matchers(actual, true) };
}
