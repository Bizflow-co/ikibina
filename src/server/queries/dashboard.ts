// Dashboard data for the group overview and a member's own overview. Totals use the
// same counted-record rules as every other page (lib/money/ledger.ts).
import "server-only";
import { countedTotalsBy, pendingSummary, sumRwf, totalsByType, wholePercent } from "@/lib/money";
import { requireMembership, requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { getOpenCycle, ledgerSelect, toLedger } from "@/server/queries/ledger";

const RECENT = 6;

async function cyclePeriods(organisationId: string, cycleId: string) {
  return prisma.period.findMany({
    where: { organisationId, cycleId },
    orderBy: [{ year: "asc" }, { month: "asc" }],
    select: { id: true, year: true, month: true, status: true },
  });
}

/** "Period 4 of 12": the first period that is still open, or the last one. */
function currentPeriod(periods: { status: string }[]): { number: number; of: number } | null {
  if (periods.length === 0) return null;
  const open = periods.findIndex((p) => p.status === "OPEN");
  return { number: (open === -1 ? periods.length - 1 : open) + 1, of: periods.length };
}

const recentSelect = {
  id: true,
  occurredOn: true,
  period: { select: { year: true, month: true } },
  membership: { select: { user: { select: { name: true } } } },
  ...ledgerSelect,
} as const;

type RecentRow = Awaited<ReturnType<typeof prisma.transaction.findMany<{ select: typeof recentSelect }>>>[number];

function toRecent(r: RecentRow) {
  return {
    id: r.id,
    occurredOn: r.occurredOn,
    period: r.period,
    memberName: r.membership?.user.name ?? null,
    ...toLedger(r),
  };
}

export type RecentRecord = ReturnType<typeof toRecent>;

/** The group overview. Chairman or Treasurer only. */
export async function getGroupDashboard(code: string) {
  const { organisation } = await requireOrgAdmin(code);
  const orgId = organisation.id;
  const cycle = await getOpenCycle(orgId);

  const [members, recent] = await Promise.all([
    prisma.membership.findMany({
      where: { organisationId: orgId, status: "ACTIVE" },
      orderBy: { memberNumber: "asc" },
      select: { id: true, role: true, memberNumber: true, user: { select: { name: true } } },
    }),
    prisma.transaction.findMany({
      where: { organisationId: orgId },
      orderBy: [{ recordedAt: "desc" }],
      take: RECENT,
      select: recentSelect,
    }),
  ]);

  if (!cycle) {
    return { organisation, cycle: null, members: members.length, recent: recent.map(toRecent) } as const;
  }

  const [periods, rows, openings] = await Promise.all([
    cyclePeriods(orgId, cycle.id),
    prisma.transaction.findMany({
      where: { organisationId: orgId, period: { cycleId: cycle.id } },
      select: { periodId: true, membershipId: true, ...ledgerSelect },
    }),
    prisma.cycleOpening.findMany({
      where: { organisationId: orgId, cycleId: cycle.id },
      select: { membershipId: true, shares: true },
    }),
  ]);

  const ledger = rows.map((r) => ({ ...toLedger(r), periodId: r.periodId, membershipId: r.membershipId }));
  const totals = totalsByType(ledger);
  const opening = new Map(openings.map((o) => [o.membershipId, o.shares]));
  const openingTotal = sumRwf(openings.map((o) => o.shares), "opening shares");

  const byPeriod = countedTotalsBy(
    ledger.map((r) => ({ ...r, key: r.periodId })),
    "DEPOSIT",
    periods.map((p) => p.id),
  );
  const byMember = countedTotalsBy(
    ledger.map((r) => ({ ...r, key: r.membershipId })),
    "DEPOSIT",
    members.map((m) => m.id),
  );

  const summary = members.map((m) => {
    const shares = sumRwf([opening.get(m.id) ?? 0, byMember.get(m.id) ?? 0], "member shares");
    const pending = ledger.filter((r) => r.membershipId === m.id && r.status === "PENDING").length;
    return { id: m.id, name: m.user.name, role: m.role, memberNumber: m.memberNumber, shares, pending };
  });
  const savingsHeld = sumRwf([openingTotal, totals.DEPOSIT], "savings held");

  return {
    organisation,
    cycle: { name: cycle.name },
    members: members.length,
    period: currentPeriod(periods),
    totals,
    pending: pendingSummary(ledger),
    savingsHeld,
    deposits: periods.map((p) => ({ year: p.year, month: p.month, amount: byPeriod.get(p.id) ?? 0 })),
    memberSummary: summary.map((s) => ({ ...s, percent: wholePercent(s.shares, savingsHeld) })),
    recent: recent.map(toRecent),
  } as const;
}

/** A member's own overview: only their own records, in their own group. */
export async function getMyDashboard(code: string) {
  const { user, organisation, membership } = await requireMembership(code);
  const orgId = organisation.id;
  const cycle = await getOpenCycle(orgId);

  const recent = await prisma.transaction.findMany({
    where: { organisationId: orgId, membershipId: membership.id },
    orderBy: [{ recordedAt: "desc" }],
    take: RECENT,
    select: recentSelect,
  });

  if (!cycle) {
    return { user, organisation, membership, cycle: null, recent: recent.map(toRecent) } as const;
  }

  const [periods, rows, opening] = await Promise.all([
    cyclePeriods(orgId, cycle.id),
    prisma.transaction.findMany({
      where: { organisationId: orgId, membershipId: membership.id, period: { cycleId: cycle.id } },
      select: { periodId: true, ...ledgerSelect },
    }),
    prisma.cycleOpening.findFirst({
      where: { organisationId: orgId, cycleId: cycle.id, membershipId: membership.id },
      select: { shares: true },
    }),
  ]);

  const ledger = rows.map((r) => ({ ...toLedger(r), key: r.periodId }));
  const totals = totalsByType(ledger);
  const byPeriod = countedTotalsBy(ledger, "DEPOSIT", periods.map((p) => p.id));
  const openingShares = opening?.shares ?? 0;

  return {
    user,
    organisation,
    membership,
    cycle: { name: cycle.name },
    period: currentPeriod(periods),
    openPeriods: periods.filter((p) => p.status === "OPEN"),
    openingShares,
    shares: sumRwf([openingShares, totals.DEPOSIT], "my shares"),
    savedThisCycle: totals.DEPOSIT,
    loansReceived: totals.LOAN,
    pending: pendingSummary(ledger.filter((r) => r.type === "DEPOSIT")),
    savedPeriods: periods.filter((p) => (byPeriod.get(p.id) ?? 0) > 0).length,
    deposits: periods.map((p) => ({ year: p.year, month: p.month, amount: byPeriod.get(p.id) ?? 0 })),
    recent: recent.map(toRecent),
  } as const;
}
