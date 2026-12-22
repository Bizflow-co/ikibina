// RULES.md §5: cash.
//   cash in  = savings + amande received + loan repayments
//   cash out = loans + bank charges + profit payouts
// Repayments already include interest, so interest is never added again.
// Opening cash is 0 unless the group enters one (§6).
import { assertRwf, assertNonNegative } from "./round";

export interface CashInput {
  openingCash?: number;
  savings: number;
  amandeReceived: number;
  repayments: number;
  loansOut: number;
  bankCharges: number;
  payouts?: number;
}

export interface CashResult {
  cashIn: number;
  cashOut: number;
  /** openingCash + cashIn - cashOut. Below zero means a record is missing or wrong. */
  balance: number;
}

export function cashBalance(input: CashInput): CashResult {
  const openingCash = input.openingCash ?? 0;
  const payouts = input.payouts ?? 0;
  assertRwf(openingCash, "opening cash");
  assertRwf(input.savings, "savings");
  assertNonNegative(input.amandeReceived, "amande received");
  assertNonNegative(input.repayments, "repayments");
  assertNonNegative(input.loansOut, "loans");
  assertNonNegative(input.bankCharges, "bank charges");
  assertNonNegative(payouts, "payouts");

  const cashIn = input.savings + input.amandeReceived + input.repayments;
  const cashOut = input.loansOut + input.bankCharges + payouts;
  const balance = openingCash + cashIn - cashOut;
  assertRwf(balance, "cash balance");
  return { cashIn, cashOut, balance };
}
