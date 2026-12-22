// RULES.md §1: shares = opening balance + all confirmed deposits.
// The opening balance is counted once, never again.
import { assertRwf, sumRwf } from "./round";

export type DepositStatus = "PENDING" | "CONFIRMED" | "REJECTED";

export interface Deposit {
  amount: number;
  status: DepositStatus;
}

/** A member's shares. Pending and rejected deposits are never counted. */
export function memberShares(openingBalance: number, deposits: readonly Deposit[]): number {
  assertRwf(openingBalance, "opening balance");
  const confirmed = deposits.filter((d) => d.status === "CONFIRMED").map((d) => d.amount);
  return sumRwf([openingBalance, ...confirmed], "shares");
}
