// Data for the Periods page: the months of the open cycle, the preview for closing the
// next month, the cycle-close preview and the payouts of the last closed cycle.
// Chairman and Treasurer only, always inside their own group.
import "server-only";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { cycleFacts, loadCycle, periodFacts } from "@/server/close-core";
import { closable, cycleReady, monthNotOver, reopenable } from "@/server/period-policy";

/** Payouts of the newest closed cycle, with whether each one is recorded. */
async function lastPayouts(organisationId: string) {
  const cycle = await prisma.cycle.findFirst({
    where: { organisationId, status: "CLOSED" },
    orderBy: { startsOn: "desc" },
    select: {
      id: true,
      name: true,
      profitShares: {
        orderBy: { membership: { memberNumber: "asc" } },
        select: {
          id: true,
          netPayout: true,
          credit: true,
          membership: { select: { user: { select: { name: true } } } },
          // A payout counts once it is pending or confirmed and not reversed.
          payouts: {
            where: { type: "PAYOUT", status: { in: ["PENDING", "CONFIRMED"] }, reversesId: null, reversedBy: { is: null } },
            select: { id: true },
          },
        },
      },
    },
  });
  if (!cycle) return null;
  return {
    name: cycle.name,
    rows: cycle.profitShares.map((s) => ({
      id: s.id,
      name: s.membership.user.name,
      amount: s.netPayout,
      credit: s.credit,
      paid: s.payouts.length > 0,
    })),
  };
}

export async function getPeriodsPage(code: string) {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  const [open, payouts] = await Promise.all([
    prisma.cycle.findFirst({
      where: { organisationId: orgId, status: "OPEN" },
      orderBy: { startsOn: "desc" },
      select: { id: true },
    }),
    lastPayouts(orgId),
  ]);
  if (!open) return { ctx, cycle: null, payouts } as const;

  const data = await loadCycle(prisma, orgId, open.id);
  const now = new Date();
  const next = closable(data.periods, now);
  const latest = reopenable(data.periods);
  const cycle = cycleFacts(data);
  const preview = next ? periodFacts(data, next.id) : null;

  return {
    ctx,
    payouts,
    cycle: {
      id: data.cycle.id,
      name: data.cycle.name,
      months: data.periods.map((p) => ({
        id: p.id,
        year: p.year,
        month: p.month,
        status: p.status,
        closedAt: p.closedAt,
        started: p.startsOn <= now,
        closable: p.id === next?.id,
        reopenable: p.id === latest?.id,
      })),
      preview: preview && { ...preview, notOver: monthNotOver(preview.period, now) },
      facts: cycle,
      ready: cycleReady(data.periods, cycle.pending),
      openPeriods: data.periods.filter((p) => p.status === "OPEN").map(({ id, year, month }) => ({ id, year, month })),
    },
  } as const;
}
