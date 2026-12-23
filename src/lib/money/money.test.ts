import { describe, expect, it } from "vitest";
import {
  MoneyError,
  cashBalance,
  memberShares,
  netProfit,
  percentOf,
  roundHalfUp,
  runLoanLedger,
  splitProfit,
  type LoanMonthInput,
} from "@/lib/money";
import {
  MONTHLY_RATE_BP,
  bankCharges,
  sampleMembers,
} from "./__fixtures__/sample-cycle-2025";

// Expected results: the "Test numbers" table in docs/RULES.md.
// Never change these to make a test pass. If one fails, find the cause.
const expected = {
  M1: { shares: 805_000, loans: 2_500_000, repaid: 2_221_903, charged: 272_494, unpaid: 51_189, balance: 550_591, profit: 424_917 },
  M2: { shares: 460_000, loans: 1_600_000, repaid: 1_540_999, charged: 209_436, unpaid: 47_593, balance: 268_437, profit: 242_810 },
  M3: { shares: 955_000, loans: 4_800_000, repaid: 3_894_063, charged: 732_103, unpaid: 223_040, balance: 1_638_040, profit: 504_095 },
  M4: { shares: 1_045_000, loans: 1_460_000, repaid: 1_550_000, charged: 154_160, unpaid: 3_055, balance: 64_160, profit: 551_601 },
  M5: { shares: 910_000, loans: 4_870_000, repaid: 3_737_260, charged: 849_482, unpaid: 351_444, balance: 1_982_222, profit: 480_341 },
} as const;

const totals = {
  shares: 4_175_000,
  loans: 15_230_000,
  repaid: 12_944_225,
  charged: 2_217_675,
  unpaid: 676_321,
  balance: 4_503_450,
  interestReceived: 1_541_354,
  amandeReceived: 680_508,
  bankCharges: 18_098,
  netProfit: 2_203_764,
} as const;

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

function sampleLedger(memberIndex: number) {
  const m = sampleMembers[memberIndex];
  const months: LoanMonthInput[] = m.loans.map((loansOut, i) => ({
    loansOut,
    repayments: m.repayments[i],
    rateBp: MONTHLY_RATE_BP,
  }));
  return runLoanLedger(months);
}

function sampleShares(memberIndex: number) {
  const m = sampleMembers[memberIndex];
  return memberShares(
    m.openingShares,
    m.deposits.map((amount) => ({ amount, status: "CONFIRMED" as const })),
  );
}

