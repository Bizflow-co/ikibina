"use server";
// Closing and reopening a month, closing the cycle and paying members out (step 7).
// Each action checks login, group and role on the server, and writes its changes and
// an audit row in one database transaction (CLAUDE.md rules 3, 5, 6 and 7).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { closeTotals } from "@/lib/money";
import { cycleEnd, cycleMonths, cycleName } from "@/lib/groups";
import { en } from "@/messages/en";
import { requireOrgAdmin, type MembershipContext } from "@/server/access";
import { prisma } from "@/server/db";
import { cycleFacts, loadCycle, periodFacts } from "@/server/close-core";
import { closeRefusal, cycleReady, reopenRefusal } from "@/server/period-policy";
import { FieldError, insertRecord, isUniqueError, type RecordField, type Tx } from "@/server/record-core";

const t = en.periods;
const e = t.errors;

export interface PeriodActionResult {
  ok: boolean;
  error?: string;
}

export interface PayoutFormState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<RecordField, string>>;
}

/** A refusal the person can act on, shown as the form's error. */
class Refused extends Error {}

function failure(error: unknown, what: string): string {
  if (error instanceof Refused) return error.message;
  console.error(`${what} failed`, error);
  return e.unknown;
}

function refresh(code: string) {
  revalidatePath(`/org/${code.toUpperCase()}`, "layout");
  revalidatePath(`/my/${code.toUpperCase()}`, "layout");
}

const idSchema = z.string().min(1).max(64);

async function openCycleId(tx: Tx, organisationId: string) {
  const cycle = await tx.cycle.findFirst({
    where: { organisationId, status: "OPEN" },
    orderBy: { startsOn: "desc" },
    select: { id: true },
  });
  if (!cycle) throw new Refused(e.noCycle);
  return cycle.id;
}

async function audit(
  tx: Tx,
  ctx: MembershipContext,
  action: string,
  entityType: string,
  entityId: string,
  before: object | null,
  after: object,
  reason: string | null = null,
) {
  await tx.auditLog.create({
    data: {
      organisationId: ctx.organisation.id,
      actorId: ctx.user.id,
      action,
      entityType,
      entityId,
      ...(before ? { before } : {}),
      after,
      reason,
    },
  });
}

// ─── Close a month ──────────────────────────────────────────────────────

/**
 * Locks the month, saves each member's interest for it and charges loan amande.
 * The lock only works on an open month, and interest has one row per member per
 * month, so closing twice never charges twice.
 */
export async function closePeriod(code: string, periodId: string): Promise<PeriodActionResult> {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  try {
    await prisma.$transaction(async (tx) => {
      const data = await loadCycle(tx, orgId, await openCycleId(tx, orgId));
      const id = idSchema.parse(periodId);
      if (!data.periods.some((p) => p.id === id)) throw new Refused(e.notFound);
      const facts = periodFacts(data, id);
      const refusal = closeRefusal(ctx.membership.role, data.periods, id, facts.pending);
      if (refusal) throw new Refused(e.close[refusal]);

      const locked = await tx.period.updateMany({
        where: { id, organisationId: orgId, status: "OPEN" },
        data: { status: "CLOSED", closedAt: new Date(), closedById: ctx.user.id },
      });
      if (locked.count !== 1) throw new Refused(e.close["not-next"]);

      for (const l of facts.loans) {
        const values = {
          rateBp: l.rateBp,
          openingBalance: l.openingBalance,
          loansOut: l.loansOut,
          base: l.base,
          interest: l.interest,
          repayments: l.repayments,
          interestPaid: l.interestPaid,
          principalPaid: l.principalPaid,
          closingBalance: l.closingBalance,
          interestOwed: l.interestOwed,
        };
        await tx.interestCharge.upsert({
          where: { organisationId_periodId_membershipId: { organisationId: orgId, periodId: id, membershipId: l.membershipId } },
          create: { organisationId: orgId, periodId: id, membershipId: l.membershipId, ...values },
          update: values,
        });
      }

      const changes = await chargeLoanAmande(tx, ctx, id, facts.loans);
      await audit(tx, ctx, "period.close", "Period", id, { status: "OPEN" }, {
        status: "CLOSED",
        month: `${facts.period.year}-${String(facts.period.month).padStart(2, "0")}`,
        interest: facts.interestTotal,
        loanAmande: facts.amandeTotal,
        loanAmandeChanges: changes,
        cash: facts.cash,
      });
    });
  } catch (error) {
    return { ok: false, error: failure(error, "Closing a month") };
  }
  refresh(code);
  return { ok: true };
}

/**
 * One LOAN amande per member for the month. After a reopen the amount may change:
 * an unpaid old one is waived and a new one charged. Nothing is deleted.
 */
