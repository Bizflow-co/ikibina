// Super admin data: groups, plans and totals. Never one member's records (CLAUDE.md rule 8):
// money is only ever summed per group, and the activity log shows group-level events
// without names, amounts or before/after values.
import "server-only";
import { sumRwf } from "@/lib/money";
import { requireSuperAdmin } from "@/server/access";
import { prisma } from "@/server/db";

export async function listGroups() {
  await requireSuperAdmin();
  const [orgs, members, openings, deposits] = await Promise.all([
    prisma.organisation.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        createdAt: true,
        subscriptions: {
          where: { status: "ACTIVE" },
          orderBy: { startsOn: "desc" },
          take: 1,
          select: { plan: { select: { id: true, name: true, maxMembers: true } } },
        },
      },
    }),
    prisma.membership.groupBy({ by: ["organisationId"], where: { status: "ACTIVE" }, _count: { _all: true } }),
    // Savings held = opening shares + counted savings in each group's open cycle.
    prisma.cycleOpening.groupBy({
      by: ["organisationId"],
      where: { cycle: { status: "OPEN" } },
      _sum: { shares: true },
    }),
    prisma.transaction.groupBy({
      by: ["organisationId"],
      where: {
        type: "DEPOSIT",
        status: "CONFIRMED",
        reversesId: null,
        reversedBy: { is: null },
        period: { cycle: { status: "OPEN" } },
      },
      _sum: { amount: true },
    }),
  ]);

  const byOrg = <T extends { organisationId: string }>(rows: T[]) => new Map(rows.map((r) => [r.organisationId, r]));
  const memberMap = byOrg(members);
  const openingMap = byOrg(openings);
  const depositMap = byOrg(deposits);

  return orgs.map((o) => ({
    id: o.id,
    code: o.code,
    name: o.name,
    status: o.status,
    createdAt: o.createdAt,
    plan: o.subscriptions[0]?.plan ?? null,
    activeMembers: memberMap.get(o.id)?._count._all ?? 0,
    savingsHeld: sumRwf(
      [openingMap.get(o.id)?._sum.shares ?? 0, depositMap.get(o.id)?._sum.amount ?? 0],
      "savings held",
    ),
  }));
}

export type AdminGroup = Awaited<ReturnType<typeof listGroups>>[number];

export async function listPlans() {
  await requireSuperAdmin();
  const plans = await prisma.plan.findMany({
    orderBy: [{ pricePerMonth: "asc" }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      pricePerMonth: true,
      maxMembers: true,
      active: true,
      _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } },
    },
  });
  return plans.map(({ _count, ...p }) => ({ ...p, groups: _count.subscriptions }));
}

/** Only these events are shown. Each is about a whole group, not one member's money. */
export const ADMIN_ACTIVITY = [
  "organisation.create",
  "organisation.seed",
  "organisation.archive",
  "subscription.change",
  "plan.update",
  "settings.update",
  "period.close",
  "period.reopen",
  "cycle.close",
] as const;

export async function listActivity(limit = 50) {
  await requireSuperAdmin();
  const rows = await prisma.auditLog.findMany({
    where: { action: { in: [...ADMIN_ACTIVITY] } },
    orderBy: { createdAt: "desc" },
    take: limit,
    // No actor, no before/after, no reason: those can hold personal or money details.
    select: { id: true, action: true, createdAt: true, organisation: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action as (typeof ADMIN_ACTIVITY)[number],
    createdAt: r.createdAt,
    groupName: r.organisation?.name ?? null,
  }));
}