describe("sample cycle 2025 (docs/RULES.md test numbers)", () => {
  sampleMembers.forEach((member, index) => {
    const want = expected[member.id as keyof typeof expected];

    describe(member.id, () => {
      const ledger = sampleLedger(index);

      it("final shares", () => {
        expect(sampleShares(index)).toBe(want.shares);
      });
      it("loans issued and repaid", () => {
        expect(ledger.totals.loansOut).toBe(want.loans);
        expect(ledger.totals.repaid).toBe(want.repaid);
      });
      it("interest charged", () => {
        expect(ledger.totals.interestCharged).toBe(want.charged);
      });
      it("interest not yet paid", () => {
        expect(ledger.totals.interestOwed).toBe(want.unpaid);
      });
      it("loan balance in December", () => {
        expect(ledger.totals.balance).toBe(want.balance);
      });
      it("interest paid + interest owed = interest charged", () => {
        expect(ledger.totals.interestPaid + ledger.totals.interestOwed).toBe(
          ledger.totals.interestCharged,
        );
      });
      it("principal owed + interest owed = balance", () => {
        expect(ledger.totals.principalOwed + ledger.totals.interestOwed).toBe(
          ledger.totals.balance,
        );
      });
    });
  });

  const ledgers = sampleMembers.map((_, i) => sampleLedger(i));
  const interestReceived = sum(ledgers.map((l) => l.totals.interestPaid));
  const amandeReceived = sum(sampleMembers.map((m) => sum(m.amandePaid)));
  const charges = sum(bankCharges);
  const net = netProfit({ interestReceived, amandeReceived, bankCharges: charges });

  it("totals across the group", () => {
    expect(sum(sampleMembers.map((_, i) => sampleShares(i)))).toBe(totals.shares);
    expect(sum(ledgers.map((l) => l.totals.loansOut))).toBe(totals.loans);
    expect(sum(ledgers.map((l) => l.totals.repaid))).toBe(totals.repaid);
    expect(sum(ledgers.map((l) => l.totals.interestCharged))).toBe(totals.charged);
    expect(sum(ledgers.map((l) => l.totals.interestOwed))).toBe(totals.unpaid);
    expect(sum(ledgers.map((l) => l.totals.balance))).toBe(totals.balance);
  });

  it("net profit is 2,203,764", () => {
    expect(interestReceived).toBe(totals.interestReceived);
    expect(amandeReceived).toBe(totals.amandeReceived);
    expect(charges).toBe(totals.bankCharges);
    expect(net).toBe(totals.netProfit);
  });

  it("profit shares match and add up to net profit exactly", () => {
    const split = splitProfit(
      net,
      sampleMembers.map((m, i) => ({ id: m.id, shares: sampleShares(i) })),
    );
    for (const row of split) {
      expect(row.amount).toBe(expected[row.id as keyof typeof expected].profit);
    }
    expect(sum(split.map((r) => r.amount))).toBe(totals.netProfit);
  });
});

describe("roundHalfUp and percentOf", () => {
  it("rounds half a franc up", () => {
    expect(roundHalfUp(1, 2)).toBe(1); // 0.5 -> 1
    expect(roundHalfUp(3, 2)).toBe(2); // 1.5 -> 2
    expect(roundHalfUp(7, 5)).toBe(1); // 1.4 -> 1
    expect(percentOf(10, 500)).toBe(1); // 5% of 10 = 0.5 -> 1
    expect(percentOf(9, 500)).toBe(0); // 0.45 -> 0
  });
  it("rounds negative halves up, towards zero", () => {
    expect(roundHalfUp(-1, 2)).toBe(0); // -0.5 -> 0
    expect(roundHalfUp(-3, 2)).toBe(-1); // -1.5 -> -1
  });
  it("stays exact for large amounts", () => {
    expect(percentOf(900_000_000_000, 500)).toBe(45_000_000_000);
  });
});

describe("whole francs only", () => {
  it("rejects amounts that are not whole numbers", () => {
    expect(() => memberShares(10.5, [])).toThrow(MoneyError);
    expect(() => percentOf(100, 2.5)).toThrow(MoneyError);
    expect(() =>
      runLoanLedger([{ loansOut: 0.1, repayments: 0, rateBp: 500 }]),
    ).toThrow(MoneyError);
    expect(() => netProfit({ interestReceived: Number.NaN, amandeReceived: 0, bankCharges: 0 })).toThrow(
      MoneyError,
    );
  });
  it("rejects negative loans, repayments and rates", () => {
    expect(() => runLoanLedger([{ loansOut: -1, repayments: 0, rateBp: 500 }])).toThrow(MoneyError);
    expect(() => runLoanLedger([{ loansOut: 0, repayments: -1, rateBp: 500 }])).toThrow(MoneyError);
    expect(() => runLoanLedger([{ loansOut: 0, repayments: 0, rateBp: -1 }])).toThrow(MoneyError);
  });
});

describe("shares", () => {
  it("no deposits: shares are the opening balance", () => {
    expect(memberShares(440_000, [])).toBe(440_000);
    expect(memberShares(0, [])).toBe(0);
  });
  it("counts the opening balance once", () => {
    expect(memberShares(440_000, [{ amount: 50_000, status: "CONFIRMED" }])).toBe(490_000);
  });
  it("ignores pending and rejected deposits", () => {
    expect(
      memberShares(100_000, [
        { amount: 50_000, status: "CONFIRMED" },
        { amount: 20_000, status: "PENDING" },
        { amount: 30_000, status: "REJECTED" },
      ]),
    ).toBe(150_000);
  });
});

