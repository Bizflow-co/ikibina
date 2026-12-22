"use server";
// Recording, confirming, rejecting and reversing records.
// Confirmed records are never edited or deleted (CLAUDE.md rule 4). Every change
// writes an audit log row in the same database transaction (rules 6 and 7).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { parseAmount } from "@/lib/format";
import { en } from "@/messages/en";
import { requireMembership, requireOrgAdmin, type MembershipContext } from "@/server/access";
import { prisma } from "@/server/db";
import { ledgerSelect, toLedger } from "@/server/queries/ledger";
import {
  ADMIN_RECORD_TYPES,
  canConfirm,
  dateInPeriod,
  reverseRefusal,
  statusOnCreate,
} from "@/server/transaction-policy";

const t = en.transactions;

export interface RecordState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<"type" | "member" | "period" | "amount" | "date", string>>;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const recordSchema = z.object({
  type: z.enum(ADMIN_RECORD_TYPES, { error: t.errors.type }),
  member: z.string().max(64),
  period: z.string().min(1, t.errors.period).max(64),
  amount: z.string(),
  date: z.iso.date({ error: t.errors.date }),
  method: z.enum(["CASH", "MOBILE_MONEY", "BANK"]),
  reference: z.string().trim().max(100),
  note: z.string().trim().max(300),
  idempotencyKey: z.uuid(),
});

function refreshGroup(code: string) {
  revalidatePath(`/org/${code.toUpperCase()}`, "layout");
  revalidatePath(`/my/${code.toUpperCase()}`, "layout");
}

function isUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

interface NewRecord {
  ctx: MembershipContext;
  type: "DEPOSIT" | "BANK_CHARGE";
  membershipId: string | null;
  periodId: string;
  amount: number;
  date: Date;
  method: "CASH" | "MOBILE_MONEY" | "BANK";
  reference: string | null;
  note: string | null;
  idempotencyKey: string;
  source: "admin" | "member";
}

/** Shared by admins and members: checks the period, member and date, then saves. */
async function saveRecord(r: NewRecord): Promise<RecordState> {
  const orgId = r.ctx.organisation.id;
  const status = statusOnCreate(r.ctx.membership.role, r.source);
  try {
    await prisma.$transaction(async (tx) => {
      const period = await tx.period.findFirst({
        where: { id: r.periodId, organisationId: orgId },
        select: { id: true, year: true, month: true, status: true },
      });
      if (!period) throw new FieldError("period", t.errors.period);
      if (period.status !== "OPEN") throw new FieldError("period", t.errors.periodClosed);
      if (!dateInPeriod(r.date, period)) throw new FieldError("date", t.errors.date);
      if (r.membershipId) {
        const member = await tx.membership.findFirst({
          where: { id: r.membershipId, organisationId: orgId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!member) throw new FieldError("member", t.errors.member);
      }
      const now = new Date();
      const created = await tx.transaction.create({
        data: {
          organisationId: orgId,
          periodId: period.id,
          membershipId: r.membershipId,
          type: r.type,
          amount: r.amount,
          status,
          paymentMethod: r.method,
          reference: r.reference,
          occurredOn: r.date,
          note: r.note,
          recordedById: r.ctx.user.id,
          confirmedById: status === "CONFIRMED" ? r.ctx.user.id : null,
          confirmedAt: status === "CONFIRMED" ? now : null,
          idempotencyKey: r.idempotencyKey,
        },
      });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: r.ctx.user.id,
          action: "transaction.create",
          entityType: "Transaction",
          entityId: created.id,
          after: auditView(created),
        },
      });
    });
  } catch (error) {
    if (error instanceof FieldError) return { fieldErrors: { [error.field]: error.message } };
    // The same form sent twice (double click): the first one was saved, so this is fine.
    if (isUniqueError(error)) return { ok: true };
    console.error("Saving a record failed", error);
    return { error: t.errors.unknown };
  }
  return { ok: true };
}

class FieldError extends Error {
  constructor(
    readonly field: keyof NonNullable<RecordState["fieldErrors"]>,
    message: string,
  ) {
    super(message);
  }
}

