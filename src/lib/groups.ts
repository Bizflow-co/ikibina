// Pure helpers for creating groups and applying plan limits. No database.

/** Group codes are used in addresses (/org/CODE): 3 to 12 letters or digits, upper case. */
export function normaliseGroupCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{3,12}$/.test(code) ? code : null;
}

/** The 12 monthly periods of a cycle that starts on the first day of startMonth. */
export function cycleMonths(startYear: number, startMonth: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(startYear, startMonth - 1 + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, startsOn: d };
  });
}

/** "2026" for a January start, "2026-2027" otherwise. */
export function cycleName(startYear: number, startMonth: number): string {
  return startMonth === 1 ? String(startYear) : `${startYear}-${startYear + 1}`;
}

/** The last day of the cycle. */
export function cycleEnd(startYear: number, startMonth: number): Date {
  return new Date(Date.UTC(startYear, startMonth - 1 + 12, 0));
}

/**
 * "5" → 500 and "2.5" → 250 basis points, with no floating point.
 * Up to two decimals, from 0 to 100%. Anything else is null.
 */
export function percentToBp(raw: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const bp = whole * 100 + fraction;
  return bp <= 10_000 ? bp : null;
}

/** "5" from 500, "2.5" from 250, for showing a rate. */
export function bpToPercent(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const fraction = bp % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}

/** May the group have one more active member under its plan? Null maxMembers means no limit. */
export function roomForMember(activeMembers: number, maxMembers: number | null): boolean {
  return maxMembers === null || activeMembers < maxMembers;
}
