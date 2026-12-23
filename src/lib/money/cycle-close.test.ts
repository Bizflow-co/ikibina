import { describe, expect, it } from "vitest";
import { closeCycle, closeTotals, MoneyError } from "@/lib/money";

// The RULES.md test numbers for the 2025 sample cycle (Member 1 to Member 5).
const members = [
  { id: "M1", shares: 805_000, loanBalance: 550_591, interestOwed: 51_189, amandeOwed: 0 },
  { id: "M2", shares: 460_000, loanBalance: 268_437, interestOwed: 47_593, amandeOwed: 0 },
  { id: "M3", shares: 955_000, loanBalance: 1_638_040, interestOwed: 223_040, amandeOwed: 0 },
  { id: "M4", shares: 1_045_000, loanBalance: 64_160, interestOwed: 3_055, amandeOwed: 0 },
  { id: "M5", shares: 910_000, loanBalance: 1_982_222, interestOwed: 351_444, amandeOwed: 0 },
];

describe("closeCycle with the sample cycle", () => {
  const rows = closeCycle(2_203_764, members);

  it("splits the profit exactly as RULES.md says", () => {
    expect(rows.map((r) => r.profit)).toEqual([424_917, 242_810, 504_095, 551_601, 480_341]);
  });

  it("takes debt off profit first, then savings", () => {
    const m1 = rows[0]!;
    expect(m1.fromProfit).toBe(424_917);
    expect(m1.fromSavings).toBe(125_674);
    expect(m1.savingsPaid).toBe(679_326);
    expect(m1.payout).toBe(679_326);
    expect(m1.carriedLoan).toBe(0);

    const m4 = rows[3]!;
    expect(m4.fromProfit).toBe(64_160);
    expect(m4.fromSavings).toBe(0);
    expect(m4.payout).toBe(1_045_000 + 551_601 - 64_160);
  });

  it("carries what profit and savings cannot cover into the next cycle, interest paid first", () => {
    const m5 = rows[4]!;
    expect(m5.payout).toBe(0);
    expect(m5.fromProfit + m5.fromSavings).toBe(480_341 + 910_000);
    expect(m5.carriedLoan).toBe(1_982_222 - 480_341 - 910_000);
    expect(m5.carriedInterest).toBe(0);
    expect(rows[2]!.carriedLoan).toBe(1_638_040 - 504_095 - 955_000);
  });

  it("every franc is accounted for", () => {
    for (const [i, r] of rows.entries()) {
      const m = members[i]!;
      expect(r.fromProfit + r.fromSavings + r.carriedLoan + r.carriedAmande).toBe(m.loanBalance + m.amandeOwed);
      expect(r.payout).toBe(m.shares + r.profit - r.fromProfit - r.fromSavings);
    }
    const t = closeTotals(rows);
    expect(t.profit).toBe(2_203_764);
    expect(t.shares).toBe(4_175_000);
  });
});

describe("closeCycle rules", () => {
  it("takes amande first, then interest, then principal", () => {
    const [r] = closeCycle(0, [{ id: "a", shares: 10_000, loanBalance: 50_000, interestOwed: 8_000, amandeOwed: 5_000 }]);
    expect(r!.carriedAmande).toBe(0);
    expect(r!.carriedInterest).toBe(3_000);
    expect(r!.carriedLoan).toBe(45_000);
    expect(r!.payout).toBe(0);
  });

  it("carries amande left over when even savings run out", () => {
    const [r] = closeCycle(0, [{ id: "a", shares: 2_000, loanBalance: 0, interestOwed: 0, amandeOwed: 5_000 }]);
    expect(r!.carriedAmande).toBe(3_000);
    expect(r!.fromSavings).toBe(2_000);
    expect(r!.payout).toBe(0);
  });

  it("pays back a loan credit", () => {
    const [r] = closeCycle(0, [{ id: "a", shares: 10_000, loanBalance: -1_500, interestOwed: 0, amandeOwed: 0 }]);
    expect(r!.credit).toBe(1_500);
    expect(r!.payout).toBe(11_500);
    expect(r!.carriedLoan).toBe(0);
  });

  it("refuses net profit below zero", () => {
    expect(() => closeCycle(-1, members)).toThrow(MoneyError);
  });

  it("a member with no shares and no debt gets nothing", () => {
    const rows = closeCycle(100, [
      { id: "a", shares: 1_000, loanBalance: 0, interestOwed: 0, amandeOwed: 0 },
      { id: "b", shares: 0, loanBalance: 0, interestOwed: 0, amandeOwed: 0 },
    ]);
    expect(rows[1]).toMatchObject({ profit: 0, payout: 0 });
    expect(rows[0]!.payout).toBe(1_100);
  });
});
