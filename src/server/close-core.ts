// Facts for closing a month or a cycle, read the same way by the preview pages and by
// the actions (inside their database transaction). All sums come from src/lib/money.
import "server-only";
import {
  amandeBalances,
  cashAvailable,
  closeCycle,
  isCounted,
  loanAccount,
  memberShares,
  netProfit,
  sumRwf,
  totalsByType,
  type AccountPeriod,
} from "@/lib/money";
import type { Tx } from "@/server/record-core";
import { settingsFor } from "@/server/queries/loans";
import { ledgerSelect, toLedger } from "@/server/queries/ledger";

/** Everything about one cycle that closing needs. */
export async function loadCycle(db: Tx, organisationId: string, cycleId: string) {
  const [cycle, periods, settings, records, openings, penalties, members] = await Promise.all([
    db.cycle.findFirstOrThrow({
      where: { id: cycleId, organisationId },
      select: { id: true, name: true, startsOn: true, endsOn: true, status: true, openingCash: true },
    }),
    db.period.findMany({
      where: { organisationId, cycleId },
      orderBy: [{ year: "asc" }, { month: "asc" }],
      select: { id: true, year: true, month: true, startsOn: true, status: true, closedAt: true },
    }),
    db.organisationSettings.findMany({
      where: { organisationId },
      orderBy: { startsOn: "asc" },
      select: { startsOn: true, loanRateBp: true, loanAmandeRateBp: true, lateSavingAmande: true, monthlySaving: true },
    }),
    db.transaction.findMany({
      where: { organisationId, period: { cycleId } },
      select: { periodId: true, membershipId: true, penaltyId: true, ...ledgerSelect },
    }),
    db.cycleOpening.findMany({
      where: { organisationId, cycleId },
      select: { membershipId: true, shares: true, loanBalance: true, interestOwed: true },
    }),
    db.penalty.findMany({
      where: { organisationId, period: { cycleId } },
      select: { id: true, periodId: true, membershipId: true, kind: true, amount: true, waivedAt: true },
    }),
    db.membership.findMany({
      where: { organisationId },
      orderBy: { memberNumber: "asc" },
      select: { id: true, status: true, joinedOn: true, memberNumber: true, user: { select: { name: true } } },
    }),
  ]);
  const ledger = records.map((r) => ({ ...toLedger(r), periodId: r.periodId, membershipId: r.membershipId, penaltyId: r.penaltyId }));
  const account: AccountPeriod[] = periods.map((p) => {
    const s = settingsFor(settings, p.startsOn);
    return { id: p.id, rateBp: s?.loanRateBp ?? 0, amandeRateBp: s?.loanAmandeRateBp ?? 0 };
  });
  return {
    cycle,
    periods,
    settings,
    account,
    ledger,
    opening: new Map(openings.map((o) => [o.membershipId, o])),
    penalties,
    members,
  };
}

export type CycleData = Awaited<ReturnType<typeof loadCycle>>;

function loanOf(data: CycleData, membershipId: string, upTo: number) {
  const o = data.opening.get(membershipId);
  return loanAccount(
    data.account.slice(0, upTo + 1),
    data.ledger.filter((r) => r.membershipId === membershipId),
    { balance: o?.loanBalance ?? 0, interestOwed: o?.interestOwed ?? 0 },
  );
}

/** Members who take part in the cycle: an opening row, a record or an amande. */
function cycleMembers(data: CycleData) {
  const ids = new Set<string>([
    ...data.opening.keys(),
    ...data.ledger.flatMap((r) => (r.membershipId ? [r.membershipId] : [])),
    ...data.penalties.map((p) => p.membershipId),
  ]);
  return data.members.filter((m) => ids.has(m.id) || m.status === "ACTIVE");
}

// ─── Closing a month ────────────────────────────────────────────────────