async function chargeLoanAmande(
  tx: Tx,
  ctx: MembershipContext,
  periodId: string,
  loans: { membershipId: string; name: string; amande: number }[],
) {
  const orgId = ctx.organisation.id;
  const existing = await tx.penalty.findMany({
    where: { organisationId: orgId, periodId, kind: "LOAN", waivedAt: null },
    select: { id: true, membershipId: true, amount: true, payments: { where: { status: { in: ["PENDING", "CONFIRMED"] } }, select: { id: true } } },
  });
  let changes = 0;
  const byMember = new Map(loans.map((l) => [l.membershipId, l]));
  const ids = new Set([...byMember.keys(), ...existing.map((p) => p.membershipId)]);
  for (const membershipId of ids) {
    const want = byMember.get(membershipId)?.amande ?? 0;
    const old = existing.filter((p) => p.membershipId === membershipId);
    const have = old.reduce((n, p) => n + p.amount, 0);
    if (want === have) continue;
    if (old.some((p) => p.payments.length > 0)) {
      throw new Refused(e.amandePaid(byMember.get(membershipId)?.name ?? ""));
    }
    for (const p of old) {
      await tx.penalty.update({
        where: { id: p.id },
        data: { waivedAt: new Date(), waivedById: ctx.user.id, waiveReason: t.recalculated },
      });
      await audit(tx, ctx, "penalty.waive", "Penalty", p.id, { amount: p.amount }, { waived: true }, t.recalculated);
    }
    if (want > 0) {
      const created = await tx.penalty.create({
        data: { organisationId: orgId, periodId, membershipId, kind: "LOAN", amount: want, createdById: ctx.user.id },
      });
      await audit(tx, ctx, "penalty.create", "Penalty", created.id, null, { kind: "LOAN", amount: want, membershipId });
    }
    changes++;
  }
  return changes;
}

// ─── Reopen a month ─────────────────────────────────────────────────────

/** Only the newest closed month of the open cycle, by the Chairman or Treasurer, with a reason. */
export async function reopenPeriod(code: string, periodId: string, reason: string): Promise<PeriodActionResult> {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  try {
    await prisma.$transaction(async (tx) => {
      const cycleId = await openCycleId(tx, orgId);
      const periods = await tx.period.findMany({
        where: { organisationId: orgId, cycleId },
        select: { id: true, year: true, month: true, startsOn: true, status: true },
      });
      const id = idSchema.parse(periodId);
      const refusal = reopenRefusal(ctx.membership.role, periods, id, reason);
      if (refusal) throw new Refused(e.reopen[refusal]);
      const opened = await tx.period.updateMany({
        where: { id, organisationId: orgId, status: "CLOSED" },
        data: { status: "OPEN", closedAt: null, closedById: null },
      });
      if (opened.count !== 1) throw new Refused(e.reopen["not-latest"]);
      await audit(tx, ctx, "period.reopen", "Period", id, { status: "CLOSED" }, { status: "OPEN" }, reason.trim().slice(0, 300));
    });
  } catch (error) {
    return { ok: false, error: failure(error, "Reopening a month") };
  }
  refresh(code);
  return { ok: true };
}

// ─── Close the cycle ────────────────────────────────────────────────────

/**
 * Shares the profit, takes off debts, closes the cycle and starts the next one with
 * the right opening balances. Savings are paid back, so every opening share is 0.
 */
export async function closeCycleAction(code: string, cycleId: string): Promise<PeriodActionResult> {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  try {
    await prisma.$transaction(async (tx) => {
      const open = await openCycleId(tx, orgId);
      if (open !== idSchema.parse(cycleId)) throw new Refused(e.notFound);
      const data = await loadCycle(tx, orgId, open);
      const facts = cycleFacts(data);
      if (!cycleReady(data.periods, facts.pending)) throw new Refused(e.cycleNotReady);
      if (facts.net < 0) throw new Refused(e.negativeProfit);

      const now = new Date();
      const closed = await tx.cycle.updateMany({
        where: { id: open, organisationId: orgId, status: "OPEN" },
        data: { status: "CLOSED", closedAt: now, closedById: ctx.user.id },
      });
      if (closed.count !== 1) throw new Refused(e.cycleNotReady);

      await tx.profitShare.createMany({
        data: facts.rows.map((r) => ({
          organisationId: orgId,
          cycleId: open,
          membershipId: r.id,
          finalShares: r.shares,
          profitAmount: r.profit,
          deductions: r.fromProfit + r.fromSavings,
          deductionNote: r.fromProfit + r.fromSavings > 0 ? t.deductionNote : null,
          netPayout: r.payout,
          amandeDebt: r.amandeDebt,
          interestDebt: r.interestDebt,
          principalDebt: r.principalDebt,
          fromProfit: r.fromProfit,
          fromSavings: r.fromSavings,
          savingsPaid: r.savingsPaid,
          credit: r.credit,
          carriedLoan: r.carriedLoan,
          carriedInterest: r.carriedInterest,
          carriedAmande: r.carriedAmande,
        })),
      });

      // The next cycle starts the month after this one ends.
      const end = data.cycle.endsOn;
      const startYear = end.getUTCMonth() === 11 ? end.getUTCFullYear() + 1 : end.getUTCFullYear();
      const startMonth = ((end.getUTCMonth() + 1) % 12) + 1;
      const months = cycleMonths(startYear, startMonth);
      const next = await tx.cycle.create({
        data: {
          organisationId: orgId,
          name: cycleName(startYear, startMonth),
          startsOn: months[0]!.startsOn,
          endsOn: cycleEnd(startYear, startMonth),
          // Cash is carried over; the payouts are then recorded as cash out in the new cycle.
          openingCash: facts.cash,
        },
      });
      await tx.period.createMany({
        data: months.map((m) => ({ organisationId: orgId, cycleId: next.id, year: m.year, month: m.month, startsOn: m.startsOn })),
      });
      const first = await tx.period.findFirstOrThrow({
        where: { organisationId: orgId, cycleId: next.id, year: months[0]!.year, month: months[0]!.month },
        select: { id: true },
      });

      const carried = facts.rows.filter((r) => r.status === "ACTIVE" || r.carriedLoan !== 0 || r.carriedAmande > 0);
      await tx.cycleOpening.createMany({
        data: carried.map((r) => ({
          organisationId: orgId,
          cycleId: next.id,
          membershipId: r.id,
          shares: 0,
          loanBalance: r.carriedLoan,
          interestOwed: r.carriedInterest,
        })),
      });
      for (const r of facts.rows.filter((x) => x.carriedAmande > 0)) {
        const p = await tx.penalty.create({
          data: {
            organisationId: orgId,
            periodId: first.id,
            membershipId: r.id,
            kind: "OTHER",
            amount: r.carriedAmande,
            reason: t.carriedAmande(data.cycle.name),
            createdById: ctx.user.id,
          },
        });
        await audit(tx, ctx, "penalty.create", "Penalty", p.id, null, { kind: "OTHER", amount: r.carriedAmande, carried: true });
      }

      const totals = closeTotals(facts.rows);
      await audit(tx, ctx, "cycle.close", "Cycle", open, { status: "OPEN" }, {
        status: "CLOSED",
        netProfit: facts.net,
        ...facts.profit,
        ...totals,
        cash: facts.cash,
        nextCycle: next.name,
      });
    });
  } catch (error) {
    if (isUniqueError(error)) return { ok: false, error: e.nextExists };
    return { ok: false, error: failure(error, "Closing a cycle") };
  }
  refresh(code);
  return { ok: true };
}

