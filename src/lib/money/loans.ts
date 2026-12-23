// RULES.md §2: each member has one running loan balance. For each month:
//   base     = previous balance + new loans this month
//   interest = round(base x rate), or 0 when base is 0 or less
//   balance  = base + interest - repayments this month
// Unpaid interest stays in the balance, so it earns interest next month.
// A negative balance is a credit. A repayment pays interest first, then principal.
//
// Loan amande (RULES.md question 1): in a month where the member owed money at the
// start (balance above 0), got no new loan and repaid nothing, amande is
// round(base x amande rate). It is a separate charge: it is not added to the loan
// balance, and only amande actually paid counts as profit.
import { assertNonNegative, assertRwf, percentOf } from "./round";

export interface LoanMonthInput {
  /** New loans paid out to the member this month. */
  loansOut: number;
  /** Repayments made by the member this month (interest + principal). */
  repayments: number;
  /** Monthly interest rate in basis points for this month (500 = 5%). */
  rateBp: number;
  /** Loan amande rate in basis points for this month. 0 or missing = no loan amande. */
  amandeRateBp?: number;
}

export interface LoanOpening {
  /** Balance carried over (principal + unpaid interest). Negative = credit. */
  balance: number;
  /** The part of the opening balance that is unpaid interest. */
  interestOwed: number;
}

export interface LoanMonthResult {
  loansOut: number;
  base: number;
  interest: number;
  repayment: number;
  interestPaid: number;
  principalPaid: number;
  /** Total owed after this month. Negative = credit. */
  balance: number;
  /** Interest charged but not yet paid, after this month. */
  interestOwed: number;
  /** balance - interestOwed. Negative = credit. */
  principalOwed: number;
  /** Loan amande charged for this month (not part of the balance). */
  amande: number;
}

export interface LoanTotals {
  loansOut: number;
  repaid: number;
  interestCharged: number;
  interestPaid: number;
  interestOwed: number;
  principalOwed: number;
  balance: number;
  /** Loan amande charged over all months (not part of the balance). */
  amandeCharged: number;
}

export interface LoanLedger {
  months: LoanMonthResult[];
  totals: LoanTotals;
}

const NO_OPENING: LoanOpening = { balance: 0, interestOwed: 0 };

/** Runs one member's loan account month by month. */
export function runLoanLedger(
  months: readonly LoanMonthInput[],
  opening: LoanOpening = NO_OPENING,
): LoanLedger {
  assertRwf(opening.balance, "opening balance");
  assertNonNegative(opening.interestOwed, "opening interest owed");

  let balance = opening.balance;
  let interestOwed = opening.interestOwed;
  const totals: LoanTotals = {
    loansOut: 0,
    repaid: 0,
    interestCharged: 0,
    interestPaid: 0,
    interestOwed,
    principalOwed: balance - interestOwed,
    balance,
    amandeCharged: 0,
  };

  const results = months.map((m, i): LoanMonthResult => {
    assertNonNegative(m.loansOut, `month ${i + 1} loans`);
    assertNonNegative(m.repayments, `month ${i + 1} repayments`);
    assertNonNegative(m.rateBp, `month ${i + 1} rate`);
    const amandeRateBp = m.amandeRateBp ?? 0;
    assertNonNegative(amandeRateBp, `month ${i + 1} amande rate`);

    const owedAtStart = balance > 0;
    const base = balance + m.loansOut;
    const amande =
      owedAtStart && m.loansOut === 0 && m.repayments === 0 && amandeRateBp > 0 ? percentOf(base, amandeRateBp) : 0;
    const interest = base > 0 ? percentOf(base, m.rateBp) : 0;
    interestOwed += interest;

    const interestPaid = Math.min(m.repayments, interestOwed);
    const principalPaid = m.repayments - interestPaid;
    interestOwed -= interestPaid;
    balance = base + interest - m.repayments;
    assertRwf(balance, `month ${i + 1} balance`);

    totals.loansOut += m.loansOut;
    totals.repaid += m.repayments;
    totals.interestCharged += interest;
    totals.interestPaid += interestPaid;
    totals.amandeCharged += amande;

    return {
      loansOut: m.loansOut,
      base,
      interest,
      repayment: m.repayments,
      interestPaid,
      principalPaid,
      balance,
      interestOwed,
      principalOwed: balance - interestOwed,
      amande,
    };
  });

  totals.interestOwed = interestOwed;
  totals.balance = balance;
  totals.principalOwed = balance - interestOwed;
  return { months: results, totals };
}
