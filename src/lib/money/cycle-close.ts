// Closing a cycle (RULES.md §4 and question 5, step 7 decisions of 2026-12-23).
//
// 1. Net profit is split by final shares first (profit.ts).
// 2. Then each member's debt is taken off: unpaid amande first, then unpaid loan
//    interest, then loan principal. It comes off the profit share first, then off savings.
// 3. Savings are paid back and profit is paid in cash: payout = savings + profit - debt taken.
// 4. Debt still left becomes the next cycle's opening: loan (principal + interest) and amande.
// A loan credit (negative balance) is money the group owes the member, so it is paid back.
import { assertNonNegative, assertRwf, MoneyError, sumRwf } from "./round";
import { splitProfit } from "./profit";

export interface CloseMember<Id> {
  id: Id;
  /** Final shares at the end of the cycle. */
  shares: number;
  /** Loan balance at the end of the cycle (principal + unpaid interest). Negative = credit. */
  loanBalance: number;
  /** The part of loanBalance that is unpaid interest. */
  interestOwed: number;
  /** Amande charged and not yet paid. */
  amandeOwed: number;
}

export interface CloseResult<Id> {
  id: Id;
  shares: number;
  profit: number;
  amandeDebt: number;
  interestDebt: number;
  principalDebt: number;
  /** Debt taken off the profit share. */
  fromProfit: number;
  /** Debt taken off savings, after the profit share is used up. */
  fromSavings: number;
  /** Savings given back: shares - fromSavings. */
  savingsPaid: number;
  /** A loan credit paid back to the member. */
  credit: number;
  /** Cash the member receives: savingsPaid + profit - fromProfit + credit. */
  payout: number;
  /** Opening loan balance of the next cycle (principal + interest). */
  carriedLoan: number;
  /** The part of carriedLoan that is unpaid interest. */
  carriedInterest: number;
  /** Amande still owed, carried into the next cycle. */
  carriedAmande: number;
}

/** Takes `amount` from `available` and says how much was taken. */
function take(available: number, amount: number): number {
  return Math.min(available, amount);
}

/**
 * Settles every member at the end of the cycle. Members must be ordered oldest
 * membership first, which decides equal profit remainders. Net profit below 0 is
 * refused (RULES.md §6: an admin decides by hand).
 */
export function closeCycle<Id>(netProfitAmount: number, members: readonly CloseMember<Id>[]): CloseResult<Id>[] {
  if (netProfitAmount < 0) throw new MoneyError("net profit is below zero: an admin decides by hand");
  members.forEach((m) => {
    assertNonNegative(m.shares, "shares");
    assertRwf(m.loanBalance, "loan balance");
    assertNonNegative(m.interestOwed, "interest owed");
    assertNonNegative(m.amandeOwed, "amande owed");
  });
  const shares = splitProfit(
    netProfitAmount,
    members.map((m) => ({ id: m.id, shares: m.shares })),
  );

  return members.map((m, i): CloseResult<Id> => {
    const profit = shares[i]!.amount;
    const credit = m.loanBalance < 0 ? -m.loanBalance : 0;
    const loan = Math.max(0, m.loanBalance);
    // Interest is part of the balance, so it can never be more than it.
    const interestDebt = Math.min(m.interestOwed, loan);
    const principalDebt = loan - interestDebt;
    const amandeDebt = m.amandeOwed;

    let available = profit + m.shares;
    const paidAmande = take(available, amandeDebt);
    available -= paidAmande;
    const paidInterest = take(available, interestDebt);
    available -= paidInterest;
    const paidPrincipal = take(available, principalDebt);

    const taken = paidAmande + paidInterest + paidPrincipal;
    const fromProfit = Math.min(taken, profit);
    const fromSavings = taken - fromProfit;
    const savingsPaid = m.shares - fromSavings;
    const carriedInterest = interestDebt - paidInterest;
    const carriedLoan = carriedInterest + (principalDebt - paidPrincipal);

    return {
      id: m.id,
      shares: m.shares,
      profit,
      amandeDebt,
      interestDebt,
      principalDebt,
      fromProfit,
      fromSavings,
      savingsPaid,
      credit,
      payout: savingsPaid + profit - fromProfit + credit,
      carriedLoan,
      carriedInterest,
      carriedAmande: amandeDebt - paidAmande,
    };
  });
}

/** Totals for the preview, each a whole number of francs. */
export function closeTotals<Id>(rows: readonly CloseResult<Id>[]) {
  const sum = (k: keyof Omit<CloseResult<Id>, "id">) =>
    sumRwf(
      rows.map((r) => r[k]),
      k,
    );
  return {
    shares: sum("shares"),
    profit: sum("profit"),
    fromProfit: sum("fromProfit"),
    fromSavings: sum("fromSavings"),
    payout: sum("payout"),
    carriedLoan: sum("carriedLoan"),
    carriedAmande: sum("carriedAmande"),
  };
}
