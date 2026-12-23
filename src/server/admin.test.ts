// Super admin boundaries (CLAUDE.md rule 8) and who may create groups.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: { id: "u-1", name: "Someone", isSuperAdmin: false },
  auditQuery: null as Record<string, unknown> | null,
  createdOrgs: 0,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (p: string) => {
    throw new Error(`REDIRECT ${p}`);
  },
}));
vi.mock("@/server/access", () => ({
  requireUser: async () => state.user,
  requireSuperAdmin: async () => {
    if (!state.user.isSuperAdmin) throw new Error("NOT_FOUND");
    return state.user;
  },
}));
vi.mock("@/server/db", () => ({
  prisma: {
    auditLog: {
      findMany: async (q: Record<string, unknown>) => {
        state.auditQuery = q;
        return [];
      },
    },
    plan: { findFirst: async () => ({ id: "plan-free" }) },
    $transaction: async () => {
      state.createdOrgs += 1;
      return { code: "NEWGRP", organisationId: "org-new", chairmanMembershipId: "m-1" };
    },
  },
}));

const admin = await import("./admin");
const groups = await import("./groups");
const queries = await import("./queries/admin");

function groupForm(extra: Record<string, string> = {}) {
  const fd = new FormData();
  const all = { name: "New Group", code: "newgrp", start: "2027-01", monthlySaving: "20,000", loanRate: "5", lateSavingAmande: "1000", loanAmandeRate: "5", ...extra };
  for (const [k, v] of Object.entries(all)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  state.user = { id: "u-1", name: "Someone", isSuperAdmin: false };
  state.auditQuery = null;
  state.createdOrgs = 0;
});

describe("super admin pages and actions", () => {
  it("refuse everyone who is not the super admin", async () => {
    await expect(queries.listGroups()).rejects.toThrow("NOT_FOUND");
    await expect(queries.listPlans()).rejects.toThrow("NOT_FOUND");
    await expect(queries.listActivity()).rejects.toThrow("NOT_FOUND");
    await expect(admin.registerGroup({}, groupForm())).rejects.toThrow("NOT_FOUND");
    await expect(admin.setGroupPlan("org-a", "plan-free")).rejects.toThrow("NOT_FOUND");
    await expect(admin.updatePlan("plan-free", {}, new FormData())).rejects.toThrow("NOT_FOUND");
  });

  it("the activity log reads only group-level events, without names, amounts or before/after", async () => {
    state.user = { id: "u-super", name: "Site Admin", isSuperAdmin: true };
    await queries.listActivity();
    const q = state.auditQuery as { where: { action: { in: string[] } }; select: Record<string, unknown> };
    expect(q.where.action.in).not.toContain("transaction.create");
    expect(q.where.action.in).not.toContain("transaction.reverse");
    expect(q.where.action.in).not.toContain("membership.create");
    expect(q.where.action.in).not.toContain("user.update");
    expect(Object.keys(q.select).sort()).toEqual(["action", "createdAt", "id", "organisation"]);
  });
});

describe("creating a group at /orgs", () => {
  it("a signed-in person creates a group and is sent to it", async () => {
    await expect(groups.createGroup({}, groupForm())).rejects.toThrow("REDIRECT /org/NEWGRP");
    expect(state.createdOrgs).toBe(1);
  });

  it("the super admin cannot create a group as a member", async () => {
    state.user = { id: "u-super", name: "Site Admin", isSuperAdmin: true };
    const result = await groups.createGroup({}, groupForm());
    expect(result.error).toBeTruthy();
    expect(state.createdOrgs).toBe(0);
  });

  it("checks every field before saving", async () => {
    const result = await groups.createGroup({}, groupForm({ code: "a b", loanRate: "5.555", monthlySaving: "0", start: "" }));
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["code", "loanRate", "monthlySaving", "start"]);
    expect(state.createdOrgs).toBe(0);
  });
});
