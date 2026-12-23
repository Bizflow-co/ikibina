// Building a member's loan account, amande balance and the group's cash from records.
// Only counted records are used (ledger.ts), and all sums are whole francs.
import { cashBalance } from "./cash";
import { isCounted, totalsByType, type LedgerRecord } from "./ledger";
import { runLoanLedger, type LoanLedger, type LoanOpening } from "./loans";
import { sumRwf } from "./round";

export interface AccountPeriod {
  id: string;
  /** Loan interest for this period, in basis points (from the settings in force). */
  rateBp: number;
  /** Loan amande for this period, in basis points. 0 = none. */
  amandeRateBp: number;
}

/**
 * One member's loan account over the given periods, oldest first. `records` are this
 * member's records; only counted LOAN and REPAYMENT records are used.
 */
export function loanAccount(
  periods: readonly AccountPeriod[],
  records: readonly (LedgerRecord & { periodId: string })[],
  opening?: LoanOpening,
): LoanLedger {
  const counted = records.filter(isCounted);
  const sumOf = (periodId: string, type: "LOAN" | "REPAYMENT") =>
    sumRwf(
      counted.filter((r) => r.periodId === periodId && r.type === type).map((r) => r.amount),
      type,
    );
  return runLoanLedger(
    periods.map((p) => ({
      loansOut: sumOf(p.id, "LOAN"),
      repayments: sumOf(p.id, "REPAYMENT"),
      rateBp: p.rateBp,
      amandeRateBp: p.amandeRateBp,
    })),
    opening,
  );
}

export interface PenaltyInput {
  id: string;
  amount: number;
  waived: boolean;
}

export interface PenaltyBalance {
  id: string;
  charged: number;
  /** Counted payments. */
  paid: number;
  /** Payments still waiting for the Treasurer. */
  pending: number;
  /** charged - paid, 0 when waived. */
  owed: number;
  /** What can still be recorded as paid: charged - paid - pending, 0 when waived. */
  payable: number;
}

/**
 * Amande charged and paid stay apart (RULES.md §3). `payments` are AMANDE records;
 * those linked to a penalty pay it off. Waived penalties are owed no more.
 */
export function amandeBalances(
  penalties: readonly PenaltyInput[],
  payments: readonly (LedgerRecord & { penaltyId: string | null })[],
): { penalties: PenaltyBalance[]; charged: number; owed: number; paid: number } {
  const list = penalties.map((p): PenaltyBalance => {
    const mine = payments.filter((r) => r.penaltyId === p.id);
    const paid = sumRwf(mine.filter(isCounted).map((r) => r.amount), "amande paid");
    const pending = sumRwf(mine.filter((r) => r.status === "PENDING").map((r) => r.amount), "amande pending");
    const owed = p.waived ? 0 : Math.max(0, p.amount - paid);
    return { id: p.id, charged: p.amount, paid, pending, owed, payable: p.waived ? 0 : Math.max(0, owed - pending) };
  });
  return {
    penalties: list,
    charged: sumRwf(penalties.filter((p) => !p.waived).map((p) => p.amount), "amande charged"),
    owed: sumRwf(list.map((p) => p.owed), "amande owed"),
    // Every counted amande payment is profit, linked to a penalty or not.
    paid: sumRwf(payments.filter((r) => r.type === "AMANDE" && isCounted(r)).map((r) => r.amount), "amande paid"),
  };
}

/** The group's cash this cycle, from counted records (RULES.md §5). */
export function cashAvailable(records: readonly LedgerRecord[], openingCash = 0): number {
  const t = totalsByType(records);
  return cashBalance({
    openingCash,
    savings: t.DEPOSIT,
    amandeReceived: t.AMANDE,
    repayments: t.REPAYMENT,
    loansOut: t.LOAN,
    bankCharges: t.BANK_CHARGE,
    payouts: t.PAYOUT,
  }).balance;
}