describe("loan ledger", () => {
  const month = (loansOut: number, repayments: number, rateBp = 500): LoanMonthInput => ({
    loansOut,
    repayments,
    rateBp,
  });

  it("zero balance: no interest", () => {
    const ledger = runLoanLedger([month(0, 0), month(0, 0)]);
    expect(ledger.totals.interestCharged).toBe(0);
    expect(ledger.totals.balance).toBe(0);
  });

  it("no months: everything is zero", () => {
    const ledger = runLoanLedger([]);
    expect(ledger.months).toHaveLength(0);
    expect(ledger.totals).toEqual({
      loansOut: 0,
      repaid: 0,
      interestCharged: 0,
      interestPaid: 0,
      interestOwed: 0,
      principalOwed: 0,
      balance: 0,
      amandeCharged: 0,
    });
  });

  it("charges 5% on previous balance plus new loans", () => {
    const ledger = runLoanLedger([month(100_000, 0), month(50_000, 0)]);
    expect(ledger.months[0]).toMatchObject({ base: 100_000, interest: 5_000, balance: 105_000 });
    // Unpaid interest earns interest: base = 105,000 + 50,000.
    expect(ledger.months[1]).toMatchObject({ base: 155_000, interest: 7_750, balance: 162_750 });
    expect(ledger.totals.interestOwed).toBe(12_750);
    expect(ledger.totals.principalOwed).toBe(150_000);
  });

  it("a repayment pays interest first, then principal", () => {
    const ledger = runLoanLedger([month(100_000, 0), month(0, 8_000)]);
    // Month 2: interest owed 5,000 + 5,250 = 10,250. Payment 8,000 is all interest.
    expect(ledger.months[1]).toMatchObject({ interestPaid: 8_000, principalPaid: 0, interestOwed: 2_250 });
    const ledger2 = runLoanLedger([month(100_000, 0), month(0, 30_000)]);
    expect(ledger2.months[1]).toMatchObject({ interestPaid: 10_250, principalPaid: 19_750, interestOwed: 0 });
    expect(ledger2.totals.principalOwed).toBe(80_250);
  });

  it("negative balance is a credit and earns no interest", () => {
    const ledger = runLoanLedger([month(100_000, 0), month(0, 200_000), month(0, 0)]);
    expect(ledger.months[1].balance).toBe(100_000 + 5_000 + 5_250 - 200_000); // -89,750
    expect(ledger.months[2]).toMatchObject({ base: -89_750, interest: 0, balance: -89_750 });
    expect(ledger.totals.interestOwed).toBe(0);
    expect(ledger.totals.principalOwed).toBe(-89_750);
  });

  it("a credit reduces the next loan before interest", () => {
    const ledger = runLoanLedger([month(0, 1_000), month(10_000, 0)]);
    expect(ledger.months[1]).toMatchObject({ base: 9_000, interest: 450, balance: 9_450 });
  });

  it("uses each month's own rate", () => {
    const ledger = runLoanLedger([month(100_000, 0, 500), month(0, 0, 300)]);
    expect(ledger.months[0].interest).toBe(5_000);
    expect(ledger.months[1].interest).toBe(3_150); // 3% of 105,000
  });

  it("starts from an opening balance carried over", () => {
    const ledger = runLoanLedger([month(0, 0)], { balance: 100_000, interestOwed: 4_000 });
    expect(ledger.months[0]).toMatchObject({ base: 100_000, interest: 5_000, interestOwed: 9_000 });
  });
});

