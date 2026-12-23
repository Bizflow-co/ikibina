import { describe, expect, it } from "vitest";
import { amandeBalances, cashAvailable, loanAccount, type AccountPeriod, type LedgerRecord } from "@/lib/money";
import { MONTHLY_RATE_BP, sampleMembers } from "./__fixtures__/sample-cycle-2025";

const rec = (type: LedgerRecord["type"], amount: number, extra: Partial<LedgerRecord> = {}): LedgerRecord => ({
  type,
  amount,
  status: "CONFIRMED",
  reversesId: null,
  isReversed: false,
  ...extra,
});

const periods: AccountPeriod[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i + 1}`,
  rateBp: MONTHLY_RATE_BP,
  amandeRateBp: 0,
}));

// The RULES.md "Loan balance, December" row, built from records instead of arrays.
const balances = [550_591, 268_437, 1_638_040, 64_160, 1_982_222];

describe("loanAccount from records", () => {
  sampleMembers.forEach((m, index) => {
    it(`${m.id} matches the RULES.md December balance`, () => {
      const records = m.loans.flatMap((amount, i) => (amount > 0 ? [{ ...rec("LOAN", amount), periodId: `p${i + 1}` }] : []));
      const repayments = m.repayments.flatMap((amount, i) =>
        amount > 0 ? [{ ...rec("REPAYMENT", amount), periodId: `p${i + 1}` }] : [],
      );
      expect(loanAccount(periods, [...records, ...repayments]).totals.balance).toBe(balances[index]);
    });
  });

  it("the five balances add up to 4,503,450", () => {
    const total = sampleMembers.reduce((sum, m) => {
      const records = [
        ...m.loans.map((amount, i) => ({ ...rec("LOAN", amount), periodId: `p${i + 1}` })),
        ...m.repayments.map((amount, i) => ({ ...rec("REPAYMENT", amount), periodId: `p${i + 1}` })),
      ].filter((r) => r.amount > 0);
      return sum + loanAccount(periods, records).totals.balance;
    }, 0);
    expect(total).toBe(4_503_450);
  });

  it("ignores pending, rejected and reversed records, and other types", () => {
    const records = [
      { ...rec("LOAN", 100_000), periodId: "p1" },
      { ...rec("LOAN", 50_000, { status: "PENDING" }), periodId: "p1" },
      { ...rec("LOAN", 70_000, { status: "REJECTED" }), periodId: "p1" },
      { ...rec("LOAN", 30_000, { isReversed: true }), periodId: "p1" },
      { ...rec("LOAN", 30_000, { reversesId: "x" }), periodId: "p1" },
      { ...rec("DEPOSIT", 999_000), periodId: "p1" },
    ];
    expect(loanAccount(periods.slice(0, 1), records).totals.loansOut).toBe(100_000);
  });

  it("uses each period's own rates", () => {
    const two: AccountPeriod[] = [
      { id: "a", rateBp: 500, amandeRateBp: 500 },
      { id: "b", rateBp: 300, amandeRateBp: 200 },
    ];
    const ledger = loanAccount(two, [{ ...rec("LOAN", 100_000), periodId: "a" }]);
    expect(ledger.months[0]!.interest).toBe(5_000);
    expect(ledger.months[1]!.interest).toBe(3_150); // 3% of 105,000
    expect(ledger.months[1]!.amande).toBe(2_100); // 2% of 105,000
  });
});

describe("amandeBalances", () => {
  const penalties = [
    { id: "a", amount: 2_000, waived: false },
    { id: "b", amount: 5_000, waived: false },
    { id: "c", amount: 2_000, waived: true },
  ];

  it("keeps charged and paid apart, and counts only confirmed payments", () => {
    const out = amandeBalances(penalties, [
      { ...rec("AMANDE", 2_000), penaltyId: "a" },
      { ...rec("AMANDE", 1_000), penaltyId: "b" },
      { ...rec("AMANDE", 1_500, { status: "PENDING" }), penaltyId: "b" },
      { ...rec("AMANDE", 3_000), penaltyId: null },
    ]);
    expect(out.charged).toBe(7_000);
    expect(out.owed).toBe(4_000);
    expect(out.paid).toBe(6_000); // 2,000 + 1,000 + 3,000 not linked to a penalty
    expect(out.penalties.find((p) => p.id === "b")).toMatchObject({ paid: 1_000, pending: 1_500, owed: 4_000, payable: 2_500 });
  });

  it("a waived penalty is owed no more", () => {
    const out = amandeBalances(penalties, []);
    expect(out.penalties.find((p) => p.id === "c")).toMatchObject({ owed: 0, payable: 0 });
  });
});

describe("cashAvailable", () => {
  it("is savings + amande + repayments - loans - bank charges - payouts", () => {
    const records = [
      rec("DEPOSIT", 2_275_000),
      rec("AMANDE", 680_508),
      rec("REPAYMENT", 12_944_225),
      rec("LOAN", 15_230_000),
      rec("BANK_CHARGE", 18_098),
      rec("LOAN", 500_000, { status: "PENDING" }),
    ];
    expect(cashAvailable(records)).toBe(651_635);
    expect(cashAvailable(records, 100_000)).toBe(751_635);
  });
});
