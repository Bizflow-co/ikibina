// Members page data. Admins only; always inside the caller's group.
import "server-only";
import { memberShares, pendingSummary } from "@/lib/money";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { getOpenCycle, ledgerSelect, toLedger } from "@/server/queries/ledger";

export async function listMembers(code: string) {
  const { organisation } = await requireOrgAdmin(code);
  const rows = await prisma.membership.findMany({
    where: { organisationId: organisation.id },
    orderBy: { memberNumber: "asc" },
    select: {
      id: true,
      role: true,
      status: true,
      memberNumber: true,
      user: { select: { name: true, phoneNumber: true } },
    },
  });
  return rows.map((m) => ({
    id: m.id,
    role: m.role,
    status: m.status,
    memberNumber: m.memberNumber,
    name: m.user.name,
    phone: m.user.phoneNumber,
  }));
}

export async function getMemberDetail(code: string, membershipId: string) {
  const { organisation } = await requireOrgAdmin(code);
  const m = await prisma.membership.findFirst({
    where: { id: membershipId, organisationId: organisation.id },
    select: {
      id: true,
      role: true,
      status: true,
      memberNumber: true,
      joinedOn: true,
      leftOn: true,
      openingShares: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phoneNumber: true,
          accounts: { where: { providerId: "credential" }, select: { id: true } },
          _count: { select: { memberships: true } },
        },
      },
    },
  });
  if (!m) return null;

  const cycle = await getOpenCycle(organisation.id);
  let shares: number | null = null;
  let pending = { count: 0, amount: 0 };
  if (cycle) {
    const [opening, deposits] = await Promise.all([
      prisma.cycleOpening.findFirst({
        where: { organisationId: organisation.id, cycleId: cycle.id, membershipId: m.id },
        select: { shares: true },
      }),
      prisma.transaction.findMany({
        where: { organisationId: organisation.id, membershipId: m.id, type: "DEPOSIT", period: { cycleId: cycle.id } },
        select: ledgerSelect,
      }),
    ]);
    const ledger = deposits.map(toLedger);
    // Reversals and reversed records are left out, so only counted deposits remain.
    shares = memberShares(
      opening?.shares ?? 0,
      ledger.filter((d) => d.reversesId === null && !d.isReversed),
    );
    pending = pendingSummary(ledger);
  }

  const recent = await prisma.transaction.findMany({
    where: { organisationId: organisation.id, membershipId: m.id },
    orderBy: [{ occurredOn: "desc" }, { recordedAt: "desc" }],
    take: 5,
    select: { id: true, occurredOn: true, ...ledgerSelect },
  });

  const email = m.user.email.endsWith("@phone.invalid") ? null : m.user.email;
  return {
    id: m.id,
    role: m.role,
    status: m.status,
    memberNumber: m.memberNumber,
    joinedOn: m.joinedOn,
    leftOn: m.leftOn,
    name: m.user.name,
    phone: m.user.phoneNumber,
    email,
    hasLogin: m.user.accounts.length > 0,
    /** Name, phone and email belong to the person, not the group. */
    inOtherGroups: m.user._count.memberships > 1,
    cycleName: cycle?.name ?? null,
    shares,
    pending,
    recent: recent.map((r) => ({ id: r.id, occurredOn: r.occurredOn, ...toLedger(r) })),
  };
}

export type MemberDetail = NonNullable<Awaited<ReturnType<typeof getMemberDetail>>>;
