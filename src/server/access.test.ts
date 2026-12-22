// Tests for the permission helpers, with a small in-memory stand-in for the database
// and the session. Invented people only.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";

interface FakeMembership {
  id: string;
  userId: string;
  organisationId: string;
  role: Role;
  status: "ACTIVE" | "INACTIVE";
  memberNumber: number;
}

const db = vi.hoisted(() => {
  const organisations = [
    { id: "org-a", code: "GROUPA", name: "Group A" },
    { id: "org-b", code: "GROUPB", name: "Group B" },
  ];
  const users = [
    { id: "u-member-a1", name: "Member A1", isSuperAdmin: false },
    { id: "u-member-a2", name: "Member A2", isSuperAdmin: false },
    { id: "u-secretary-a", name: "Secretary A", isSuperAdmin: false },
    { id: "u-admin-a", name: "Admin A", isSuperAdmin: false },
    { id: "u-admin-b", name: "Admin B", isSuperAdmin: false },
    { id: "u-left-a", name: "Left A", isSuperAdmin: false },
    { id: "u-two-groups", name: "Two Groups", isSuperAdmin: false },
    { id: "u-super", name: "Site Admin", isSuperAdmin: true },
  ];
  const memberships: FakeMembership[] = [
    { id: "m-a1", userId: "u-member-a1", organisationId: "org-a", role: "MEMBER", status: "ACTIVE", memberNumber: 1 },
    { id: "m-a2", userId: "u-member-a2", organisationId: "org-a", role: "MEMBER", status: "ACTIVE", memberNumber: 2 },
    { id: "m-sec-a", userId: "u-secretary-a", organisationId: "org-a", role: "SECRETARY", status: "ACTIVE", memberNumber: 3 },
    { id: "m-admin-a", userId: "u-admin-a", organisationId: "org-a", role: "TREASURER", status: "ACTIVE", memberNumber: 4 },
    { id: "m-left-a", userId: "u-left-a", organisationId: "org-a", role: "MEMBER", status: "INACTIVE", memberNumber: 5 },
    { id: "m-two-a", userId: "u-two-groups", organisationId: "org-a", role: "MEMBER", status: "ACTIVE", memberNumber: 6 },
    { id: "m-admin-b", userId: "u-admin-b", organisationId: "org-b", role: "CHAIRMAN", status: "ACTIVE", memberNumber: 1 },
    { id: "m-b2", userId: "u-member-a2", organisationId: "org-b", role: "MEMBER", status: "ACTIVE", memberNumber: 2 },
    { id: "m-two-b", userId: "u-two-groups", organisationId: "org-b", role: "TREASURER", status: "ACTIVE", memberNumber: 3 },
  ];
  return { organisations, users, memberships, session: { userId: null as string | null } };
});

type MembershipWhere = {
  id?: string;
  userId?: string;
  organisationId?: string;
  status?: string;
  organisation?: { code?: string };
};

function matches(m: FakeMembership, where: MembershipWhere) {
  const org = db.organisations.find((o) => o.id === m.organisationId)!;
  return (
    (where.id === undefined || where.id === m.id) &&
    (where.userId === undefined || where.userId === m.userId) &&
    (where.organisationId === undefined || where.organisationId === m.organisationId) &&
    (where.status === undefined || where.status === m.status) &&
    (where.organisation?.code === undefined || where.organisation.code === org.code)
  );
}

function withOrg(m: FakeMembership) {
  const org = db.organisations.find((o) => o.id === m.organisationId)!;
  return { ...m, organisation: org };
}

const transactionFindMany = vi.fn(async () => []);

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: async () => (db.session.userId ? { user: { id: db.session.userId } } : null),
    },
  },
}));
vi.mock("@/server/db", () => ({
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => db.users.find((u) => u.id === where.id) ?? null,
    },
    membership: {
      findFirst: async ({ where }: { where: MembershipWhere }) => {
        const m = db.memberships.find((x) => matches(x, where));
        return m ? withOrg(m) : null;
      },
      findMany: async ({ where }: { where: MembershipWhere }) => db.memberships.filter((x) => matches(x, where)).map(withOrg),
    },
    transaction: { findMany: transactionFindMany },
  },
}));

const access = await import("@/server/access");
const { getMemberTransactions } = await import("@/server/queries/member-records");

function loginAs(userId: string | null) {
  db.session.userId = userId;
}

beforeEach(() => {
  transactionFindMany.mockClear();
  loginAs(null);
});

describe("requireUser", () => {
  it("sends logged-out visitors to /login", async () => {
    await expect(access.requireUser()).rejects.toThrow("REDIRECT /login");
  });
});

