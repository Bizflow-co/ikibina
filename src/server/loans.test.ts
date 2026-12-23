// Tests for the loan actions, with stand-ins for the session and database.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LoanRequestStatus, Role } from "@/generated/prisma/enums";

type Req = {
  id: string;
  organisationId: string;
  amount: number;
  status: LoanRequestStatus;
  membershipId: string;
  chairmanApprovedById: string | null;
  treasurerApprovedById: string | null;
  boardNote: string | null;
  membership: { role: Role };
};

const state = vi.hoisted(() => ({
  role: "CHAIRMAN" as Role,
  membershipId: "m-chair",
  userId: "u-chair",
  requests: [] as Req[],
  created: [] as Record<string, unknown>[],
  records: [] as Record<string, unknown>[],
  audits: [] as Record<string, unknown>[],
  cash: 1_000_000,
}));

const ctx = () => ({
  user: { id: state.userId, name: "Actor", isSuperAdmin: false },
  membership: { id: state.membershipId, role: state.role, memberNumber: 1 },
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
vi.mock("@/server/queries/loans", () => ({
  cashInCycle: async () => state.cash,
  settingsFor: () => null,
}));
vi.mock("@/server/queries/ledger", () => ({ ledgerSelect: {}, toLedger: (r: unknown) => r }));
vi.mock("@/server/record-core", () => ({
  FieldError: class FieldError extends Error {
    constructor(
      public field: string,
      message: string,
    ) {
      super(message);
    }
  },
  insertRecord: async (_tx: unknown, _ctx: unknown, r: Record<string, unknown>) => {
    state.records.push(r);
    return { id: "t-1" };
  },
  isUniqueError: () => false,
}));
vi.mock("@/server/db", () => {
  const tx = {
    membership: {
      findFirst: async ({ where }: { where: { id: string; organisationId: string } }) =>
        where.organisationId === "org-a" && ["m-chair", "m-treas", "m-member"].includes(where.id) ? { id: where.id } : null,
    },
    loanRequest: {
      // Always filtered by group: a request from another group is not found.
      findFirst: async ({ where }: { where: { id: string; organisationId: string } }) =>
        state.requests.find((r) => r.id === where.id && r.organisationId === where.organisationId) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; status: LoanRequestStatus }; data: Partial<Req> }) => {
        const r = state.requests.find((x) => x.id === where.id && x.status === where.status);
        if (!r) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.created.push(data);
        return { id: "lr-new", ...data };
      },
    },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => state.audits.push(data) },
  };
  return { prisma: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

const loans = await import("./loans");

function as(role: Role) {
  state.role = role;
  state.membershipId = { CHAIRMAN: "m-chair", TREASURER: "m-treas", SECRETARY: "m-sec", MEMBER: "m-member" }[role];
  state.userId = state.membershipId.replace("m-", "u-");
}

function request(over: Partial<Req> = {}): Req {
  const r: Req = {
    id: `lr-${state.requests.length + 1}`,
    organisationId: "org-a",
    amount: 200_000,
    status: "PENDING",
    membershipId: "m-member",
    chairmanApprovedById: null,
    treasurerApprovedById: null,
    boardNote: null,
    membership: { role: "MEMBER" },
    ...over,
  };
  state.requests.push(r);
  return r;
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const payoutForm = () =>
  form({ period: "p-dec", date: "2026-12-10", method: "CASH", reference: "", note: "", idempotencyKey: "6b2f1c9e-3d4a-4b5c-8d6e-7f8091a2b3c4" });

beforeEach(() => {
  as("CHAIRMAN");
  state.requests = [];
  state.created = [];
  state.records = [];
  state.audits = [];
  state.cash = 1_000_000;
});

describe("requesting", () => {
  it("a member asks for themselves, whatever the form says about others", async () => {
    as("MEMBER");
    expect(await loans.requestLoan("GROUPA", {}, form({ amount: "150,000" }))).toEqual({ ok: true });
    expect(state.created[0]).toMatchObject({ membershipId: "m-member", amount: 150_000 });
    expect(state.audits[0]).toMatchObject({ action: "loan.request" });

    const r = await loans.requestLoan("GROUPA", {}, form({ amount: "150,000", member: "m-treas" }));
    expect(r.error).toBeTruthy();
    expect(state.created).toHaveLength(1);
  });

  it("an admin may ask for another member of the group, not someone from elsewhere", async () => {
    expect(await loans.requestLoan("GROUPA", {}, form({ amount: "50000", member: "m-member" }))).toEqual({ ok: true });
    const r = await loans.requestLoan("GROUPA", {}, form({ amount: "50000", member: "m-elsewhere" }));
    expect(r.fieldErrors?.member).toBeTruthy();
  });
});

describe("approving", () => {
  it("needs both the Chairman and the Treasurer", async () => {
    const r = request();
    expect(await loans.approveLoan("GROUPA", r.id, "")).toEqual({ ok: true });
    expect(r.status).toBe("PENDING");
    expect(r.chairmanApprovedById).toBe("u-chair");

    const again = await loans.approveLoan("GROUPA", r.id, "");
    expect(again.ok).toBe(false);

    as("TREASURER");
    expect(await loans.approveLoan("GROUPA", r.id, "")).toEqual({ ok: true });
    expect(r.status).toBe("APPROVED");
    expect(state.audits.map((a) => a.action)).toEqual(["loan.approve", "loan.approve"]);
  });

  it("nobody approves their own loan, and a member cannot approve", async () => {
    const own = request({ membershipId: "m-chair", membership: { role: "CHAIRMAN" } });
    const r = await loans.approveLoan("GROUPA", own.id, "Board met on 20 December");
    expect(r.ok).toBe(false);
    expect(own.status).toBe("PENDING");

    as("MEMBER");
    await expect(loans.approveLoan("GROUPA", request().id, "")).rejects.toThrow();
  });

  it("the board decides an admin's own loan; the other admin records it with a note", async () => {
    const r = request({ membershipId: "m-treas", membership: { role: "TREASURER" } });
    const noNote = await loans.approveLoan("GROUPA", r.id, "");
    expect(noNote.ok).toBe(false);
    expect(r.status).toBe("PENDING");

    expect(await loans.approveLoan("GROUPA", r.id, "Board met on 20 December, 7 present")).toEqual({ ok: true });
    expect(r.status).toBe("APPROVED");
    expect(r.boardNote).toBe("Board met on 20 December, 7 present");
    expect(state.audits[0]).toMatchObject({ action: "loan.board-approve" });
  });

  it("cannot touch another group's request", async () => {
    const r = request({ organisationId: "org-b" });
    expect((await loans.approveLoan("GROUPA", r.id, "")).ok).toBe(false);
    expect((await loans.rejectLoan("GROUPA", r.id, "Not enough savings")).ok).toBe(false);
    expect(r.status).toBe("PENDING");
    expect(state.audits).toHaveLength(0);
  });
});

describe("rejecting and cancelling", () => {
  it("rejecting needs a reason", async () => {
    const r = request();
    expect((await loans.rejectLoan("GROUPA", r.id, "")).ok).toBe(false);
    expect(await loans.rejectLoan("GROUPA", r.id, "Too much this month")).toEqual({ ok: true });
    expect(r.status).toBe("REJECTED");
  });

  it("the borrower can cancel their own request, not someone else's", async () => {
    as("MEMBER");
    const mine = request();
    const theirs = request({ membershipId: "m-treas", membership: { role: "TREASURER" } });
    expect(await loans.cancelLoan("GROUPA", mine.id, "No longer needed")).toEqual({ ok: true });
    expect((await loans.cancelLoan("GROUPA", theirs.id, "No longer needed")).ok).toBe(false);
    expect(theirs.status).toBe("PENDING");
  });
});

describe("paying out", () => {
  it("only the Treasurer pays out, only an approved loan", async () => {
    const r = request({ status: "APPROVED" });
    expect((await loans.payOutLoan("GROUPA", r.id, {}, payoutForm())).error).toBeTruthy();
    as("TREASURER");
    const pending = request();
    expect((await loans.payOutLoan("GROUPA", pending.id, {}, payoutForm())).error).toBeTruthy();
    expect(state.records).toHaveLength(0);
  });

  it("refuses more than the cash the group holds", async () => {
    as("TREASURER");
    state.cash = 199_999;
    const r = request({ status: "APPROVED" });
    expect((await loans.payOutLoan("GROUPA", r.id, {}, payoutForm())).error).toBeTruthy();
    expect(r.status).toBe("APPROVED");
    expect(state.records).toHaveLength(0);
  });

  it("records a confirmed LOAN linked to the request", async () => {
    as("TREASURER");
    const r = request({ status: "APPROVED" });
    expect(await loans.payOutLoan("GROUPA", r.id, {}, payoutForm())).toEqual({ ok: true });
    expect(r.status).toBe("PAID_OUT");
    expect(state.records[0]).toMatchObject({ type: "LOAN", amount: 200_000, status: "CONFIRMED", loanRequestId: r.id, membershipId: "m-member" });
    expect(state.audits[0]).toMatchObject({ action: "loan.payout" });
  });
});
