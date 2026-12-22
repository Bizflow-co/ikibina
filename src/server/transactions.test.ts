// Tests for the record actions, with stand-ins for the session and database.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { dateInPeriod, reverseRefusal, statusOnCreate, canConfirm } from "./transaction-policy";

const state = vi.hoisted(() => ({
  role: "TREASURER" as Role,
  periodStatus: "OPEN" as "OPEN" | "CLOSED",
  created: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
  createError: null as unknown,
  original: null as Record<string, unknown> | null,
  pendingRows: 1,
}));

const ctx = () => ({
  user: { id: "u-actor", name: "Actor", isSuperAdmin: false },
  membership: { id: "m-actor", role: state.role, memberNumber: 1 },
  organisation: { id: "org-a", code: "GROUPA", name: "Group A" },
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/access", () => ({
  requireOrgAdmin: async () => {
    if (state.role !== "CHAIRMAN" && state.role !== "TREASURER") throw new Error("NOT_FOUND");
    return ctx();
  },
  requireMembership: async () => ctx(),
}));
vi.mock("@/server/db", () => {
  const tx = {
    period: {
      findFirst: async ({ where }: { where: { id: string; organisationId: string } }) =>
        where.organisationId === "org-a" && where.id === "p-dec"
          ? { id: "p-dec", year: 2026, month: 12, status: state.periodStatus }
          : null,
    },
    membership: {
      findFirst: async ({ where }: { where: { id: string; organisationId: string } }) =>
        where.organisationId === "org-a" && ["m-actor", "m-other"].includes(where.id) ? { id: where.id } : null,
    },
    transaction: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (state.createError) throw state.createError;
        state.created.push(data);
        return { id: `t-${state.created.length}`, ...data };
      },
      findFirst: async () => state.original,
      updateMany: async () => ({ count: state.pendingRows }),
    },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => state.audits.push(data) },
  };
  return { prisma: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

const actions = await import("./transactions");

function form(values: Record<string, string>) {
  const fd = new FormData();
  const all = {
    type: "DEPOSIT",
    member: "m-other",
    period: "p-dec",
    amount: "50,000",
    date: "2026-12-10",
    method: "MOBILE_MONEY",
    reference: "",
    note: "",
    idempotencyKey: "6b2f1c9e-3d4a-4b5c-8d6e-7f8091a2b3c4",
    ...values,
  };
  for (const [k, v] of Object.entries(all)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  state.role = "TREASURER";
  state.periodStatus = "OPEN";
  state.created = [];
  state.audits = [];
  state.createError = null;
  state.original = null;
  state.pendingRows = 1;
});

describe("rules", () => {
  it("the Treasurer's own records count at once; others wait", () => {
    expect(statusOnCreate("TREASURER", "admin")).toBe("CONFIRMED");
    expect(statusOnCreate("CHAIRMAN", "admin")).toBe("PENDING");
    expect(statusOnCreate("TREASURER", "member")).toBe("PENDING");
    expect(statusOnCreate("MEMBER", "member")).toBe("PENDING");
  });

  it("only the Treasurer confirms", () => {
    expect(canConfirm("TREASURER")).toBe(true);
    expect(canConfirm("CHAIRMAN")).toBe(false);
    expect(canConfirm("SECRETARY")).toBe(false);
  });

  it("reverses only confirmed records, once, in an open period, by an admin", () => {
    const ok = { status: "CONFIRMED" as const, reversesId: null, isReversed: false };
    expect(reverseRefusal("CHAIRMAN", ok, "OPEN")).toBeNull();
    expect(reverseRefusal("MEMBER", ok, "OPEN")).toBe("not-admin");
    expect(reverseRefusal("TREASURER", { ...ok, status: "PENDING" }, "OPEN")).toBe("not-confirmed");
    expect(reverseRefusal("TREASURER", { ...ok, isReversed: true }, "OPEN")).toBe("already-reversed");
    expect(reverseRefusal("TREASURER", { ...ok, reversesId: "x" }, "OPEN")).toBe("is-reversal");
    expect(reverseRefusal("TREASURER", ok, "CLOSED")).toBe("period-closed");
  });

  it("keeps the date inside the period's month", () => {
    expect(dateInPeriod(new Date("2026-12-31T00:00:00Z"), { year: 2026, month: 12 })).toBe(true);
    expect(dateInPeriod(new Date("2027-01-01T00:00:00Z"), { year: 2026, month: 12 })).toBe(false);
  });
});

describe("recording", () => {
  it("saves a Treasurer's deposit as confirmed, with an audit row", async () => {
    await expect(actions.createTransaction("GROUPA", {}, form({}))).resolves.toEqual({ ok: true });
    expect(state.created[0]).toMatchObject({ status: "CONFIRMED", amount: 50_000, membershipId: "m-other", confirmedById: "u-actor" });
    expect(state.audits[0]).toMatchObject({ action: "transaction.create", organisationId: "org-a" });
  });

  it("saves a Chairman's deposit as pending", async () => {
    state.role = "CHAIRMAN";
    await actions.createTransaction("GROUPA", {}, form({}));
    expect(state.created[0]).toMatchObject({ status: "PENDING", confirmedById: null });
  });

  it("a member's saving is pending and always their own, whatever the form says", async () => {
    state.role = "MEMBER";
    await expect(actions.recordMySaving("GROUPA", {}, form({ member: "m-other", type: "BANK_CHARGE" }))).resolves.toEqual({ ok: true });
    expect(state.created[0]).toMatchObject({ status: "PENDING", membershipId: "m-actor", type: "DEPOSIT" });
  });

  it("a member cannot use the admin action", async () => {
    state.role = "MEMBER";
    await expect(actions.createTransaction("GROUPA", {}, form({}))).rejects.toThrow("NOT_FOUND");
    expect(state.created).toHaveLength(0);
  });

  it("a bank charge has no member", async () => {
    await actions.createTransaction("GROUPA", {}, form({ type: "BANK_CHARGE", member: "m-other" }));
    expect(state.created[0]).toMatchObject({ type: "BANK_CHARGE", membershipId: null });
  });

  it("refuses a closed period, a date outside the month, a bad amount and a member from elsewhere", async () => {
    state.periodStatus = "CLOSED";
    expect((await actions.createTransaction("GROUPA", {}, form({}))).fieldErrors?.period).toBeTruthy();
    state.periodStatus = "OPEN";
    expect((await actions.createTransaction("GROUPA", {}, form({ date: "2026-11-30" }))).fieldErrors?.date).toBeTruthy();
    expect((await actions.createTransaction("GROUPA", {}, form({ amount: "12.5" }))).fieldErrors?.amount).toBeTruthy();
    expect((await actions.createTransaction("GROUPA", {}, form({ amount: "0" }))).fieldErrors?.amount).toBeTruthy();
    expect((await actions.createTransaction("GROUPA", {}, form({ member: "m-group-b" }))).fieldErrors?.member).toBeTruthy();
    expect(state.created).toHaveLength(0);
  });

  it("a double click saves once: the second send hits the unique key and is treated as done", async () => {
    await actions.createTransaction("GROUPA", {}, form({}));
    state.createError = Object.assign(new Error("Unique constraint"), { code: "P2002" });
    await expect(actions.createTransaction("GROUPA", {}, form({}))).resolves.toEqual({ ok: true });
    expect(state.created).toHaveLength(1);
  });
});

describe("confirm, reject, reverse", () => {
  it("only the Treasurer can confirm or reject", async () => {
    state.role = "CHAIRMAN";
    expect((await actions.confirmTransaction("GROUPA", "t-1")).ok).toBe(false);
    expect((await actions.rejectTransaction("GROUPA", "t-1", "Not on statement")).ok).toBe(false);
  });

  it("confirms a pending record once", async () => {
    state.original = { id: "t-1", status: "PENDING", period: { status: "OPEN" } };
    expect(await actions.confirmTransaction("GROUPA", "t-1")).toEqual({ ok: true });
    expect(state.audits[0]).toMatchObject({ action: "transaction.confirm", after: { status: "CONFIRMED" } });
    state.pendingRows = 0; // someone else confirmed it first
    expect((await actions.confirmTransaction("GROUPA", "t-1")).ok).toBe(false);
  });

  it("rejecting needs a reason", async () => {
    state.original = { id: "t-1", status: "PENDING", period: { status: "OPEN" } };
    expect((await actions.rejectTransaction("GROUPA", "t-1", " ")).ok).toBe(false);
    expect((await actions.rejectTransaction("GROUPA", "t-1", "Payment not found")).ok).toBe(true);
  });

  it("reverses with a new record and leaves the original alone", async () => {
    state.role = "CHAIRMAN";
    state.original = {
      id: "t-9",
      type: "DEPOSIT",
      amount: 30_000,
      status: "CONFIRMED",
      reversesId: null,
      reversedBy: null,
      membershipId: "m-other",
      periodId: "p-dec",
      paymentMethod: "CASH",
      occurredOn: new Date("2026-12-06T00:00:00Z"),
      period: { status: "OPEN" },
    };
    const result = await actions.reverseTransaction("GROUPA", "t-9", "Wrong amount");
    expect(result.ok).toBe(true);
    expect(state.created[0]).toMatchObject({ reversesId: "t-9", type: "DEPOSIT", amount: 30_000, status: "CONFIRMED" });
    expect(state.audits[0]).toMatchObject({ action: "transaction.reverse", reason: "Wrong amount" });
  });

  it("refuses to reverse without a reason, twice, or in a closed period", async () => {
    const base = {
      id: "t-9", type: "DEPOSIT", amount: 30_000, status: "CONFIRMED", reversesId: null, reversedBy: null,
      membershipId: "m-other", periodId: "p-dec", paymentMethod: "CASH", occurredOn: new Date(), period: { status: "OPEN" },
    };
    state.original = base;
    expect((await actions.reverseTransaction("GROUPA", "t-9", "")).ok).toBe(false);
    state.original = { ...base, reversedBy: { id: "t-10" } };
    expect((await actions.reverseTransaction("GROUPA", "t-9", "Again")).ok).toBe(false);
    state.original = { ...base, period: { status: "CLOSED" } };
    expect((await actions.reverseTransaction("GROUPA", "t-9", "Late")).ok).toBe(false);
    expect(state.created).toHaveLength(0);
  });
});
