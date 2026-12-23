"use server";
// Loans and amande: request, approve, reject, cancel, pay out, repay, charge, pay and
// waive. Every action checks login, group and role on the server, and writes its change
// and an audit row in one database transaction (CLAUDE.md rules 3, 6 and 7).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatRWF, parseAmount } from "@/lib/format";
import { amandeBalances } from "@/lib/money";
import { en } from "@/messages/en";
import { requireMembership, requireOrgAdmin, type MembershipContext } from "@/server/access";
import { prisma } from "@/server/db";
import { approval, canCancel, canPayOut, canReject, cashCovers, isFullyApproved } from "@/server/loan-policy";
import { cashInCycle, settingsFor } from "@/server/queries/loans";
import { ledgerSelect, toLedger } from "@/server/queries/ledger";
import { FieldError, insertRecord, isUniqueError, type RecordField } from "@/server/record-core";
import { statusOnCreate } from "@/server/transaction-policy";

const t = en.loans;
const e = t.errors;

export interface LoanFormState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<RecordField | "purpose" | "reason" | "kind", string>>;
}

export interface LoanActionResult {
  ok: boolean;
  error?: string;
}

function refresh(code: string) {
  revalidatePath(`/org/${code.toUpperCase()}`, "layout");
  revalidatePath(`/my/${code.toUpperCase()}`, "layout");
}

const idSchema = z.string().min(1).max(64);
const reasonSchema = z.string().trim().min(3).max(300);

/** A refusal the person can act on, shown as the form's error. */
class Refused extends Error {}

function fail(error: unknown, what: string): { error: string; fieldErrors?: LoanFormState["fieldErrors"] } {
  if (error instanceof FieldError) return { error: "", fieldErrors: { [error.field]: error.message } };
  if (error instanceof Refused) return { error: error.message };
  console.error(`${what} failed`, error);
  return { error: e.unknown };
}

const get = (fd: FormData, k: string) => String(fd.get(k) ?? "");

// ─── Request ────────────────────────────────────────────────────────────

/**
 * A member asks for themselves. The Chairman or Treasurer may also ask for any active
 * member of their group (for example a member without a phone).
 */
export async function requestLoan(code: string, _prev: LoanFormState, formData: FormData): Promise<LoanFormState> {
  const ctx = await requireMembership(code);
  const amount = parseAmount(get(formData, "amount"));
  if (!amount || amount <= 0) return { fieldErrors: { amount: e.amount } };
  const purpose = z.string().trim().max(300).safeParse(get(formData, "purpose"));
  if (!purpose.success) return { fieldErrors: { purpose: e.unknown } };

  const asked = get(formData, "member");
  const forOther = asked !== "" && asked !== ctx.membership.id;
  if (forOther && ctx.membership.role !== "CHAIRMAN" && ctx.membership.role !== "TREASURER") {
    return { error: e.notAllowed };
  }
  const membershipId = forOther ? asked : ctx.membership.id;

  try {
    await prisma.$transaction(async (tx) => {
      const member = await tx.membership.findFirst({
        where: { id: membershipId, organisationId: ctx.organisation.id, status: "ACTIVE" },
        select: { id: true },
      });
      if (!member) throw new FieldError("member", e.member);
      const created = await tx.loanRequest.create({
        data: {
          organisationId: ctx.organisation.id,
          membershipId,
          amount,
          purpose: purpose.data || null,
          requestedById: ctx.user.id,
        },
      });
      await audit(tx, ctx, "loan.request", created.id, null, { amount, membershipId, status: "PENDING" });
    });
  } catch (error) {
    return fail(error, "Requesting a loan");
  }
  refresh(code);
  return { ok: true };
}

// ─── Decide ─────────────────────────────────────────────────────────────

