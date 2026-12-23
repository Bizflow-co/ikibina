import { describe, expect, it } from "vitest";
import { closable, closeRefusal, cycleReady, monthNotOver, reopenable, reopenRefusal, type PeriodState } from "./period-policy";

const month = (m: number, status: "OPEN" | "CLOSED"): PeriodState => ({
  id: `p${m}`,
  year: 2025,
  month: m,
  startsOn: new Date(Date.UTC(2025, m - 1, 1)),
  status,
});

const now = new Date(Date.UTC(2025, 3, 15)); // 15 April 2025
const year = [month(1, "CLOSED"), month(2, "CLOSED"), month(3, "OPEN"), month(4, "OPEN"), month(5, "OPEN")];

describe("closing a month", () => {
  it("only the oldest open month that has started can close", () => {
    expect(closable(year, now)?.id).toBe("p3");
    expect(closeRefusal("TREASURER", year, "p3", 0, now)).toBeNull();
    expect(closeRefusal("TREASURER", year, "p4", 0, now)).toBe("not-next");
  });

  it("a month that has not started cannot close", () => {
    const later = [month(1, "CLOSED"), month(2, "CLOSED"), month(3, "CLOSED"), month(4, "CLOSED"), month(5, "OPEN")];
    expect(closable(later, now)).toBeNull();
    expect(closeRefusal("CHAIRMAN", later, "p5", 0, now)).toBe("not-next");
  });

  it("a closed month cannot be closed again", () => {
    expect(closeRefusal("CHAIRMAN", year, "p2", 0, now)).toBe("not-next");
  });

  it("refuses pending records and non-admins", () => {
    expect(closeRefusal("TREASURER", year, "p3", 2, now)).toBe("pending");
    expect(closeRefusal("MEMBER", year, "p3", 0, now)).toBe("not-admin");
  });

  it("warns while the month is not over", () => {
    expect(monthNotOver({ year: 2025, month: 4 }, now)).toBe(true);
    expect(monthNotOver({ year: 2025, month: 3 }, now)).toBe(false);
  });
});

describe("reopening a month", () => {
  it("only the newest closed month, with a reason", () => {
    expect(reopenable(year)?.id).toBe("p2");
    expect(reopenRefusal("CHAIRMAN", year, "p2", "Wrong deposit for Member 2")).toBeNull();
    expect(reopenRefusal("CHAIRMAN", year, "p1", "Wrong deposit")).toBe("not-latest");
    expect(reopenRefusal("CHAIRMAN", year, "p3", "Still open")).toBe("not-latest");
    expect(reopenRefusal("TREASURER", year, "p2", "  ")).toBe("reason");
    expect(reopenRefusal("MEMBER", year, "p2", "A good reason")).toBe("not-admin");
  });
});

describe("closing the cycle", () => {
  it("needs every month closed and nothing pending", () => {
    const all = [1, 2, 3].map((m) => month(m, "CLOSED"));
    expect(cycleReady(all, 0)).toBe(true);
    expect(cycleReady(all, 1)).toBe(false);
    expect(cycleReady(year, 0)).toBe(false);
    expect(cycleReady([], 0)).toBe(false);
  });
});
