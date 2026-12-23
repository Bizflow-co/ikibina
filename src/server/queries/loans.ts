// Loan and amande data. Group-wide data is for the Chairman and Treasurer; a member
// gets only their own account. Always inside the caller's group.
import "server-only";
import {
  amandeBalances,
  cashAvailable,
  loanAccount,
  memberShares,
  type AccountPeriod,
  type LoanLedger,
} from "@/lib/money";
import { requireMembership, requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { getOpenCycle, ledgerSelect, toLedger } from "@/server/queries/ledger";

type Settings = { startsOn: Date; loanRateBp: number; loanAmandeRateBp: number | null; lateSavingAmande: number; monthlySaving: number };

/** The settings in force for a month: the newest version that started on or before it. */
export function settingsFor(all: readonly Settings[], startsOn: Date): Settings | null {
  let found: Settings | null = null;
  for (const s of all) if (s.startsOn <= startsOn && (!found || s.startsOn > found.startsOn)) found = s;
  return found ?? all[0] ?? null;
}

async function listSettings(organisationId: string) {
  return prisma.organisationSettings.findMany({
    where: { organisationId },
    orderBy: { startsOn: "asc" },
    select: { startsOn: true, loanRateBp: true, loanAmandeRateBp: true, lateSavingAmande: true, monthlySaving: true },
  });
}

/**
 * The open cycle's months that have started (today or earlier), oldest first, with the
 * rates in force. Interest is never charged for a month that has not begun.
 */
async function startedPeriods(organisationId: string, cycleId: string) {
  const [periods, settings] = await Promise.all([
    prisma.period.findMany({
      where: { organisationId, cycleId },
      orderBy: [{ year: "asc" }, { month: "asc" }],
      select: { id: true, year: true, month: true, startsOn: true, status: true },
    }),
    listSettings(organisationId),
  ]);
  const today = new Date();
  const started = periods.filter((p) => p.startsOn <= today);
  const account: AccountPeriod[] = started.map((p) => {
    const s = settingsFor(settings, p.startsOn);
    return { id: p.id, rateBp: s?.loanRateBp ?? 0, amandeRateBp: s?.loanAmandeRateBp ?? 0 };
  });
  return { periods, started, account, settings };
}

const recordSelect = { periodId: true, membershipId: true, penaltyId: true, ...ledgerSelect } as const;

/** Everything about loans and amande for one cycle, before it is cut down per viewer. */
async function cycleLoanData(organisationId: string, cycle: { id: string; openingCash: number }) {
  const [{ periods, started, account, settings }, records, openings, penalties] = await Promise.all([
    startedPeriods(organisationId, cycle.id),
    prisma.transaction.findMany({
      where: { organisationId, period: { cycleId: cycle.id } },
      select: recordSelect,
    }),
    prisma.cycleOpening.findMany({
      where: { organisationId, cycleId: cycle.id },
      select: { membershipId: true, shares: true, loanBalance: true, interestOwed: true },
    }),
    prisma.penalty.findMany({
      where: { organisationId, period: { cycleId: cycle.id } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        membershipId: true,
        kind: true,
        amount: true,
        reason: true,
        waivedAt: true,
        waiveReason: true,
        createdAt: true,
        period: { select: { year: true, month: true } },
      },
    }),
  ]);
  const ledger = records.map((r) => ({ ...toLedger(r), periodId: r.periodId, membershipId: r.membershipId, penaltyId: r.penaltyId }));
  const opening = new Map(openings.map((o) => [o.membershipId, o]));
  return { periods, started, account, settings, ledger, opening, penalties, cash: cashAvailable(ledger, cycle.openingCash) };
}

function memberAccount(
  data: Awaited<ReturnType<typeof cycleLoanData>>,
  membershipId: string,
): { loan: LoanLedger; shares: number; amande: ReturnType<typeof amandeBalances> } {
  const mine = data.ledger.filter((r) => r.membershipId === membershipId);
  const o = data.opening.get(membershipId);
  const loan = loanAccount(data.account, mine, { balance: o?.loanBalance ?? 0, interestOwed: o?.interestOwed ?? 0 });
  const shares = memberShares(
    o?.shares ?? 0,
    mine.filter((r) => r.type === "DEPOSIT" && r.reversesId === null && !r.isReversed),
  );
  const amande = amandeBalances(
    data.penalties
      .filter((p) => p.membershipId === membershipId)
      .map((p) => ({ id: p.id, amount: p.amount, waived: p.waivedAt !== null })),
    mine.filter((r) => r.type === "AMANDE"),
  );
  return { loan, shares, amande };
}

/** Loan amande worked out for months that are still open; it is charged when they close (step 7). */
function openMonthLoanAmande(data: Awaited<ReturnType<typeof cycleLoanData>>, loan: LoanLedger): number {
  return loan.months.reduce((sum, m, i) => (data.started[i]?.status === "OPEN" ? sum + m.amande : sum), 0);
}

const requestSelect = {
  id: true,
  amount: true,
  purpose: true,
  status: true,
  requestedAt: true,
  chairmanApprovedAt: true,
  treasurerApprovedAt: true,
  boardNote: true,
  decisionNote: true,
  membershipId: true,
  membership: { select: { role: true, memberNumber: true, user: { select: { name: true } } } },
  chairmanApprovedBy: { select: { name: true } },
  treasurerApprovedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
} as const;

/** The whole group's loans page. Chairman or Treasurer only. */
export async function getGroupLoans(code: string) {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  const cycle = await prisma.cycle.findFirst({
    where: { organisationId: orgId, status: "OPEN" },
    orderBy: { startsOn: "desc" },
    select: { id: true, name: true, openingCash: true },
  });
  const [members, requests] = await Promise.all([
    prisma.membership.findMany({
      where: { organisationId: orgId },
      orderBy: { memberNumber: "asc" },
      select: { id: true, role: true, status: true, memberNumber: true, user: { select: { name: true } } },
    }),
    prisma.loanRequest.findMany({
      where: { organisationId: orgId },
      orderBy: { requestedAt: "desc" },
      take: 50,
      select: requestSelect,
    }),
  ]);
  if (!cycle) return { ctx, cycle: null, members, requests } as const;

  const data = await cycleLoanData(orgId, cycle);
  const accounts = members.map((m) => {
    const a = memberAccount(data, m.id);
    return {
      id: m.id,
      name: m.user.name,
      role: m.role,
      status: m.status,
      memberNumber: m.memberNumber,
      shares: a.shares,
      ...a.loan.totals,
      amandeOwed: a.amande.owed,
      amandePaid: a.amande.paid,
      loanAmandeOpen: openMonthLoanAmande(data, a.loan),
    };
  });
  const sum = (k: "principalOwed" | "interestOwed" | "interestPaid" | "amandeOwed" | "amandePaid" | "balance" | "loanAmandeOpen") =>
    accounts.reduce((n, a) => n + Math.max(0, a[k]), 0);

  const names = new Map(members.map((m) => [m.id, m.user.name]));
  return {
    ctx,
    cycle,
    members,
    requests,
    cash: data.cash,
    accounts,
    totals: {
      principalOwed: sum("principalOwed"),
      interestOwed: sum("interestOwed"),
      interestPaid: accounts.reduce((n, a) => n + a.interestPaid, 0),
      amandeOwed: sum("amandeOwed"),
      amandePaid: accounts.reduce((n, a) => n + a.amandePaid, 0),
      loanAmandeOpen: sum("loanAmandeOpen"),
    },
    penalties: data.penalties.map((p) => {
      const b = amandeBalances(
        [{ id: p.id, amount: p.amount, waived: p.waivedAt !== null }],
        data.ledger.filter((r) => r.penaltyId === p.id),
      ).penalties[0]!;
      return { ...p, memberName: names.get(p.membershipId) ?? "", ...b };
    }),
    openPeriods: data.periods.filter((p) => p.status === "OPEN").map(({ id, year, month }) => ({ id, year, month })),
    lateSavingAmande: settingsFor(data.settings, new Date())?.lateSavingAmande ?? 0,
  } as const;
}

/** One member's month-by-month loan history, for an admin. */
export async function getMemberLoanHistory(code: string, membershipId: string) {
  const ctx = await requireOrgAdmin(code);
  return loanHistory(ctx.organisation.id, membershipId);
}

async function loanHistory(organisationId: string, membershipId: string) {
  const member = await prisma.membership.findFirst({
    where: { id: membershipId, organisationId },
    select: { id: true, user: { select: { name: true } } },
  });
  if (!member) return null;
  const cycle = await getOpenCycle(organisationId);
  if (!cycle) return { name: member.user.name, months: [] };
  const full = await prisma.cycle.findFirstOrThrow({ where: { id: cycle.id }, select: { id: true, openingCash: true } });
  const data = await cycleLoanData(organisationId, full);
  const { loan } = memberAccount(data, member.id);
  return {
    name: member.user.name,
    months: loan.months.map((m, i) => ({ ...m, period: data.started[i]!, rateBp: data.account[i]!.rateBp })),
  };
}

/** A member's own loans page: their account, their requests, nothing about anyone else. */
export async function getMyLoans(code: string) {
  const ctx = await requireMembership(code);
  const orgId = ctx.organisation.id;
  const requests = await prisma.loanRequest.findMany({
    where: { organisationId: orgId, membershipId: ctx.membership.id },
    orderBy: { requestedAt: "desc" },
    take: 20,
    select: requestSelect,
  });
  const cycle = await prisma.cycle.findFirst({
    where: { organisationId: orgId, status: "OPEN" },
    orderBy: { startsOn: "desc" },
    select: { id: true, name: true, openingCash: true },
  });
  if (!cycle) return { ctx, cycle: null, requests } as const;
  const data = await cycleLoanData(orgId, cycle);
  const a = memberAccount(data, ctx.membership.id);
  return {
    ctx,
    cycle,
    requests,
    shares: a.shares,
    totals: {
      ...a.loan.totals,
      amandeOwed: a.amande.owed,
      amandePaid: a.amande.paid,
      loanAmandeOpen: openMonthLoanAmande(data, a.loan),
    },
    months: a.loan.months.map((m, i) => ({ ...m, period: data.started[i]! })),
  } as const;
}

/** Cash available in the open cycle, read inside a transaction before a payout. */
export async function cashInCycle(tx: Pick<typeof prisma, "transaction" | "cycle">, organisationId: string) {
  const cycle = await tx.cycle.findFirst({
    where: { organisationId, status: "OPEN" },
    orderBy: { startsOn: "desc" },
    select: { id: true, openingCash: true },
  });
  if (!cycle) return 0;
  const rows = await tx.transaction.findMany({
    where: { organisationId, period: { cycleId: cycle.id } },
    select: ledgerSelect,
  });
  return cashAvailable(rows.map(toLedger), cycle.openingCash);
}