async function loadRequest(tx: Tx, ctx: MembershipContext, id: string) {
  const req = await tx.loanRequest.findFirst({
    where: { id, organisationId: ctx.organisation.id },
    select: {
      id: true,
      amount: true,
      status: true,
      membershipId: true,
      chairmanApprovedById: true,
      treasurerApprovedById: true,
      boardNote: true,
      membership: { select: { role: true } },
    },
  });
  if (!req) throw new Refused(e.notFound);
  return req;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** The Chairman's or Treasurer's approval, or the board's decision for their own loans. */
export async function approveLoan(code: string, id: string, note: string): Promise<LoanActionResult> {
  const ctx = await requireOrgAdmin(code);
  try {
    await prisma.$transaction(async (tx) => {
      const req = await loadRequest(tx, ctx, idSchema.parse(id));
      const verdict = approval(
        { role: ctx.membership.role, membershipId: ctx.membership.id },
        {
          status: req.status,
          borrowerRole: req.membership.role,
          borrowerMembershipId: req.membershipId,
          chairmanApproved: req.chairmanApprovedById !== null,
          treasurerApproved: req.treasurerApprovedById !== null,
        },
        note,
      );
      if (!verdict.ok) throw new Refused(e.refusal[verdict.refusal]);

      const now = new Date();
      const chairmanApproved = req.chairmanApprovedById !== null || verdict.kind === "chairman";
      const treasurerApproved = req.treasurerApprovedById !== null || verdict.kind === "treasurer";
      const board = verdict.kind === "board";
      const status = isFullyApproved({ chairmanApproved, treasurerApproved, board }) ? "APPROVED" : "PENDING";
      // Only one decision can win: the row must still be pending.
      const updated = await tx.loanRequest.updateMany({
        where: { id: req.id, organisationId: ctx.organisation.id, status: "PENDING" },
        data: {
          status,
          ...(verdict.kind === "chairman" || (board && ctx.membership.role === "CHAIRMAN")
            ? { chairmanApprovedById: ctx.user.id, chairmanApprovedAt: now }
            : { treasurerApprovedById: ctx.user.id, treasurerApprovedAt: now }),
          ...(board ? { boardNote: note.trim().slice(0, 300) } : {}),
        },
      });
      if (updated.count !== 1) throw new Refused(e.refusal["not-pending"]);
      await audit(tx, ctx, board ? "loan.board-approve" : "loan.approve", req.id, { status: req.status }, {
        status,
        approval: verdict.kind,
      }, board ? note.trim() : null);
    });
  } catch (error) {
    return { ok: false, error: fail(error, "Approving a loan").error };
  }
  refresh(code);
  return { ok: true };
}

export async function rejectLoan(code: string, id: string, reason: string): Promise<LoanActionResult> {
  const ctx = await requireOrgAdmin(code);
  const why = reasonSchema.safeParse(reason);
  if (!why.success) return { ok: false, error: e.reasonRequired };
  return closeRequest(ctx, code, id, "REJECTED", why.data);
}

export async function cancelLoan(code: string, id: string, reason: string): Promise<LoanActionResult> {
  const ctx = await requireMembership(code);
  const why = reasonSchema.safeParse(reason);
  if (!why.success) return { ok: false, error: e.reasonRequired };
  return closeRequest(ctx, code, id, "CANCELLED", why.data);
}

async function closeRequest(
  ctx: MembershipContext,
  code: string,
  id: string,
  status: "REJECTED" | "CANCELLED",
  reason: string,
): Promise<LoanActionResult> {
  try {
    await prisma.$transaction(async (tx) => {
      const req = await loadRequest(tx, ctx, idSchema.parse(id));
      const actor = { role: ctx.membership.role, membershipId: ctx.membership.id };
      const target = { status: req.status, borrowerMembershipId: req.membershipId };
      if (status === "REJECTED" && !canReject(actor, target)) throw new Refused(e.cantReject);
      if (status === "CANCELLED" && !canCancel(actor, target)) throw new Refused(e.cantCancel);
      const updated = await tx.loanRequest.updateMany({
        where: { id: req.id, organisationId: ctx.organisation.id, status: req.status },
        data: { status, decidedById: ctx.user.id, decidedAt: new Date(), decisionNote: reason },
      });
      if (updated.count !== 1) throw new Refused(e.refusal["not-pending"]);
      await audit(tx, ctx, status === "REJECTED" ? "loan.reject" : "loan.cancel", req.id, { status: req.status }, { status }, reason);
    });
  } catch (error) {
    return { ok: false, error: fail(error, "Closing a loan request").error };
  }
  refresh(code);
  return { ok: true };
}

// ─── Money records ──────────────────────────────────────────────────────

const recordSchema = z.object({
  period: z.string().min(1).max(64),
  date: z.iso.date(),
  method: z.enum(["CASH", "MOBILE_MONEY", "BANK"]),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(300),
  idempotencyKey: z.uuid(),
});

function readRecord(formData: FormData) {
  return recordSchema.safeParse({
    period: get(formData, "period"),
    date: get(formData, "date"),
    method: get(formData, "method") || "CASH",
    reference: get(formData, "reference"),
    note: get(formData, "note"),
    idempotencyKey: get(formData, "idempotencyKey"),
  });
}

function recordErrors(parsed: ReturnType<typeof readRecord>): LoanFormState {
  const f = parsed.success ? {} : z.flattenError(parsed.error).fieldErrors;
  return {
    fieldErrors: {
      period: f.period ? en.transactions.errors.period : undefined,
      date: f.date ? en.transactions.errors.date : undefined,
    },
    error: "idempotencyKey" in f ? e.unknown : undefined,
  };
}

/** The Treasurer records that an approved loan was handed over. Never more than the cash. */
export async function payOutLoan(code: string, id: string, _prev: LoanFormState, formData: FormData): Promise<LoanFormState> {
  const ctx = await requireOrgAdmin(code);
  const parsed = readRecord(formData);
  if (!parsed.success) return recordErrors(parsed);
  const d = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const req = await loadRequest(tx, ctx, idSchema.parse(id));
      if (!canPayOut({ role: ctx.membership.role }, { status: req.status })) throw new Refused(e.cantPayOut);
      const cash = await cashInCycle(tx, ctx.organisation.id);
      if (!cashCovers(cash, req.amount)) throw new Refused(e.noCash(formatRWF(cash)));
      const updated = await tx.loanRequest.updateMany({
        where: { id: req.id, organisationId: ctx.organisation.id, status: "APPROVED" },
        data: { status: "PAID_OUT" },
      });
      if (updated.count !== 1) throw new Refused(e.cantPayOut);
      await insertRecord(tx, ctx, {
        type: "LOAN",
        membershipId: req.membershipId,
        periodId: d.period,
        amount: req.amount,
        date: new Date(`${d.date}T00:00:00Z`),
        method: d.method,
        reference: d.reference || null,
        note: d.note || null,
        idempotencyKey: d.idempotencyKey,
        // The Treasurer holds the money, so the payout counts at once.
        status: "CONFIRMED",
        loanRequestId: req.id,
      });
      await audit(tx, ctx, "loan.payout", req.id, { status: "APPROVED" }, { status: "PAID_OUT", amount: req.amount });
    });
  } catch (error) {
    if (isUniqueError(error)) return { ok: true };
    return fail(error, "Paying out a loan");
  }
  refresh(code);
  return { ok: true };
}

