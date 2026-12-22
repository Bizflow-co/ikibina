// Stores wrong-password counts in the RateLimit table, so they survive restarts.
// The rules themselves are in src/lib/auth/attempts.ts.
import "server-only";
import {
  type AttemptRecord,
  type AttemptRule,
  checkBlocked,
  recordFailure,
} from "@/lib/auth/attempts";
import { prisma } from "@/server/db";

export interface LimitKey {
  key: string;
  rule: AttemptRule;
}

async function read(key: string): Promise<AttemptRecord | null> {
  const row = await prisma.rateLimit.findUnique({ where: { key } });
  return row ? { count: row.count, windowStart: Number(row.lastRequest) } : null;
}

/** Milliseconds until the person may try again, or 0 if not blocked. */
export async function blockedFor(keys: readonly LimitKey[], now: number): Promise<number> {
  let wait = 0;
  for (const { key, rule } of keys) {
    wait = Math.max(wait, checkBlocked(await read(key), now, rule).retryAfterMs);
  }
  return wait;
}

export async function addFailure(keys: readonly LimitKey[], now: number): Promise<void> {
  for (const { key, rule } of keys) {
    const next = recordFailure(await read(key), now, rule);
    await prisma.rateLimit.upsert({
      where: { key },
      create: { id: key, key, count: next.count, lastRequest: BigInt(next.windowStart) },
      update: { count: next.count, lastRequest: BigInt(next.windowStart) },
    });
  }
}

export async function clearFailures(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key } });
}