function auditView(r: {
  type: string;
  amount: number;
  status: string;
  membershipId: string | null;
  periodId: string;
  occurredOn: Date;
  reversesId?: string | null;
}): Prisma.InputJsonObject {
  return {
    type: r.type,
    amount: r.amount,
    status: r.status,
    membershipId: r.membershipId,
    periodId: r.periodId,
    occurredOn: r.occurredOn.toISOString().slice(0, 10),
    ...(r.reversesId ? { reversesId: r.reversesId } : {}),
  };
}

function readRecordForm(formData: FormData) {
  const get = (k: string) => String(formData.get(k) ?? "");
  return recordSchema.safeParse({
    type: get("type"),
    member: get("member"),
    period: get("period"),
    amount: get("amount"),
    date: get("date"),
    method: get("method") || "CASH",
    reference: get("reference"),
    note: get("note"),
    idempotencyKey: get("idempotencyKey"),
  });
}

/** Admin: a saving for a member, or a bank charge for the group. */
export async function createTransaction(code: string, _prev: RecordState, formData: FormData): Promise<RecordState> {
  const ctx = await requireOrgAdmin(code);
  const parsed = readRecordForm(formData);
  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return {
      fieldErrors: { type: f.type?.[0], period: f.period?.[0], date: f.date?.[0] },
      error: f.idempotencyKey || f.method ? t.errors.unknown : undefined,
    };
  }
  const d = parsed.data;
  const amount = parseAmount(d.amount);
  if (!amount || amount <= 0) return { fieldErrors: { amount: en.form.amountInvalid } };
  if (d.type === "DEPOSIT" && !d.member) return { fieldErrors: { member: t.errors.member } };

  const result = await saveRecord({
    ctx,
    type: d.type,
    membershipId: d.type === "DEPOSIT" ? d.member : null,
    periodId: d.period,
    amount,
    date: new Date(`${d.date}T00:00:00Z`),
    method: d.method,
    reference: d.reference || null,
    note: d.note || null,
    idempotencyKey: d.idempotencyKey,
    source: "admin",
  });
  if (result.ok) refreshGroup(code);
  return result;
}

/** Member: records their own saving. It always waits for the Treasurer. Used by /my in step 8. */
export async function recordMySaving(code: string, _prev: RecordState, formData: FormData): Promise<RecordState> {
  const ctx = await requireMembership(code);
  formData.set("type", "DEPOSIT");
  const parsed = readRecordForm(formData);
  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return { fieldErrors: { period: f.period?.[0], date: f.date?.[0] }, error: f.idempotencyKey ? t.errors.unknown : undefined };
  }
  const d = parsed.data;
  const amount = parseAmount(d.amount);
  if (!amount || amount <= 0) return { fieldErrors: { amount: en.form.amountInvalid } };

  const result = await saveRecord({
    ctx,
    type: "DEPOSIT",
    // Always the member's own membership, whatever the form says.
    membershipId: ctx.membership.id,
    periodId: d.period,
    amount,
    date: new Date(`${d.date}T00:00:00Z`),
    method: d.method,
    reference: d.reference || null,
    note: d.note || null,
    idempotencyKey: d.idempotencyKey,
    source: "member",
  });
  if (result.ok) refreshGroup(code);
  return result;
}

const idSchema = z.string().min(1).max(64);
const reasonSchema = z.string().trim().min(3, t.detail.reasonRequired).max(300);

/** Treasurer only: a pending record starts to count. */
export async function confirmTransaction(code: string, id: string): Promise<ActionResult> {
  const ctx = await requireOrgAdmin(code);
  if (!canConfirm(ctx.membership.role)) return { ok: false, error: t.detail.onlyTreasurer };
  return decide(ctx, code, idSchema.parse(id), "CONFIRMED", null);
}

/** Treasurer only: a pending record is turned down, with a reason. */
export async function rejectTransaction(code: string, id: string, reason: string): Promise<ActionResult> {
  const ctx = await requireOrgAdmin(code);
  if (!canConfirm(ctx.membership.role)) return { ok: false, error: t.detail.onlyTreasurer };
  const why = reasonSchema.safeParse(reason);
  if (!why.success) return { ok: false, error: t.detail.reasonRequired };
  return decide(ctx, code, idSchema.parse(id), "REJECTED", why.data);
}

