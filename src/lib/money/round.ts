// Whole-franc arithmetic. Money is always a whole number of RWF, never a float.
// Rates are basis points: 500 = 5%.

/** Thrown when a money rule is broken, for example a non-whole amount. */
export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

export const BASIS_POINTS = 10_000;

/** Throws unless `value` is a whole number of RWF that JavaScript can hold exactly. */
export function assertRwf(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} must be a whole number of RWF, got ${value}`);
  }
}

/** Throws unless `value` is a whole number that is 0 or more. */
export function assertNonNegative(value: number, label: string): void {
  assertRwf(value, label);
  if (value < 0) {
    throw new MoneyError(`${label} cannot be negative, got ${value}`);
  }
}

function toSafeNumber(value: bigint, label: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    throw new MoneyError(`${label} is too large to hold exactly`);
  }
  return n;
}

/** Floor division on bigints (rounds towards minus infinity). */
function floorDiv(n: bigint, d: bigint): { q: bigint; r: bigint } {
  let q = n / d;
  let r = n % d;
  if (r < 0n) {
    q -= 1n;
    r += d;
  }
  return { q, r };
}

/**
 * numerator / denominator, rounded to the nearest whole number, with halves going up
 * (towards plus infinity): 0.5 -> 1, -0.5 -> 0. Uses bigint, so it is exact.
 */
export function roundHalfUp(numerator: number, denominator: number): number {
  assertRwf(numerator, "numerator");
  assertRwf(denominator, "denominator");
  if (denominator <= 0) throw new MoneyError("denominator must be more than 0");
  const d = BigInt(denominator);
  const { q, r } = floorDiv(BigInt(numerator), d);
  return toSafeNumber(2n * r >= d ? q + 1n : q, "result");
}

/** amount x rateBp / 10,000, rounded half up. percentOf(105_000, 500) = 5_250. */
export function percentOf(amount: number, rateBp: number): number {
  assertRwf(amount, "amount");
  assertNonNegative(rateBp, "rate");
  const product = BigInt(amount) * BigInt(rateBp);
  const { q, r } = floorDiv(product, BigInt(BASIS_POINTS));
  return toSafeNumber(2n * r >= BigInt(BASIS_POINTS) ? q + 1n : q, "result");
}

/** a x b / d, rounded down, plus the remainder. Exact. Used by the profit split. */
export function mulDivFloor(a: number, b: number, d: number): { quotient: number; remainder: bigint } {
  assertRwf(a, "a");
  assertRwf(b, "b");
  assertRwf(d, "d");
  if (d <= 0) throw new MoneyError("divisor must be more than 0");
  const { q, r } = floorDiv(BigInt(a) * BigInt(b), BigInt(d));
  return { quotient: toSafeNumber(q, "result"), remainder: r };
}

/** Adds whole-franc amounts and checks the result stays exact. */
export function sumRwf(values: readonly number[], label: string): number {
  let total = 0;
  for (const v of values) {
    assertRwf(v, label);
    total += v;
  }
  assertRwf(total, `${label} total`);
  return total;
}