describe("profit", () => {
  it("net profit = interest received + amande received - bank charges", () => {
    expect(netProfit({ interestReceived: 1_000, amandeReceived: 200, bankCharges: 50 })).toBe(1_150);
  });

  it("refuses to split a negative net profit", () => {
    expect(() => splitProfit(-1, [{ id: "a", shares: 100 }])).toThrow(MoneyError);
  });

  it("zero net profit gives everyone zero", () => {
    expect(splitProfit(0, [{ id: "a", shares: 100 }, { id: "b", shares: 0 }])).toEqual([
      { id: "a", shares: 100, amount: 0 },
      { id: "b", shares: 0, amount: 0 },
    ]);
  });

  it("refuses to split profit when nobody has shares", () => {
    expect(() => splitProfit(100, [{ id: "a", shares: 0 }])).toThrow(MoneyError);
    expect(() => splitProfit(100, [])).toThrow(MoneyError);
  });

  it("refuses negative shares", () => {
    expect(() => splitProfit(100, [{ id: "a", shares: -1 }, { id: "b", shares: 10 }])).toThrow(MoneyError);
  });

  it("shares add up to the exact total, leftovers go to the largest remainders", () => {
    // 100 / 3 = 33.33 each. One leftover franc.
    const split = splitProfit(100, [
      { id: "a", shares: 1 },
      { id: "b", shares: 1 },
      { id: "c", shares: 1 },
    ]);
    expect(sum(split.map((r) => r.amount))).toBe(100);
    // Equal remainders: the member listed first gets the franc first.
    expect(split.map((r) => r.amount)).toEqual([34, 33, 33]);
  });

  it("largest remainder wins the leftover franc", () => {
    // 10 split 1:2 -> 3.33 and 6.67. The 0.67 remainder gets the franc.
    const split = splitProfit(10, [
      { id: "small", shares: 1 },
      { id: "big", shares: 2 },
    ]);
    expect(split.map((r) => r.amount)).toEqual([3, 7]);
  });

  it("member with zero shares gets zero", () => {
    const split = splitProfit(999, [
      { id: "a", shares: 0 },
      { id: "b", shares: 7 },
    ]);
    expect(split.map((r) => r.amount)).toEqual([0, 999]);
  });

  it("many members, awkward numbers: still exact", () => {
    const holders = Array.from({ length: 37 }, (_, i) => ({ id: `m${i}`, shares: 1_000 + i * 7_919 }));
    const split = splitProfit(1_000_003, holders);
    expect(sum(split.map((r) => r.amount))).toBe(1_000_003);
    for (const row of split) expect(Number.isInteger(row.amount)).toBe(true);
  });
});

describe("cash", () => {
  it("cash in = savings + amande + repayments; cash out = loans + charges + payouts", () => {
    const result = cashBalance({
      savings: 2_275_000,
      amandeReceived: 680_508,
      repayments: 12_944_225,
      loansOut: 15_230_000,
      bankCharges: 18_098,
    });
    expect(result.cashIn).toBe(2_275_000 + 680_508 + 12_944_225);
    expect(result.cashOut).toBe(15_230_000 + 18_098);
    expect(result.balance).toBe(651_635);
  });

  it("does not add interest on top of repayments", () => {
    // Repayments already include interest. There is no interest input at all.
    const result = cashBalance({ savings: 0, amandeReceived: 0, repayments: 105_000, loansOut: 100_000, bankCharges: 0 });
    expect(result.balance).toBe(5_000);
  });

  it("starts from opening cash (default 0) and counts profit payouts as cash out", () => {
    const base = { savings: 1_000, amandeReceived: 0, repayments: 0, loansOut: 0, bankCharges: 0 };
    expect(cashBalance(base).balance).toBe(1_000);
    expect(cashBalance({ ...base, openingCash: 500, payouts: 300 })).toEqual({
      cashIn: 1_000,
      cashOut: 300,
      balance: 1_200,
    });
  });

  it("can go below zero, which shows a recording mistake", () => {
    expect(cashBalance({ savings: 0, amandeReceived: 0, repayments: 0, loansOut: 10, bankCharges: 0 }).balance).toBe(-10);
  });
});
