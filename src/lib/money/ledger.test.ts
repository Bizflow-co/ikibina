import { describe, expect, it } from "vitest";
import { countedTotalsBy, wholePercent, direction, displayState, isCounted, pendingSummary, totalsByType, type LedgerRecord } from "./ledger";

const rec = (over: Partial<LedgerRecord>): LedgerRecord => ({
  type: "DEPOSIT",
  amount: 20_000,
  status: "CONFIRMED",
  reversesId: null,
  isReversed: false,
  ...over,
});

describe("which records count", () => {
  it("counts only confirmed records that are not reversed and not reversals", () => {
    expect(isCounted(rec({}))).toBe(true);
    expect(isCounted(rec({ status: "PENDING" }))).toBe(false);
    expect(isCounted(rec({ status: "REJECTED" }))).toBe(false);
    expect(isCounted(rec({ isReversed: true }))).toBe(false);
    expect(isCounted(rec({ reversesId: "x" }))).toBe(false);
  });

  it("shows the right badge", () => {
    expect(displayState(rec({}))).toBe("CONFIRMED");
    expect(displayState(rec({ status: "PENDING" }))).toBe("PENDING");
    expect(displayState(rec({ status: "REJECTED" }))).toBe("REJECTED");
    expect(displayState(rec({ isReversed: true }))).toBe("REVERSED");
    expect(displayState(rec({ reversesId: "x" }))).toBe("REVERSAL");
  });
});

describe("totals", () => {
  it("goes back to the old total after a deposit is reversed", () => {
    const before = [rec({ amount: 20_000 }), rec({ amount: 20_000 })];
    const added = [...before, rec({ amount: 50_000 })];
    expect(totalsByType(added).DEPOSIT).toBe(90_000);
    const reversed = [...before, rec({ amount: 50_000, isReversed: true }), rec({ amount: 50_000, reversesId: "a" })];
    expect(totalsByType(reversed).DEPOSIT).toBe(totalsByType(before).DEPOSIT);
  });

  it("never adds pending money to totals, but lists it apart", () => {
    const list = [rec({ amount: 20_000 }), rec({ amount: 30_000, status: "PENDING" }), rec({ amount: 5_000, status: "REJECTED" })];
    expect(totalsByType(list).DEPOSIT).toBe(20_000);
    expect(pendingSummary(list)).toEqual({ count: 1, amount: 30_000 });
  });

  it("keeps each type apart", () => {
    const totals = totalsByType([rec({ type: "BANK_CHARGE", amount: 1_500 }), rec({ amount: 20_000 })]);
    expect(totals).toMatchObject({ DEPOSIT: 20_000, BANK_CHARGE: 1_500, LOAN: 0 });
  });

  it("knows money in from money out", () => {
    expect(direction("DEPOSIT")).toBe("in");
    expect(direction("REPAYMENT")).toBe("in");
    expect(direction("AMANDE")).toBe("in");
    expect(direction("LOAN")).toBe("out");
    expect(direction("BANK_CHARGE")).toBe("out");
    expect(direction("PAYOUT")).toBe("out");
  });
});

describe("countedTotalsBy", () => {
  const rec = (key: string | null, type: LedgerRecord["type"], amount: number, extra: Partial<LedgerRecord> = {}) => ({
    key,
    type,
    amount,
    status: "CONFIRMED" as const,
    reversesId: null,
    isReversed: false,
    ...extra,
  });

  it("adds counted records of one type for each key", () => {
    const records = [
      rec("p1", "DEPOSIT", 50_000),
      rec("p1", "DEPOSIT", 40_000),
      rec("p2", "DEPOSIT", 30_000),
      rec("p1", "LOAN", 900_000),
    ];
    const out = countedTotalsBy(records, "DEPOSIT", ["p1", "p2", "p3"]);
    expect([...out]).toEqual([
      ["p1", 90_000],
      ["p2", 30_000],
      ["p3", 0],
    ]);
  });

  it("leaves out pending, rejected, reversed records and reversals", () => {
    const records = [
      rec("m1", "DEPOSIT", 50_000),
      rec("m1", "DEPOSIT", 10_000, { status: "PENDING" }),
      rec("m1", "DEPOSIT", 20_000, { status: "REJECTED" }),
      rec("m1", "DEPOSIT", 30_000, { isReversed: true }),
      rec("m1", "DEPOSIT", 30_000, { reversesId: "x" }),
      rec(null, "DEPOSIT", 99_000),
    ];
    expect(countedTotalsBy(records, "DEPOSIT", ["m1"]).get("m1")).toBe(50_000);
  });
});

describe("wholePercent", () => {
  it("rounds down and stays between 0 and 100", () => {
    expect(wholePercent(1, 3)).toBe(33);
    expect(wholePercent(2, 3)).toBe(66);
    expect(wholePercent(5, 5)).toBe(100);
    expect(wholePercent(0, 5)).toBe(0);
    expect(wholePercent(5, 0)).toBe(0);
  });
});
