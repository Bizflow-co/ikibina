// Tests for closing and reopening a month, with stand-ins for the session and database.
// The main check (BUILD-STEPS step 7): closing twice never charges interest twice.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodStatus, Role } from "@/generated/prisma/enums";

type P = { id: string; year: number; month: number; startsOn: Date; status: PeriodStatus };
type Pen = { id: string; periodId: string; membershipId: string; kind: string; amount: number; waivedAt: Date | null };

const state = vi.hoisted(() => ({
  role: "TREASURER" as Role,
  periods: [] as P[],
  pending: 0,
  /** Interest and loan amande that periodFacts reports for a month. */
  interest: 5_000,
  amande: 5_000,
  charges: new Map<string, Record<string, unknown>>(),
  penalties: [] as Pen[],
  audits: [] as Record<string, unknown>[],
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/access", () => ({
  requireOrgAdmin: async () => {
    if (state.role !== "CHAIRMAN" && state.role !== "TREASURER") throw new Error("NOT_FOUND");
    return {
      user: { id: "u-1", name: "Actor", isSuperAdmin: false },
      membership: { id: "m-actor", role: state.role, memberNumber: 1 },
      organisation: { id: "org-a", code: "GROUPA", name: "Group A" },
    };
  },
}));
vi.mock("@/server/record-core", () => ({
  FieldError: class FieldError extends Error {},
  insertRecord: vi.fn(),
  isUniqueError: () => false,
}));
vi.mock("@/server/close-core", () => ({
  loadCycle: async () => ({ periods: state.periods.map((p) => ({ ...p })) }),
  periodFacts: (data: { periods: P[] }, id: string) => ({
    period: data.periods.find((p) => p.id === id),
    pending: state.pending,
    loans: [
      {
        membershipId: "m-1",
        name: "Member 1",
        rateBp: 500,
        openingBalance: 100_000,
        loansOut: 0,
        base: 100_000,
        interest: state.interest,
        repayments: 0,
        interestPaid: 0,
        principalPaid: 0,
        closingBalance: 100_000 + state.interest,
        interestOwed: state.interest,
        amande: state.amande,
      },
    ],
    interestTotal: state.interest,
    amandeTotal: state.amande,
    cash: 0,
  }),
  cycleFacts: vi.fn(),
}));

let nextId = 0;
const tx = {
  cycle: { findFirst: async () => ({ id: "c-1" }) },
  period: {
    findMany: async () => state.periods.map((p) => ({ ...p })),
    updateMany: async ({ where, data }: { where: { id: string; status: PeriodStatus }; data: { status: PeriodStatus } }) => {
      const p = state.periods.find((x) => x.id === where.id && x.status === where.status);
      if (!p) return { count: 0 };
      p.status = data.status;
      return { count: 1 };
    },
  },
  interestCharge: {
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { organisationId_periodId_membershipId: { periodId: string; membershipId: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const k = `${where.organisationId_periodId_membershipId.periodId}/${where.organisationId_periodId_membershipId.membershipId}`;
      state.charges.set(k, state.charges.has(k) ? { ...state.charges.get(k), ...update } : create);
    },
  },
  penalty: {
    findMany: async ({ where }: { where: { periodId: string; kind: string } }) =>
      state.penalties
        .filter((p) => p.periodId === where.periodId && p.kind === where.kind && p.waivedAt === null)
        .map((p) => ({ ...p, payments: [] })),
    update: async ({ where }: { where: { id: string } }) => {
      state.penalties.find((p) => p.id === where.id)!.waivedAt = new Date();
    },
    create: async ({ data }: { data: Omit<Pen, "id" | "waivedAt"> }) => {
      const p = { ...data, id: `pen-${++nextId}`, waivedAt: null };
      state.penalties.push(p);
      return p;
    },
  },
  auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => void state.audits.push(data) },
};
vi.mock("@/server/db", () => ({ prisma: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } }));

const { closePeriod, reopenPeriod } = await import("./periods");

