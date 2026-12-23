// Saving one money record inside a database transaction, with the checks every record
// needs: its period is open, its date is in that month, its member is active. Used by
// savings, bank charges, loan payouts, repayments and amande payments, so they all
// follow the same rules (RULES.md §6) and all write an audit row.
import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { PaymentMethod, TransactionStatus, TransactionType } from "@/generated/prisma/enums";
import { en } from "@/messages/en";
import type { MembershipContext } from "@/server/access";
import { dateInPeriod } from "@/server/transaction-policy";

const t = en.transactions;

export type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

export type RecordField = "type" | "member" | "period" | "amount" | "date";

/** A problem with one form field; the action shows it next to that field. */
export class FieldError extends Error {
  constructor(
    readonly field: RecordField,
    message: string,
  ) {
    super(message);
  }
}

export interface NewRecord {
  type: TransactionType;
  membershipId: string | null;
  periodId: string;
  amount: number;
  date: Date;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  idempotencyKey: string | null;
  status: TransactionStatus;
  loanRequestId?: string | null;
  penaltyId?: string | null;
  profitShareId?: string | null;
  /** A profit payout may go to a member who has left the group. */
  allowFormerMember?: boolean;
}

export async function insertRecord(tx: Tx, ctx: MembershipContext, r: NewRecord) {
  const orgId = ctx.organisation.id;
  const period = await tx.period.findFirst({
    where: { id: r.periodId, organisationId: orgId },
    select: { id: true, year: true, month: true, status: true },
  });
  if (!period) throw new FieldError("period", t.errors.period);
  if (period.status !== "OPEN") throw new FieldError("period", t.errors.periodClosed);
  if (!dateInPeriod(r.date, period)) throw new FieldError("date", t.errors.date);
  if (r.membershipId) {
    const member = await tx.membership.findFirst({
      where: { id: r.membershipId, organisationId: orgId, ...(r.allowFormerMember ? {} : { status: "ACTIVE" as const }) },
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
      status: r.status,
      paymentMethod: r.method,
      reference: r.reference,
      occurredOn: r.date,
      note: r.note,
      recordedById: ctx.user.id,
      confirmedById: r.status === "CONFIRMED" ? ctx.user.id : null,
      confirmedAt: r.status === "CONFIRMED" ? now : null,
      idempotencyKey: r.idempotencyKey,
      loanRequestId: r.loanRequestId ?? null,
      penaltyId: r.penaltyId ?? null,
      profitShareId: r.profitShareId ?? null,
    },
  });
  await tx.auditLog.create({
    data: {
      organisationId: orgId,
      actorId: ctx.user.id,
      action: "transaction.create",
      entityType: "Transaction",
      entityId: created.id,
      after: auditView(created),
    },
  });
  return created;
}

export function auditView(r: {
  type: string;
  amount: number;
  status: string;
  membershipId: string | null;
  periodId: string;
  occurredOn: Date;
  reversesId?: string | null;
  loanRequestId?: string | null;
  penaltyId?: string | null;
}): Prisma.InputJsonObject {
  return {
    type: r.type,
    amount: r.amount,
    status: r.status,
    membershipId: r.membershipId,
    periodId: r.periodId,
    occurredOn: r.occurredOn.toISOString().slice(0, 10),
    ...(r.reversesId ? { reversesId: r.reversesId } : {}),
    ...(r.loanRequestId ? { loanRequestId: r.loanRequestId } : {}),
    ...(r.penaltyId ? { penaltyId: r.penaltyId } : {}),
  };
}

/** The same form sent twice (double click) hits the unique idempotency key. */
export function isUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