async function decide(
  ctx: MembershipContext,
  code: string,
  id: string,
  status: "CONFIRMED" | "REJECTED",
  reason: string | null,
): Promise<ActionResult> {
  const orgId = ctx.organisation.id;
  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.transaction.findFirst({
        where: { id, organisationId: orgId },
        select: { id: true, status: true, period: { select: { status: true } } },
      });
      if (!before || before.status !== "PENDING") throw new Error("not-pending");
      if (before.period.status !== "OPEN") throw new Error("period-closed");
      // Only one request can win: the row must still be PENDING.
      const updated = await tx.transaction.updateMany({
        where: { id, organisationId: orgId, status: "PENDING" },
        data:
          status === "CONFIRMED"
            ? { status, confirmedById: ctx.user.id, confirmedAt: now }
            : { status, rejectedReason: reason },
      });
      if (updated.count !== 1) throw new Error("not-pending");
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: status === "CONFIRMED" ? "transaction.confirm" : "transaction.reject",
          entityType: "Transaction",
          entityId: id,
          before: { status: "PENDING" },
          after: { status },
          reason,
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "not-pending") return { ok: false, error: t.errors.notPending };
    if (error instanceof Error && error.message === "period-closed") return { ok: false, error: t.errors.periodClosed };
    console.error("Deciding a record failed", error);
    return { ok: false, error: t.errors.unknown };
  }
  refreshGroup(code);
  return { ok: true };
}

/**
 * Chairman or Treasurer: cancels a confirmed record with a new reversal record
 * (same type, amount, member and period). The original is never changed.
 */
export async function reverseTransaction(code: string, id: string, reason: string): Promise<ActionResult & { reversalId?: string }> {
  const ctx = await requireOrgAdmin(code);
  const why = reasonSchema.safeParse(reason);
  if (!why.success) return { ok: false, error: t.detail.reasonRequired };
  const orgId = ctx.organisation.id;
  let reversalId = "";
  try {
    await prisma.$transaction(async (tx) => {
      const original = await tx.transaction.findFirst({
        where: { id: idSchema.parse(id), organisationId: orgId },
        select: {
          id: true,
          membershipId: true,
          periodId: true,
          paymentMethod: true,
          occurredOn: true,
          period: { select: { status: true } },
          ...ledgerSelect,
        },
      });
      if (!original) throw new ReverseError("not-confirmed");
      const refusal = reverseRefusal(ctx.membership.role, toLedger(original), original.period.status);
      if (refusal) throw new ReverseError(refusal);

      const now = new Date();
      // reversesId is unique, so a second reversal of the same record fails here.
      const reversal = await tx.transaction.create({
        data: {
          organisationId: orgId,
          periodId: original.periodId,
          membershipId: original.membershipId,
          type: original.type,
          amount: original.amount,
          status: "CONFIRMED",
          paymentMethod: original.paymentMethod,
          occurredOn: original.occurredOn,
          note: `Reversal: ${why.data}`,
          recordedById: ctx.user.id,
          confirmedById: ctx.user.id,
          confirmedAt: now,
          reversesId: original.id,
        },
      });
      reversalId = reversal.id;
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "transaction.reverse",
          entityType: "Transaction",
          entityId: original.id,
          before: { state: "CONFIRMED" },
          after: { state: "REVERSED", reversal: auditView(reversal) },
          reason: why.data,
        },
      });
    });
  } catch (error) {
    if (error instanceof ReverseError) return { ok: false, error: t.errors.reverse[error.code] };
    if (isUniqueError(error)) return { ok: false, error: t.errors.reverse["already-reversed"] };
    console.error("Reversing a record failed", error);
    return { ok: false, error: t.errors.unknown };
  }
  refreshGroup(code);
  return { ok: true, reversalId };
}

class ReverseError extends Error {
  constructor(readonly code: keyof typeof t.errors.reverse) {
    super(code);
  }
}
