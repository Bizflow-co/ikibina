// Which month may be closed or reopened (step 7). Pure, so it is tested alone.
import type { PeriodStatus, Role } from "@/generated/prisma/enums";

export interface PeriodState {
  id: string;
  year: number;
  month: number;
  startsOn: Date;
  status: PeriodStatus;
}

const isAdmin = (role: Role) => role === "CHAIRMAN" || role === "TREASURER";

/** Months close in order: only the oldest open month, once it has started. */
export function closable(periods: readonly PeriodState[], now = new Date()): PeriodState | null {
  const next = [...periods].sort(byMonth).find((p) => p.status === "OPEN");
  return next && next.startsOn <= now ? next : null;
}

/** Only the newest closed month can be reopened, and only before the cycle is closed. */
export function reopenable(periods: readonly PeriodState[]): PeriodState | null {
  return [...periods].sort(byMonth).reverse().find((p) => p.status === "CLOSED") ?? null;
}

export type CloseRefusal = "not-admin" | "not-next" | "pending";

export function closeRefusal(
  role: Role,
  periods: readonly PeriodState[],
  periodId: string,
  pendingCount: number,
  now = new Date(),
): CloseRefusal | null {
  if (!isAdmin(role)) return "not-admin";
  if (closable(periods, now)?.id !== periodId) return "not-next";
  if (pendingCount > 0) return "pending";
  return null;
}

export type ReopenRefusal = "not-admin" | "not-latest" | "reason";

export function reopenRefusal(role: Role, periods: readonly PeriodState[], periodId: string, reason: string): ReopenRefusal | null {
  if (!isAdmin(role)) return "not-admin";
  if (reopenable(periods)?.id !== periodId) return "not-latest";
  if (reason.trim().length < 3) return "reason";
  return null;
}

/** The cycle closes once every month is closed and nothing is pending. */
export function cycleReady(periods: readonly PeriodState[], pendingCount: number): boolean {
  return periods.length > 0 && periods.every((p) => p.status === "CLOSED") && pendingCount === 0;
}

/** True while the month is not over yet: the preview warns about it. */
export function monthNotOver(p: Pick<PeriodState, "year" | "month">, now = new Date()): boolean {
  return now < new Date(Date.UTC(p.year, p.month, 1));
}

function byMonth(a: PeriodState, b: PeriodState) {
  return a.year - b.year || a.month - b.month;
}