// ─── Pay members out ────────────────────────────────────────────────────

const payoutSchema = z.object({
  period: z.string().min(1).max(64),
  date: z.iso.date(),
  method: z.enum(["CASH", "MOBILE_MONEY", "BANK"]),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(300),
  idempotencyKey: z.uuid(),
});

/** The Treasurer records that a member received their payout. Once per profit share. */
export async function recordPayout(
  code: string,
  profitShareId: string,
  _prev: PayoutFormState,
  formData: FormData,
): Promise<PayoutFormState> {
  const ctx = await requireOrgAdmin(code);
  if (ctx.membership.role !== "TREASURER") return { error: e.onlyTreasurer };
  const get = (k: string) => String(formData.get(k) ?? "");
  const parsed = payoutSchema.safeParse({
    period: get("period"),
    date: get("date"),
    method: get("method") || "CASH",
    reference: get("reference"),
    note: get("note"),
    idempotencyKey: get("idempotencyKey"),
  });
  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return {
      fieldErrors: { period: f.period ? en.transactions.errors.period : undefined, date: f.date ? en.transactions.errors.date : undefined },
      error: f.idempotencyKey ? e.unknown : undefined,
    };
  }
  const d = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const share = await tx.profitShare.findFirst({
        where: { id: idSchema.parse(profitShareId), organisationId: ctx.organisation.id, cycle: { status: "CLOSED" } },
        select: { id: true, membershipId: true, netPayout: true },
      });
      if (!share) throw new Refused(e.notFound);
      if (share.netPayout <= 0) throw new Refused(e.nothingToPay);
      // A payout counts once: a pending or confirmed one that is not reversed blocks another.
      const already = await tx.transaction.count({
        where: {
          organisationId: ctx.organisation.id,
          profitShareId: share.id,
          type: "PAYOUT",
          status: { in: ["PENDING", "CONFIRMED"] },
          reversesId: null,
          reversedBy: { is: null },
        },
      });
      if (already > 0) throw new Refused(e.alreadyPaid);
      const period = await tx.period.findFirst({
        where: { id: d.period, organisationId: ctx.organisation.id, cycle: { status: "OPEN" } },
        select: { id: true },
      });
      if (!period) throw new FieldError("period", en.transactions.errors.period);
      await insertRecord(tx, ctx, {
        type: "PAYOUT",
        membershipId: share.membershipId,
        periodId: period.id,
        amount: share.netPayout,
        date: new Date(`${d.date}T00:00:00Z`),
        method: d.method,
        reference: d.reference || null,
        note: d.note || null,
        idempotencyKey: d.idempotencyKey,
        status: "CONFIRMED",
        profitShareId: share.id,
        allowFormerMember: true,
      });
    });
  } catch (error) {
    if (isUniqueError(error)) return { ok: true };
    if (error instanceof FieldError) return { fieldErrors: { [error.field]: error.message } };
    return { error: failure(error, "Recording a payout") };
  }
  refresh(code);
  return { ok: true };
}