const month = (m: number, status: PeriodStatus): P => ({
  id: `p${m}`,
  year: 2025,
  month: m,
  startsOn: new Date(Date.UTC(2025, m - 1, 1)),
  status,
});

const activeLoanAmande = () => state.penalties.filter((p) => p.kind === "LOAN" && p.waivedAt === null);

beforeEach(() => {
  state.role = "TREASURER";
  state.periods = [month(1, "OPEN"), month(2, "OPEN")];
  state.pending = 0;
  state.interest = 5_000;
  state.amande = 5_000;
  state.charges = new Map();
  state.penalties = [];
  state.audits = [];
});

describe("closePeriod", () => {
  it("locks the month, saves interest and charges loan amande once", async () => {
    expect(await closePeriod("groupa", "p1")).toEqual({ ok: true });
    expect(state.periods[0]!.status).toBe("CLOSED");
    expect(state.charges.size).toBe(1);
    expect(state.charges.get("p1/m-1")).toMatchObject({ interest: 5_000 });
    expect(activeLoanAmande()).toHaveLength(1);
    expect(state.audits.at(-1)).toMatchObject({ action: "period.close", entityId: "p1" });
  });

  it("closing twice does not charge interest or amande twice", async () => {
    await closePeriod("groupa", "p1");
    const second = await closePeriod("groupa", "p1");
    expect(second.ok).toBe(false);
    expect(state.charges.size).toBe(1);
    expect(state.penalties).toHaveLength(1);
  });

  it("close, reopen, close again: still one interest row and one amande", async () => {
    await closePeriod("groupa", "p1");
    expect((await reopenPeriod("groupa", "p1", "Deposit was in the wrong month")).ok).toBe(true);
    expect(await closePeriod("groupa", "p1")).toEqual({ ok: true });
    expect(state.charges.size).toBe(1);
    expect(state.penalties).toHaveLength(1);
    expect(activeLoanAmande()[0]!.amount).toBe(5_000);
  });

  it("after a reopen that changes the amount, the old amande is waived and a new one charged", async () => {
    await closePeriod("groupa", "p1");
    await reopenPeriod("groupa", "p1", "A repayment was missing");
    state.interest = 4_000;
    state.amande = 0;
    expect(await closePeriod("groupa", "p1")).toEqual({ ok: true });
    expect(state.charges.size).toBe(1);
    expect(state.charges.get("p1/m-1")).toMatchObject({ interest: 4_000 });
    expect(activeLoanAmande()).toHaveLength(0);
    expect(state.penalties[0]!.waivedAt).not.toBeNull();
  });

  it("refuses pending records, months out of order and non-admins", async () => {
    state.pending = 1;
    expect((await closePeriod("groupa", "p1")).ok).toBe(false);
    state.pending = 0;
    expect((await closePeriod("groupa", "p2")).ok).toBe(false);
    expect(state.periods.every((p) => p.status === "OPEN")).toBe(true);
    state.role = "MEMBER";
    await expect(closePeriod("groupa", "p1")).rejects.toThrow();
  });
});

describe("reopenPeriod", () => {
  beforeEach(() => {
    state.periods = [month(1, "CLOSED"), month(2, "CLOSED"), month(3, "OPEN")];
  });

  it("reopens only the newest closed month and saves the reason", async () => {
    expect((await reopenPeriod("groupa", "p1", "Wrong month")).ok).toBe(false);
    expect((await reopenPeriod("groupa", "p2", "Wrong month")).ok).toBe(true);
    expect(state.periods[1]!.status).toBe("OPEN");
    expect(state.audits.at(-1)).toMatchObject({ action: "period.reopen", entityId: "p2", reason: "Wrong month" });
  });

  it("needs a reason", async () => {
    expect((await reopenPeriod("groupa", "p2", " ")).ok).toBe(false);
    expect(state.periods[1]!.status).toBe("CLOSED");
    expect(state.audits).toHaveLength(0);
  });
});