/** A loan repayment. The Treasurer's counts at once; the Chairman's waits for the Treasurer. */
export async function recordRepayment(code: string, _prev: LoanFormState, formData: FormData): Promise<LoanFormState> {
  const ctx = await requireOrgAdmin(code);
  const parsed = readRecord(formData);
  if (!parsed.success) return recordErrors(parsed);
  const amount = parseAmount(get(formData, "amount"));
  if (!amount || amount <= 0) return { fieldErrors: { amount: e.amount } };
  const membershipId = get(formData, "member");
  if (!membershipId) return { fieldErrors: { member: e.member } };
  const d = parsed.data;
  try {
    await prisma.$transaction((tx) =>
      insertRecord(tx, ctx, {
        type: "REPAYMENT",
        membershipId,
        periodId: d.period,
        amount,
        date: new Date(`${d.date}T00:00:00Z`),
        method: d.method,
        reference: d.reference || null,
        note: d.note || null,
        idempotencyKey: d.idempotencyKey,
        status: statusOnCreate(ctx.membership.role, "admin"),
      }),
    );
  } catch (error) {
    if (isUniqueError(error)) return { ok: true };
    return fail(error, "Recording a repayment");
  }
  refresh(code);
  return { ok: true };
}

// ─── Amande ─────────────────────────────────────────────────────────────

/**
 * Charge amande to a member. A late-saving amande always uses the amount in the group's
 * settings for that month; other amande needs an amount and a reason. Loan amande is
 * charged when a month is closed (step 7), not by hand.
 */
