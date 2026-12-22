// Which records count in totals, and totals per type (RULES.md §6 "Counted records").
// A record counts only when it is CONFIRMED, is not a reversal, and has not been reversed.
// A reversal and the record it cancels both drop out, so the total goes back.
import { sumRwf } from "./round";

export type LedgerType = "DEPOSIT" | "LOAN" | "REPAYMENT" | "AMANDE" | "BANK_CHARGE" | "PAYOUT";
export type LedgerStatus = "PENDING" | "CONFIRMED" | "REJECTED";

export interface LedgerRecord {
  type: LedgerType;
  amount: number;
  status: LedgerStatus;
  /** Set when this record is a reversal of another one. */
  reversesId: string | null;
  /** True when another record reverses this one. */
  isReversed: boolean;
}

/** What a person sees on the badge. */
export type DisplayState = "PENDING" | "CONFIRMED" | "REJECTED" | "REVERSED" | "REVERSAL";

export function isCounted(r: Pick<LedgerRecord, "status" | "reversesId" | "isReversed">): boolean {
  return r.status === "CONFIRMED" && r.reversesId === null && !r.isReversed;
}

export function displayState(r: Pick<LedgerRecord, "status" | "reversesId" | "isReversed">): DisplayState {
  if (r.status !== "CONFIRMED") return r.status;
  if (r.reversesId !== null) return "REVERSAL";
  return r.isReversed ? "REVERSED" : "CONFIRMED";
}

/** Money coming into the group's cash, or going out (RULES.md §5). */
export function direction(type: LedgerType): "in" | "out" {
  return type === "DEPOSIT" || type === "REPAYMENT" || type === "AMANDE" ? "in" : "out";
}

export type TypeTotals = Record<LedgerType, number>;

/** Counted totals for each type. Pending, rejected and reversed records add nothing. */
export function totalsByType(records: readonly LedgerRecord[]): TypeTotals {
  const types: LedgerType[] = ["DEPOSIT", "LOAN", "REPAYMENT", "AMANDE", "BANK_CHARGE", "PAYOUT"];
  const counted = records.filter(isCounted);
  return Object.fromEntries(
    types.map((t) => [t, sumRwf(counted.filter((r) => r.type === t).map((r) => r.amount), t)]),
  ) as TypeTotals;
}

/** Pending records, shown apart as "Waiting for treasurer" and never added to totals. */
export function pendingSummary(records: readonly LedgerRecord[]): { count: number; amount: number } {
  const pending = records.filter((r) => r.status === "PENDING");
  return { count: pending.length, amount: sumRwf(pending.map((r) => r.amount), "pending") };
}
