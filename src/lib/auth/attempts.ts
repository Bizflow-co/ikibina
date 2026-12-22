// Counting wrong passwords. Pure rules; src/server/login-attempts.ts stores the counts.
//
// After `max` wrong tries inside `windowMs`, the key is locked for a full `windowMs`
// from the last wrong try. A correct login clears the account's count.

export interface AttemptRecord {
  count: number;
  /** When the current window started, in milliseconds since 1970. */
  windowStart: number;
}

export interface AttemptRule {
  max: number;
  windowMs: number;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** 5 wrong passwords for one account in 15 minutes locks it for 15 minutes. */
export const ACCOUNT_RULE: AttemptRule = { max: 5, windowMs: FIFTEEN_MINUTES };
/** 20 wrong passwords from one IP address in 15 minutes blocks it for 15 minutes. */
export const IP_RULE: AttemptRule = { max: 20, windowMs: FIFTEEN_MINUTES };

export function checkBlocked(
  record: AttemptRecord | null,
  now: number,
  rule: AttemptRule,
): { blocked: boolean; retryAfterMs: number } {
  if (!record || record.count < rule.max) return { blocked: false, retryAfterMs: 0 };
  const endsAt = record.windowStart + rule.windowMs;
  return now < endsAt ? { blocked: true, retryAfterMs: endsAt - now } : { blocked: false, retryAfterMs: 0 };
}

export function recordFailure(record: AttemptRecord | null, now: number, rule: AttemptRule): AttemptRecord {
  const expired = !record || now >= record.windowStart + rule.windowMs;
  if (expired) return { count: 1, windowStart: now };
  const count = record.count + 1;
  // The try that reaches the limit starts the lock, so the lock lasts a full window.
  return { count, windowStart: count >= rule.max ? now : record.windowStart };
}