export async function chargeAmande(code: string, _prev: LoanFormState, formData: FormData): Promise<LoanFormState> {
  const ctx = await requireOrgAdmin(code);
  const kind = z.enum(["LATE_SAVINGS", "OTHER"]).safeParse(get(formData, "kind"));
  if (!kind.success) return { fieldErrors: { kind: e.unknown } };
  const membershipId = get(formData, "member");
  if (!membershipId) return { fieldErrors: { member: e.member } };
  const periodId = get(formData, "period");
  const reason = get(formData, "reason").trim();
  if (kind.data === "OTHER" && reason.length < 3) return { fieldErrors: { reason: e.reasonRequired } };
  const typed = parseAmount(get(formData, "amount"));
  if (kind.data === "OTHER" && (!typed || typed <= 0)) return { fieldErrors: { amount: e.amount } };

  try {
    await prisma.$transaction(async (tx) => {
      const orgId = ctx.organisation.id;
      const period = await tx.period.findFirst({
        where: { id: periodId, organisationId: orgId },
        select: { id: true, status: true, startsOn: true },
      });
      if (!period) throw new FieldError("period", en.transactions.errors.period);
      if (period.status !== "OPEN") throw new FieldError("period", en.transactions.errors.periodClosed);
      const member = await tx.membership.findFirst({
        where: { id: membershipId, organisationId: orgId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!member) throw new FieldError("member", e.member);
      let amount = typed ?? 0;
      if (kind.data === "LATE_SAVINGS") {
        const settings = await tx.organisationSettings.findMany({
          where: { organisationId: orgId },
          select: { startsOn: true, loanRateBp: true, loanAmandeRateBp: true, lateSavingAmande: true, monthlySaving: true },
        });
        const s = settingsFor(settings, period.startsOn);
        if (!s) throw new Refused(e.noSettings);
        amount = s.lateSavingAmande;
        if (amount <= 0) throw new FieldError("amount", e.amount);
      }
      const created = await tx.penalty.create({
        data: {
          organisationId: orgId,
          periodId: period.id,
          membershipId,
          kind: kind.data,
          amount,
          reason: reason || null,
          createdById: ctx.user.id,
        },
      });
      await audit(tx, ctx, "penalty.create", created.id, null, { kind: kind.data, amount, membershipId, periodId: period.id }, reason || null, "Penalty");
    });
  } catch (error) {
    return fail(error, "Charging amande");
  }
  refresh(code);
  return { ok: true };
}

/** A payment against one amande. Never more than what is still to pay. */
export async function payAmande(code: string, penaltyId: string, _prev: LoanFormState, formData: FormData): Promise<LoanFormState> {
  const ctx = await requireOrgAdmin(code);
  const parsed = readRecord(formData);
  if (!parsed.success) return recordErrors(parsed);
  const amount = parseAmount(get(formData, "amount"));
  if (!amount || amount <= 0) return { fieldErrors: { amount: e.amount } };
  const d = parsed.data;
  try {
    await prisma.$transaction(async (tx) => {
      const penalty = await tx.penalty.findFirst({
        where: { id: idSchema.parse(penaltyId), organisationId: ctx.organisation.id },
        select: { id: true, amount: true, membershipId: true, waivedAt: true },
      });
      if (!penalty) throw new Refused(e.notFound);
      const payments = await tx.transaction.findMany({
        where: { organisationId: ctx.organisation.id, penaltyId: penalty.id },
        select: { penaltyId: true, ...ledgerSelect },
      });
      const [balance] = amandeBalances(
        [{ id: penalty.id, amount: penalty.amount, waived: penalty.waivedAt !== null }],
        payments.map((p) => ({ ...toLedger(p), penaltyId: p.penaltyId })),
      ).penalties;
      if (!balance || amount > balance.payable) throw new FieldError("amount", e.tooMuch(formatRWF(balance?.payable ?? 0)));
      await insertRecord(tx, ctx, {
        type: "AMANDE",
        membershipId: penalty.membershipId,
        periodId: d.period,
        amount,
        date: new Date(`${d.date}T00:00:00Z`),
        method: d.method,
        reference: d.reference || null,
        note: d.note || null,
        idempotencyKey: d.idempotencyKey,
        status: statusOnCreate(ctx.membership.role, "admin"),
        penaltyId: penalty.id,
      });
    });
  } catch (error) {
    if (isUniqueError(error)) return { ok: true };
    return fail(error, "Paying amande");
  }
  refresh(code);
  return { ok: true };
}

/** A wrong amande is waived with a reason, never deleted. Only before any payment. */
export async function waiveAmande(code: string, penaltyId: string, reason: string): Promise<LoanActionResult> {
  const ctx = await requireOrgAdmin(code);
  const why = reasonSchema.safeParse(reason);
  if (!why.success) return { ok: false, error: e.reasonRequired };
  try {
    await prisma.$transaction(async (tx) => {
      const penalty = await tx.penalty.findFirst({
        where: { id: idSchema.parse(penaltyId), organisationId: ctx.organisation.id },
        select: { id: true, waivedAt: true },
      });
      if (!penalty) throw new Refused(e.notFound);
      const payments = await tx.transaction.count({
        where: { organisationId: ctx.organisation.id, penaltyId: penalty.id, status: { in: ["PENDING", "CONFIRMED"] } },
      });
      if (payments > 0) throw new Refused(e.waivePaid);
      const updated = await tx.penalty.updateMany({
        where: { id: penalty.id, organisationId: ctx.organisation.id, waivedAt: null },
        data: { waivedAt: new Date(), waivedById: ctx.user.id, waiveReason: why.data },
      });
      if (updated.count !== 1) throw new Refused(e.notFound);
      await audit(tx, ctx, "penalty.waive", penalty.id, { waived: false }, { waived: true }, why.data, "Penalty");
    });
  } catch (error) {
    return { ok: false, error: fail(error, "Waiving amande").error };
  }
  refresh(code);
  return { ok: true };
}

// ─── Audit ──────────────────────────────────────────────────────────────

async function audit(
  tx: Tx,
  ctx: MembershipContext,
  action: string,
  entityId: string,
  before: Record<string, string | number | boolean | null> | null,
  after: Record<string, string | number | boolean | null>,
  reason: string | null = null,
  entityType = "LoanRequest",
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

