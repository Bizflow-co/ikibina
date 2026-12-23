// Loan amande, RULES.md question 1 (answered 2026-12-23).
import { describe, expect, it } from "vitest";
import { runLoanLedger, type LoanMonthInput } from "@/lib/money";

const month = (loansOut: number, repayments: number, amandeRateBp = 500): LoanMonthInput => ({
  loansOut,
  repayments,
  rateBp: 500,
  amandeRateBp,
});

describe("loan amande", () => {
  it("is not charged in the month the loan is paid out", () => {
    const { months } = runLoanLedger([month(1_000_000, 0)]);
    expect(months[0]!.amande).toBe(0);
  });

  it("is 5% of the base in a month with a balance and no repayment", () => {
    // Month 1: base 1,000,000, interest 50,000 -> balance 1,050,000.
    // Month 2: nothing repaid, base 1,050,000 -> amande 52,500.
    const { months, totals } = runLoanLedger([month(1_000_000, 0), month(0, 0)]);
    expect(months[1]!.amande).toBe(52_500);
    expect(totals.amandeCharged).toBe(52_500);
  });

  it("is not added to the loan balance", () => {
    const withAmande = runLoanLedger([month(1_000_000, 0), month(0, 0)]);
    const without = runLoanLedger([month(1_000_000, 0, 0), month(0, 0, 0)]);
    expect(withAmande.totals.balance).toBe(without.totals.balance);
    expect(withAmande.totals.interestCharged).toBe(without.totals.interestCharged);
  });

  it("is not charged when something is repaid, however small", () => {
    const { months } = runLoanLedger([month(1_000_000, 0), month(0, 1)]);
    expect(months[1]!.amande).toBe(0);
  });

  it("is not charged when a new loan is paid out on top of a balance", () => {
    const { months } = runLoanLedger([month(1_000_000, 0), month(200_000, 0)]);
    expect(months[1]!.amande).toBe(0);
  });

  it("is not charged when nothing is owed or the member has a credit", () => {
    const { months } = runLoanLedger([month(0, 0)], { balance: -5_000, interestOwed: 0 });
    expect(months[0]!.amande).toBe(0);
  });

  it("uses the opening balance from the last cycle", () => {
    const { months } = runLoanLedger([month(0, 0)], { balance: 200_000, interestOwed: 0 });
    expect(months[0]!.amande).toBe(10_000);
  });

  it("rounds half up", () => {
    // 5% of 10,010 = 500.5 -> 501.
    const { months } = runLoanLedger([month(0, 0)], { balance: 10_010, interestOwed: 0 });
    expect(months[0]!.amande).toBe(501);
  });

  it("is 0 when the rate is missing", () => {
    const { months } = runLoanLedger([{ loansOut: 0, repayments: 0, rateBp: 500 }], { balance: 100_000, interestOwed: 0 });
    expect(months[0]!.amande).toBe(0);
  });
});
