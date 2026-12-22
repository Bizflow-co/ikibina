import { describe, expect, it } from "vitest";
import { bpToPercent, cycleEnd, cycleMonths, cycleName, normaliseGroupCode, percentToBp, roomForMember } from "./groups";

describe("group codes", () => {
  it("accepts 3 to 12 letters or digits, in upper case", () => {
    expect(normaliseGroupCode(" urumuri ")).toBe("URUMURI");
    expect(normaliseGroupCode("G2026")).toBe("G2026");
    expect(normaliseGroupCode("AB")).toBeNull();
    expect(normaliseGroupCode("TOO-LONG-CODE")).toBeNull();
    expect(normaliseGroupCode("has space")).toBeNull();
    expect(normaliseGroupCode("../admin")).toBeNull();
  });
});

describe("cycles", () => {
  it("has 12 monthly periods, across the new year", () => {
    const months = cycleMonths(2026, 11);
    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({ year: 2026, month: 11 });
    expect(months[2]).toMatchObject({ year: 2027, month: 1 });
    expect(months[11]).toMatchObject({ year: 2027, month: 10 });
    expect(cycleEnd(2026, 11).toISOString().slice(0, 10)).toBe("2027-10-31");
    expect(cycleEnd(2025, 1).toISOString().slice(0, 10)).toBe("2025-12-31");
  });

  it("names the cycle by its years", () => {
    expect(cycleName(2025, 1)).toBe("2025");
    expect(cycleName(2026, 11)).toBe("2026-2027");
  });
});

describe("rates", () => {
  it("turns a typed percent into basis points without floats", () => {
    expect(percentToBp("5")).toBe(500);
    expect(percentToBp("2.5")).toBe(250);
    expect(percentToBp("2,25")).toBe(225);
    expect(percentToBp("0")).toBe(0);
    expect(percentToBp("100")).toBe(10_000);
    expect(percentToBp("101")).toBeNull();
    expect(percentToBp("1.234")).toBeNull();
    expect(percentToBp("-1")).toBeNull();
    expect(percentToBp("five")).toBeNull();
  });

  it("shows basis points as a percent", () => {
    expect(bpToPercent(500)).toBe("5");
    expect(bpToPercent(250)).toBe("2.5");
    expect(bpToPercent(225)).toBe("2.25");
  });
});

describe("plan member limit", () => {
  it("allows a new member only below the limit", () => {
    expect(roomForMember(4, 5)).toBe(true);
    expect(roomForMember(5, 5)).toBe(false);
    expect(roomForMember(500, null)).toBe(true);
  });
});