export function periodFacts(data: CycleData, periodId: string) {
  const index = data.periods.findIndex((p) => p.id === periodId);
  if (index < 0) throw new Error("period not in cycle");
  const period = data.periods[index]!;
  const account = data.account[index]!;
  const rules = settingsFor(data.settings, period.startsOn);
  const monthlySaving = rules?.monthlySaving ?? 0;
  const monthEnd = new Date(Date.UTC(period.year, period.month, 0));
  const inMonth = data.ledger.filter((r) => r.periodId === periodId);

  const loans = cycleMembers(data).flatMap((m) => {
    const ledger = loanOf(data, m.id, index);
    const month = ledger.months[index]!;
    const openingBalance = index === 0 ? (data.opening.get(m.id)?.loanBalance ?? 0) : ledger.months[index - 1]!.balance;
    if (openingBalance === 0 && month.loansOut === 0 && month.repayment === 0) return [];
    return [
      {
        membershipId: m.id,
        name: m.user.name,
        rateBp: account.rateBp,
        openingBalance,
        loansOut: month.loansOut,
        base: month.base,
        interest: month.interest,
        repayments: month.repayment,
        interestPaid: month.interestPaid,
        principalPaid: month.principalPaid,
        closingBalance: month.balance,
        interestOwed: month.interestOwed,
        amande: month.amande,
      },
    ];
  });

  const missing = data.members
    .filter((m) => m.status === "ACTIVE" && m.joinedOn <= monthEnd)
    .flatMap((m) => {
      const saved = sumRwf(
        inMonth.filter((r) => r.membershipId === m.id && r.type === "DEPOSIT" && isCounted(r)).map((r) => r.amount),
        "saved",
      );
      return saved < monthlySaving ? [{ membershipId: m.id, name: m.user.name, saved, short: monthlySaving - saved }] : [];
    });

  const upTo = new Set(data.periods.slice(0, index + 1).map((p) => p.id));
  return {
    period,
    monthlySaving,
    lateSavingAmande: rules?.lateSavingAmande ?? 0,
    pending: inMonth.filter((r) => r.status === "PENDING").length,
    loans,
    missing,
    interestTotal: sumRwf(loans.map((l) => l.interest), "interest"),
    amandeTotal: sumRwf(loans.map((l) => l.amande), "loan amande"),
    cash: cashAvailable(
      data.ledger.filter((r) => upTo.has(r.periodId)),
      data.cycle.openingCash,
    ),
  };
}

// ─── Closing a cycle ────────────────────────────────────────────────────

export function cycleFacts(data: CycleData) {
  const last = data.periods.length - 1;
  const people = cycleMembers(data);
  const accounts = people.map((m) => {
    const mine = data.ledger.filter((r) => r.membershipId === m.id);
    const loan = last >= 0 ? loanOf(data, m.id, last).totals : null;
    const amande = amandeBalances(
      data.penalties.filter((p) => p.membershipId === m.id).map((p) => ({ id: p.id, amount: p.amount, waived: p.waivedAt !== null })),
      mine.filter((r) => r.type === "AMANDE"),
    );
    return {
      id: m.id,
      name: m.user.name,
      status: m.status,
      shares: memberShares(
        data.opening.get(m.id)?.shares ?? 0,
        mine.filter((r) => r.type === "DEPOSIT" && r.reversesId === null && !r.isReversed),
      ),
      loanBalance: loan?.balance ?? 0,
      interestOwed: Math.max(0, loan?.interestOwed ?? 0),
      interestPaid: loan?.interestPaid ?? 0,
      amandeOwed: amande.owed,
    };
  });
  const totals = totalsByType(data.ledger);
  const profit = {
    interestReceived: sumRwf(accounts.map((a) => a.interestPaid), "interest received"),
    amandeReceived: totals.AMANDE,
    bankCharges: totals.BANK_CHARGE,
  };
  const net = netProfit(profit);
  const rows = net < 0 ? [] : closeCycle(net, accounts);
  const names = new Map(accounts.map((a) => [a.id, a]));
  return {
    profit,
    net,
    rows: rows.map((r) => ({ ...r, name: names.get(r.id)!.name, status: names.get(r.id)!.status })),
    pending: data.ledger.filter((r) => r.status === "PENDING").length,
    cash: cashAvailable(data.ledger, data.cycle.openingCash),
  };
}
