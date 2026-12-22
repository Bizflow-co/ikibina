import { describe, expect, it } from "vitest";
import { formatDate, formatRWF, formatSignedRWF, initials, parseAmount, periodLabel } from "./format";

describe("formatting", () => {
  it("shows money as RWF with commas, no K or M", () => {
    expect(formatRWF(1_234_000)).toBe("RWF 1,234,000");
    expect(formatRWF(0)).toBe("RWF 0");
    expect(formatRWF(-15_483)).toBe("− RWF 15,483");
    expect(formatSignedRWF(50_000, "in")).toBe("+ RWF 50,000");
    expect(formatSignedRWF(910_000, "out")).toBe("− RWF 910,000");
  });

  it("shows dates and periods", () => {
    expect(formatDate(new Date(Date.UTC(2026, 11, 5)))).toBe("5 Dec 2026");
    expect(periodLabel({ year: 2025, month: 3 })).toBe("March 2025");
    expect(initials("Ineza Kalisa")).toBe("IK");
  });

  it("reads typed amounts as whole francs only", () => {
    expect(parseAmount("50,000")).toBe(50_000);
    expect(parseAmount(" 50 000 ")).toBe(50_000);
    expect(parseAmount("50000.5")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});
