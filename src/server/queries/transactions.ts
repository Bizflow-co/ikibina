// Transactions page data. Admins only; always inside the caller's group.
import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { pendingSummary, totalsByType } from "@/lib/money";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { getOpenCycle, ledgerSelect, listCyclePeriods, toLedger } from "@/server/queries/ledger";

export const PAGE_SIZE = 20;

const TYPES = ["DEPOSIT", "LOAN", "REPAYMENT", "AMANDE", "BANK_CHARGE", "PAYOUT"] as const;
const STATES = ["PENDING", "CONFIRMED", "REJECTED", "REVERSED", "REVERSAL"] as const;
const SORTS = ["newest", "oldest", "largest", "smallest"] as const;

/** Bad values in the address are ignored, never an error. */
const filterSchema = z.object({
  q: z.string().trim().max(100).catch(""),
  period: z.string().max(64).catch(""),
  member: z.string().max(64).catch(""),
  type: z.enum(TYPES).or(z.literal("")).catch(""),
  status: z.enum(STATES).or(z.literal("")).catch(""),
  sort: z.enum(SORTS).catch("newest"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

export type TransactionFilters = z.infer<typeof filterSchema>;

export function parseFilters(params: Record<string, string | string[] | undefined>): TransactionFilters {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  return filterSchema.parse({
    q: one("q") ?? "",
    period: one("period") ?? "",
    member: one("member") ?? "",
    type: one("type") ?? "",
    status: one("status") ?? "",
    sort: one("sort") ?? "newest",
    page: one("page") ?? 1,
  });
}

function stateWhere(state: TransactionFilters["status"]): Prisma.TransactionWhereInput {
  switch (state) {
    case "PENDING":
    case "REJECTED":
      return { status: state };
    case "CONFIRMED":
      return { status: "CONFIRMED", reversesId: null, reversedBy: { is: null } };
    case "REVERSED":
      return { reversedBy: { isNot: null } };
    case "REVERSAL":
      return { reversesId: { not: null } };
    default:
      return {};
  }
}

const ORDER: Record<TransactionFilters["sort"], Prisma.TransactionOrderByWithRelationInput[]> = {
  newest: [{ occurredOn: "desc" }, { recordedAt: "desc" }],
  oldest: [{ occurredOn: "asc" }, { recordedAt: "asc" }],
  largest: [{ amount: "desc" }, { occurredOn: "desc" }],
  smallest: [{ amount: "asc" }, { occurredOn: "desc" }],
};

export async function listTransactions(code: string, f: TransactionFilters) {
  const { organisation } = await requireOrgAdmin(code);
  const where: Prisma.TransactionWhereInput = {
    organisationId: organisation.id,
    ...(f.period && { periodId: f.period }),
    ...(f.member && { membershipId: f.member }),
    ...(f.type && { type: f.type }),
    ...stateWhere(f.status),
    ...(f.q && {
      OR: [
        { membership: { user: { name: { contains: f.q, mode: "insensitive" } } } },
        { reference: { contains: f.q, mode: "insensitive" } },
        { note: { contains: f.q, mode: "insensitive" } },
      ],
    }),
  };
  const [total, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: ORDER[f.sort],
      skip: (f.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        occurredOn: true,
        period: { select: { year: true, month: true, status: true } },
        membership: { select: { user: { select: { name: true } } } },
        ...ledgerSelect,
      },
    }),
  ]);
  return {
    total,
    rows: rows.map((r) => ({
      id: r.id,
      occurredOn: r.occurredOn,
      period: r.period,
      memberName: r.membership?.user.name ?? null,
      ...toLedger(r),
    })),
  };
}

/** Counted totals for the open cycle, plus what is waiting for the Treasurer. */
export async function getCycleTotals(code: string) {
  const { organisation } = await requireOrgAdmin(code);
  const cycle = await getOpenCycle(organisation.id);
  if (!cycle) return null;
  const rows = await prisma.transaction.findMany({
    where: { organisationId: organisation.id, period: { cycleId: cycle.id } },
    select: ledgerSelect,
  });
  const ledger = rows.map(toLedger);
  return { cycleName: cycle.name, totals: totalsByType(ledger), pending: pendingSummary(ledger) };
}

/** Options for the filter and "new transaction" forms. */
export async function getFormOptions(code: string) {
  const { organisation, membership } = await requireOrgAdmin(code);
  const cycle = await getOpenCycle(organisation.id);
  const [periods, members] = await Promise.all([
    cycle ? listCyclePeriods(organisation.id, cycle.id) : Promise.resolve([]),
    prisma.membership.findMany({
      where: { organisationId: organisation.id },
      orderBy: { memberNumber: "asc" },
      select: { id: true, status: true, memberNumber: true, user: { select: { name: true } } },
    }),
  ]);
  return {
    role: membership.role,
    periods,
    members: members.map((m) => ({ id: m.id, name: m.user.name, active: m.status === "ACTIVE", memberNumber: m.memberNumber })),
  };
}

export async function getTransaction(code: string, id: string) {
  const { organisation } = await requireOrgAdmin(code);
  const r = await prisma.transaction.findFirst({
    where: { id, organisationId: organisation.id },
    select: {
      id: true,
      occurredOn: true,
      paymentMethod: true,
      reference: true,
      note: true,
      recordedAt: true,
      confirmedAt: true,
      rejectedReason: true,
      period: { select: { year: true, month: true, status: true } },
      membership: { select: { user: { select: { name: true } } } },
      recordedBy: { select: { name: true } },
      confirmedBy: { select: { name: true } },
      ...ledgerSelect,
    },
  });
  if (!r) return null;
  return {
    id: r.id,
    occurredOn: r.occurredOn,
    paymentMethod: r.paymentMethod,
    reference: r.reference,
    note: r.note,
    recordedAt: r.recordedAt,
    confirmedAt: r.confirmedAt,
    rejectedReason: r.rejectedReason,
    period: r.period,
    memberName: r.membership?.user.name ?? null,
    recordedBy: r.recordedBy.name,
    confirmedBy: r.confirmedBy?.name ?? null,
    reversedById: r.reversedBy?.id ?? null,
    ...toLedger(r),
  };
}

export type TransactionDetail = NonNullable<Awaited<ReturnType<typeof getTransaction>>>;