describe("a member cannot open another member's data", () => {
  it("lets a member read their own records", async () => {
    loginAs("u-member-a1");
    await expect(getMemberTransactions("GROUPA", "m-a1")).resolves.toEqual([]);
    expect(transactionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organisationId: "org-a", membershipId: "m-a1" } }),
    );
  });

  it("refuses another member of the same group, before any query runs", async () => {
    loginAs("u-member-a1");
    await expect(getMemberTransactions("GROUPA", "m-a2")).rejects.toThrow("NOT_FOUND");
    expect(transactionFindMany).not.toHaveBeenCalled();
  });

  it("refuses a secretary too: secretaries see only their own records", async () => {
    loginAs("u-secretary-a");
    await expect(getMemberTransactions("GROUPA", "m-a1")).rejects.toThrow("NOT_FOUND");
  });

  it("refuses a member id from another group, even through a group they belong to", async () => {
    loginAs("u-member-a2");
    await expect(getMemberTransactions("GROUPA", "m-b2")).rejects.toThrow("NOT_FOUND");
  });

  it("refuses a member who has left the group", async () => {
    loginAs("u-left-a");
    await expect(getMemberTransactions("GROUPA", "m-left-a")).rejects.toThrow("NOT_FOUND");
  });

  it("lets an admin of the same group read a member's records", async () => {
    loginAs("u-admin-a");
    await expect(getMemberTransactions("GROUPA", "m-a1")).resolves.toEqual([]);
  });
});

describe("an admin of group A cannot open group B", () => {
  it("refuses group B's pages", async () => {
    loginAs("u-admin-a");
    await expect(access.requireMembership("GROUPB")).rejects.toThrow("NOT_FOUND");
    await expect(access.requireOrgAdmin("GROUPB")).rejects.toThrow("NOT_FOUND");
  });

  it("refuses group B's member records", async () => {
    loginAs("u-admin-a");
    await expect(getMemberTransactions("GROUPB", "m-b2")).rejects.toThrow("NOT_FOUND");
    // Asking through their own group with a group B id does not work either.
    await expect(getMemberTransactions("GROUPA", "m-b2")).rejects.toThrow("NOT_FOUND");
    expect(transactionFindMany).not.toHaveBeenCalled();
  });

  it("still opens their own group, whatever the letter case in the address", async () => {
    loginAs("u-admin-a");
    const ctx = await access.requireOrgAdmin("groupa");
    expect(ctx.organisation.id).toBe("org-a");
  });

  it("refuses the admin pages to members and secretaries", async () => {
    loginAs("u-member-a1");
    await expect(access.requireOrgAdmin("GROUPA")).rejects.toThrow("NOT_FOUND");
    loginAs("u-secretary-a");
    await expect(access.requireOrgAdmin("GROUPA")).rejects.toThrow("NOT_FOUND");
  });

  it("uses the role from the group in the address, not from another group", async () => {
    loginAs("u-two-groups"); // MEMBER in A, TREASURER in B
    await expect(access.requireOrgAdmin("GROUPA")).rejects.toThrow("NOT_FOUND");
    await expect(access.requireOrgAdmin("GROUPB")).resolves.toMatchObject({ organisation: { id: "org-b" } });
  });
});

describe("the super admin cannot open member transactions", () => {
  it("refuses member records in every group", async () => {
    loginAs("u-super");
    await expect(getMemberTransactions("GROUPA", "m-a1")).rejects.toThrow("NOT_FOUND");
    await expect(getMemberTransactions("GROUPB", "m-b2")).rejects.toThrow("NOT_FOUND");
    expect(transactionFindMany).not.toHaveBeenCalled();
  });

  it("refuses group pages but opens /admin", async () => {
    loginAs("u-super");
    await expect(access.requireMembership("GROUPA")).rejects.toThrow("NOT_FOUND");
    await expect(access.requireSuperAdmin()).resolves.toMatchObject({ id: "u-super" });
  });

  it("refuses /admin to everyone else", async () => {
    loginAs("u-admin-a");
    await expect(access.requireSuperAdmin()).rejects.toThrow("NOT_FOUND");
  });
});

describe("where people go after login", () => {
  const user = (id: string) => db.users.find((u) => u.id === id)!;

  it.each([
    ["u-super", "/admin"],
    ["u-admin-a", "/org/GROUPA"],
    ["u-admin-b", "/org/GROUPB"],
    ["u-member-a1", "/my/GROUPA"],
    ["u-secretary-a", "/my/GROUPA"],
    ["u-two-groups", "/orgs"],
    ["u-left-a", "/orgs"],
  ])("%s goes to %s", async (id, path) => {
    await expect(access.landingPathFor(user(id))).resolves.toBe(path);
  });
});
